import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import mongoose, { type Connection, type Model } from 'mongoose';
import { corpo, idRotta, numero, objectId } from '../comuni/validazione.js';
import { AuditService, differenze } from '../infrastruttura/audit.service.js';
import { utenteCorrente } from '../infrastruttura/contesto-utente.js';
import type { Soggetto } from '../permessi/regole.js';
import { AccessoRichiesteService, type PermessiRichieste, type ProgettoRichieste } from './accesso-richieste.service.js';
import {
  chiaveContatore,
  leggiFiltri,
  leggiRichiesta,
  leggiTipo,
  numeroRichiesta,
  queryFiltri,
  STATI,
  STATI_FINALI,
  type StatoRichiesta,
} from './richiesta.js';
import { Richiesta, type RichiestaDoc } from './richiesta.schema.js';

type Id = mongoose.Types.ObjectId;

const conflitto = () => new ConflictException('La richiesta è stata modificata da qualcun altro: ricarica e riprova');

/**
 * Richieste (fase 7, blocco H1): registrazione con numero per tipo, elenchi delle quattro sezioni, pagina della
 * richiesta, modifica dei dati, storico. Ciclo di vita e attività (H2), stima (H3), fatturazione (H4) e SLA (H5)
 * arrivano con i blocchi successivi.
 */
@Injectable()
export class RichiesteService {
  constructor(
    @InjectModel(Richiesta.name) private readonly richieste: Model<Richiesta>,
    @InjectConnection() private readonly connection: Connection,
    private readonly accesso: AccessoRichiesteService,
    private readonly audit: AuditService,
  ) {}

  /** Progetti aperti su cui chi legge può registrare richieste, per il modulo "Nuova richiesta". */
  async progettiRegistrabili(s: Soggetto) {
    const progetti = await this.accesso.progettiRegistrabili(s);
    const clienti = await this.nomiClienti(progetti.map((p) => p.clienteId));
    return progetti.map((p) => ({ _id: p._id, codice: p.codice, titolo: p.titolo, cliente: p.clienteId ? (clienti.get(String(p.clienteId)) ?? null) : null }));
  }

  async crea(s: Soggetto, body: unknown) {
    const c = corpo(body);
    const tipo = leggiTipo(c.tipo, true)!;
    const progettoId = objectId(c.progettoId, 'progettoId', true)!;
    const dati = leggiRichiesta(c, new Date());
    const { progetto, permessi } = await this.accesso.progetto(s, progettoId);
    if (progetto.stato === 'chiuso') throw new ConflictException('Il progetto è chiuso: non si registrano richieste');
    if (!permessi.registra) throw new ForbiddenException('Non puoi registrare richieste su questo progetto');
    const anno = dati.ricevutaIl!.getUTCFullYear();
    const autoreId = mongoose.isValidObjectId(s.id) ? new mongoose.Types.ObjectId(s.id) : null;
    const id = await this.connection.transaction(async (session) => {
      const contatore = await this.connection
        .collection<{ _id: string; valore: number }>('contatori')
        .findOneAndUpdate({ _id: chiaveContatore(tipo, anno) }, { $inc: { valore: 1 } }, { upsert: true, returnDocument: 'after', session });
      const [r] = await this.richieste.create(
        [
          {
            ...dati,
            numero: numeroRichiesta(tipo, anno, contatore!.valore),
            tipo,
            progettoId: progetto._id,
            clienteId: progetto.clienteId ?? null,
            stato: 'nuova',
            sistemaEsterno: null,
            riferimentoEsterno: null,
            previstaIl: null,
            assegnatariIds: [],
            attivitaId: null,
            autoreId,
            eventi: [{ tipo: 'creazione', stato: 'nuova', da: utenteCorrente(), il: new Date() }],
            versione: 1,
          },
        ],
        { session },
      );
      await this.audit.registra(
        { collezione: 'richieste', documentoId: r._id, operazione: 'creazione', dopo: { numero: r.numero, tipo, titolo: r.titolo, priorita: r.priorita, progetto: progetto.codice } },
        session,
      );
      return r._id;
    });
    return this.dettaglio(s, String(id));
  }

  /** Elenco di una sezione (o di tutte), con i contatori per stato e la paginazione. */
  async elenco(s: Soggetto, query: Record<string, unknown>) {
    const f = leggiFiltri(query);
    const visibilita = await this.accesso.filtroVisibilita(s);
    const campi = queryFiltri(f, s.risorsaId);
    const unisci = (q: Record<string, unknown>) => (visibilita ? { $and: [visibilita, q] } : q);
    const senzaStato = { ...campi };
    delete senzaStato.stato;
    const [totale, righe, perStato, registrabili] = await Promise.all([
      this.richieste.countDocuments(unisci(campi)).exec(),
      this.richieste
        .find(unisci(campi))
        .sort({ ricevutaIl: -1, numero: -1 })
        .skip((f.pagina - 1) * f.perPagina)
        .limit(f.perPagina)
        .lean<RichiestaDoc[]>()
        .exec(),
      this.richieste.aggregate<{ _id: StatoRichiesta; n: number }>([{ $match: unisci(senzaStato) }, { $group: { _id: '$stato', n: { $sum: 1 } } }]).exec(),
      this.accesso.progettiRegistrabili(s),
    ]);
    const contatori = Object.fromEntries(STATI.map((st) => [st, 0])) as Record<StatoRichiesta, number>;
    for (const x of perStato) contatori[x._id] = x.n;
    const [progetti, clienti, risorse] = await Promise.all([
      this.codiciProgetti(righe.map((r) => r.progettoId)),
      this.nomiClienti(righe.map((r) => r.clienteId)),
      this.nomiRisorse(righe.flatMap((r) => r.assegnatariIds ?? [])),
    ]);
    return {
      righe: righe.map((r) => ({
        _id: r._id,
        numero: r.numero,
        tipo: r.tipo,
        titolo: r.titolo,
        priorita: r.priorita,
        stato: r.stato,
        progetto: progetti.get(String(r.progettoId)) ?? null,
        cliente: r.clienteId ? (clienti.get(String(r.clienteId)) ?? null) : null,
        richiedente: r.richiedente?.nome ?? null,
        ricevutaIl: r.ricevutaIl,
        desiderataIl: r.desiderataIl ?? null,
        assegnati: (r.assegnatariIds ?? []).map((a) => risorse.get(String(a)) ?? '?'),
      })),
      totale,
      pagina: f.pagina,
      perPagina: f.perPagina,
      contatori,
      aperte: STATI.filter((st) => !STATI_FINALI.includes(st)).reduce((t, st) => t + contatori[st], 0),
      permessi: { registra: registrabili.length > 0 },
    };
  }

  /** Pagina della richiesta: dati, progetto, nomi e permessi di chi legge. */
  async dettaglio(s: Soggetto, id: string) {
    const { r, progetto, permessi } = await this.trova(s, id);
    const [clienti, risorse, autore] = await Promise.all([
      this.nomiClienti([r.clienteId]),
      this.nomiRisorse(r.assegnatariIds ?? []),
      this.nomiUtenti(r.autoreId ? [String(r.autoreId)] : []),
    ]);
    return {
      _id: r._id,
      numero: r.numero,
      tipo: r.tipo,
      titolo: r.titolo,
      descrizione: r.descrizione ?? null,
      priorita: r.priorita,
      stato: r.stato,
      richiedente: r.richiedente ?? null,
      origine: r.origine,
      sistemaEsterno: r.sistemaEsterno ?? null,
      riferimentoEsterno: r.riferimentoEsterno ?? null,
      ricevutaIl: r.ricevutaIl,
      desiderataIl: r.desiderataIl ?? null,
      previstaIl: r.previstaIl ?? null,
      assegnati: (r.assegnatariIds ?? []).map((a) => ({ _id: a, nome: risorse.get(String(a)) ?? '?' })),
      attivitaId: r.attivitaId ?? null,
      link: r.link ?? [],
      progetto: { _id: progetto._id, codice: progetto.codice, titolo: progetto.titolo },
      cliente: r.clienteId ? { _id: r.clienteId, nome: clienti.get(String(r.clienteId)) ?? null } : null,
      autore: r.autoreId ? (autore.get(String(r.autoreId)) ?? null) : null,
      creatoIl: r.creatoIl ?? null,
      versione: r.versione,
      permessi: { modifica: this.puoModificare(s, r, permessi), gestisce: permessi.gestisce, chiude: permessi.chiude, vedeEuro: permessi.vedeEuro },
    };
  }

  /** Modifica dei dati (solo i campi inviati), con la versione letta. Tipo e progetto non cambiano (decisione 3). */
  async modifica(s: Soggetto, id: string, body: unknown) {
    const { r, permessi } = await this.trova(s, id);
    if (!this.puoModificare(s, r, permessi)) throw new ForbiddenException('Non puoi modificare questa richiesta');
    const c = corpo(body);
    if ('tipo' in c || 'progettoId' in c) throw new BadRequestException('Tipo e progetto non cambiano: chiudi la richiesta e registrane una nuova');
    const versione = numero(c.versione, 'versione', { obbligatorio: true, intero: true, min: 1 })!;
    const $set = leggiRichiesta(c, new Date(), true) as Record<string, unknown>;
    if (!Object.keys($set).length) throw new BadRequestException('Nessun dato da modificare');
    const ricevuta = ($set.ricevutaIl as Date | undefined) ?? r.ricevutaIl;
    const desiderata = 'desiderataIl' in $set ? ($set.desiderataIl as Date | null) : (r.desiderataIl ?? null);
    if (desiderata && desiderata < ricevuta) throw new BadRequestException('desiderataIl: non può precedere la data di ricezione');
    await this.connection.transaction(async (session) => {
      const dopo = await this.richieste
        .findOneAndUpdate({ _id: r._id, versione, stato: { $nin: STATI_FINALI } }, { $set, $inc: { versione: 1 } }, { returnDocument: 'after', session })
        .lean()
        .exec();
      if (!dopo) throw conflitto();
      const diff = differenze(r, $set);
      if (diff) await this.audit.registra({ collezione: 'richieste', documentoId: r._id, operazione: 'modifica', ...diff }, session);
    });
    return this.dettaglio(s, id);
  }

  /** Storico della richiesta, dalla voce più recente. */
  async storico(s: Soggetto, id: string) {
    const { r } = await this.trova(s, id);
    const voci = await this.connection
      .collection<{ _id: Id; il: Date; operazione: string; utente: string; prima?: unknown; dopo?: unknown; motivazione?: string }>('audit_log')
      .find({ collezione: 'richieste', documentoId: String(r._id) })
      .sort({ il: -1, _id: -1 })
      .limit(500)
      .toArray();
    const nomi = await this.nomiUtenti(voci.map((v) => v.utente));
    return voci.map((v) => ({
      il: v.il,
      operazione: v.operazione,
      nomeUtente: nomi.get(v.utente) ?? v.utente,
      prima: v.prima ?? null,
      dopo: v.dopo ?? null,
      motivazione: v.motivazione ?? null,
    }));
  }

  /**
   * Modifica i dati: chi gestisce le richieste del progetto (TL, PM, PMSenior), oppure chi l'ha registrata
   * finché è nuova. Mai a richiesta chiusa, annullata o rifiutata.
   */
  private puoModificare(s: Soggetto, r: RichiestaDoc, permessi: PermessiRichieste) {
    if (STATI_FINALI.includes(r.stato)) return false;
    return permessi.gestisce || (r.stato === 'nuova' && Boolean(r.autoreId) && String(r.autoreId) === s.id);
  }

  /** La richiesta con progetto e permessi; 404 se non esiste o chi legge non la vede. */
  private async trova(s: Soggetto, id: string): Promise<{ r: RichiestaDoc; progetto: ProgettoRichieste; permessi: PermessiRichieste }> {
    const _id = idRotta(id);
    const r = _id ? await this.richieste.findById(_id).lean<RichiestaDoc>().exec() : null;
    if (!r) throw new NotFoundException('Richiesta non trovata');
    const { progetto, permessi } = await this.accesso.progetto(s, r.progettoId);
    if (!this.accesso.vedeRichiesta(s, permessi, r)) throw new NotFoundException('Richiesta non trovata');
    return { r, progetto, permessi };
  }

  private async codiciProgetti(ids: Id[]) {
    const elenco = await this.connection
      .collection<{ _id: Id; codice: string; titolo: string }>('progetti')
      .find({ _id: { $in: [...new Set(ids.map(String))].map((x) => new mongoose.Types.ObjectId(x)) } }, { projection: { codice: 1, titolo: 1 } })
      .toArray();
    return new Map(elenco.map((p) => [String(p._id), { _id: p._id, codice: p.codice, titolo: p.titolo }]));
  }

  private async nomiClienti(ids: (Id | null | undefined)[]) {
    const validi = [...new Set(ids.filter(Boolean).map(String))].map((x) => new mongoose.Types.ObjectId(x));
    if (!validi.length) return new Map<string, string>();
    const elenco = await this.connection
      .collection<{ _id: Id; ragioneSociale: string }>('clienti')
      .find({ _id: { $in: validi } }, { projection: { ragioneSociale: 1 } })
      .toArray();
    return new Map(elenco.map((c) => [String(c._id), c.ragioneSociale]));
  }

  private async nomiRisorse(ids: Id[]) {
    const validi = [...new Set(ids.map(String))].map((x) => new mongoose.Types.ObjectId(x));
    if (!validi.length) return new Map<string, string>();
    const elenco = await this.connection
      .collection<{ _id: Id; nome: string; cognome: string }>('risorse')
      .find({ _id: { $in: validi } }, { projection: { nome: 1, cognome: 1 } })
      .toArray();
    return new Map(elenco.map((r) => [String(r._id), `${r.cognome} ${r.nome}`.trim()]));
  }

  /** Nome della persona dietro ogni utente (id); gli utenti tecnici restano come sono. */
  private async nomiUtenti(ids: string[]) {
    const validi = [...new Set(ids)].filter((x) => mongoose.isValidObjectId(x)).map((x) => new mongoose.Types.ObjectId(x));
    if (!validi.length) return new Map<string, string>();
    const utenti = await this.connection
      .collection<{ _id: Id; email: string; risorsaId?: Id }>('utenti')
      .find({ _id: { $in: validi } }, { projection: { email: 1, risorsaId: 1 } })
      .toArray();
    const nr = await this.nomiRisorse(utenti.map((u) => u.risorsaId).filter((x): x is Id => Boolean(x)));
    return new Map(utenti.map((u) => [String(u._id), (u.risorsaId && nr.get(String(u.risorsaId))) || u.email]));
  }
}
