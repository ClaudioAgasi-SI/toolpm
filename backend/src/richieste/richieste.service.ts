import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import mongoose, { type Connection, type Model } from 'mongoose';
import { corpo, idRotta, numero, objectId, testo } from '../comuni/validazione.js';
import { Attivita } from '../comuni/schemi/progetto.schema.js';
import type { TotaliStima } from '../offerte/calcoli.js';
import { fotografiaTariffe } from '../offerte/ciclo.js';
import { ListinoService } from '../offerte/listino/listino.service.js';
import { ruoliDeiGruppi } from '../offerte/stima.js';
import { fileWord } from '../offerte/word.js';
import { AuditService, differenze } from '../infrastruttura/audit.service.js';
import { utenteCorrente } from '../infrastruttura/contesto-utente.js';
import { ParametriService } from '../infrastruttura/parametri.service.js';
import type { Soggetto } from '../permessi/regole.js';
import { AccessoRichiesteService, type PermessiRichieste, type ProgettoRichieste } from './accesso-richieste.service.js';
import { type Azione, azioniPossibili, controllaPassaggio, daChiudere, leggiAzione, leggiLavorazione, TUTTI_I_PERMESSI } from './ciclo.js';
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
import {
  documentoPreventivo,
  leggiModificheStima,
  problemiPreventivo,
  serveApprovazione,
  type StimaCr,
  stimaVuota,
  tariffeFotografate,
  totaliStima,
  vistaStima,
} from './preventivo.js';

type Id = mongoose.Types.ObjectId;

const conflitto = () => new ConflictException('La richiesta è stata modificata da qualcun altro: ricarica e riprova');

/** Parametro "richieste" (migrazione 013). */
interface ParametroRichieste {
  sogliaScadenzaPercento: number;
  giorniPropostaChiusura: number;
  oraInizio: number;
  oraFine: number;
}
const PARAMETRO_BASE: ParametroRichieste = { sogliaScadenzaPercento: 80, giorniPropostaChiusura: 30, oraInizio: 9, oraFine: 18 };

/** Parametro "offerte" (fase 5): margine minimo e validità, usati anche dai preventivi delle CR. */
interface ParametroOfferte {
  margineMinimoPercento: number;
  validitaGiorni: number;
}
const OFFERTE_BASE: ParametroOfferte = { margineMinimoPercento: 25, validitaGiorni: 60 };

/** Stati in cui la CR ha un preventivo fotografato (Word scaricabile). */
const STATI_PREVENTIVO: readonly StatoRichiesta[] = ['preventivoInviato', 'approvata', 'inLavorazione', 'risolta', 'chiusa', 'rifiutata'];

/** Giornate arrotondate per eccesso alla mezza giornata (stima dell'attività dalla stima della CR). */
const mezzeGiornate = (g: number) => Math.ceil(g * 2) / 2;

/** Stati in cui si lavora: si possono cambiare risorse, stima e data prevista della lavorazione. */
const STATI_LAVORAZIONE: readonly StatoRichiesta[] = ['nuova', 'inStima', 'inApprovazione', 'preventivoInviato', 'approvata', 'inLavorazione', 'inAttesaCliente', 'risolta'];

/**
 * Richieste (fase 7, blocco H1): registrazione con numero per tipo, elenchi delle quattro sezioni, pagina della
 * richiesta, modifica dei dati, storico. Ciclo di vita e attività (H2), stima (H3), fatturazione (H4) e SLA (H5)
 * arrivano con i blocchi successivi.
 */
@Injectable()
export class RichiesteService {
  constructor(
    @InjectModel(Richiesta.name) private readonly richieste: Model<Richiesta>,
    @InjectModel(Attivita.name) private readonly attivita: Model<Attivita>,
    @InjectConnection() private readonly connection: Connection,
    private readonly accesso: AccessoRichiesteService,
    private readonly audit: AuditService,
    private readonly parametri: ParametriService,
    private readonly listino: ListinoService,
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
    const [totale, righe, perStato, registrabili, par] = await Promise.all([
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
      this.parametri.leggi<ParametroRichieste>('richieste', PARAMETRO_BASE),
    ]);
    const oggi = new Date();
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
        daChiudere: daChiudere(r.stato, r.risoltaIl, oggi, par.giorniPropostaChiusura),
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
    const [clienti, risorse, autore, lavorazione, par] = await Promise.all([
      this.nomiClienti([r.clienteId]),
      this.nomiRisorse(r.assegnatariIds ?? []),
      this.nomiUtenti(r.autoreId ? [String(r.autoreId)] : []),
      this.lavorazioneDi(r, permessi.vedeEuro),
      this.parametri.leggi<ParametroRichieste>('richieste', PARAMETRO_BASE),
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
      stimaGiorni: r.stimaGiorni ?? null,
      risoltaIl: r.risoltaIl ?? null,
      chiusura: r.chiusura ?? null,
      annullamento: r.annullamento ?? null,
      daChiudere: daChiudere(r.stato, r.risoltaIl, new Date(), par.giorniPropostaChiusura),
      lavorazione,
      ...(r.tipo === 'cr' ? await this.preventivoDi(r, permessi) : {}),
      link: r.link ?? [],
      progetto: { _id: progetto._id, codice: progetto.codice, titolo: progetto.titolo },
      cliente: r.clienteId ? { _id: r.clienteId, nome: clienti.get(String(r.clienteId)) ?? null } : null,
      autore: r.autoreId ? (autore.get(String(r.autoreId)) ?? null) : null,
      creatoIl: r.creatoIl ?? null,
      versione: r.versione,
      azioni: azioniPossibili(r.tipo, r.stato, permessi),
      permessi: {
        modifica: this.puoModificare(s, r, permessi),
        gestisce: permessi.gestisce,
        chiude: permessi.chiude,
        vedeEuro: permessi.vedeEuro,
        lavorazione: permessi.gestisce && STATI_LAVORAZIONE.includes(r.stato),
        // Stima della CR (H3): giornate a chi gestisce, il resto al PM e al PMSenior; solo in stima.
        stima: r.tipo === 'cr' && r.stato === 'inStima' && permessi.gestisce,
        stimaCompleta: r.tipo === 'cr' && r.stato === 'inStima' && permessi.chiude,
        word: r.tipo === 'cr' && permessi.vedeEuro && STATI_PREVENTIVO.includes(r.stato) && Boolean(r.stima?.totali),
      },
    };
  }

  /**
   * Passaggio di stato (H2). La presa in carico crea l'attività del progetto (codice = numero, descrizione =
   * titolo) con risorse e stima; chiusura e annullamento la chiudono, la riapertura la riapre. Tutto nella stessa
   * transazione (scelta tecnica T6), con l'evento sulla richiesta e la voce nello Storico.
   */
  async passaggio(s: Soggetto, id: string, nomeAzione: string, body: unknown) {
    const azione: Azione = leggiAzione(nomeAzione);
    const { r, progetto, permessi } = await this.trova(s, id);
    if (!azioniPossibili(r.tipo, r.stato, TUTTI_I_PERMESSI).includes(azione)) {
      // Stato sbagliato: 409 con la spiegazione (prima dei permessi, così il messaggio dice il vero motivo).
      controllaPassaggio(azione, r.tipo, r.stato, body);
    }
    if (!azioniPossibili(r.tipo, r.stato, permessi).includes(azione)) {
      throw new ForbiddenException(azione === 'chiudi' ? 'La richiesta la chiudono il PM del progetto e i PMSenior' : 'Non puoi cambiare lo stato di questa richiesta');
    }
    const passo = controllaPassaggio(azione, r.tipo, r.stato, body);
    const motivo = passo.motivo;
    let a = passo.a;
    const ora = new Date();
    const chi = utenteCorrente();
    const $set: Record<string, unknown> = {};
    const cr = await this.passaggioCr(azione, r, permessi, body, motivo, ora, chi);
    if (cr) {
      a = cr.a ?? a;
      Object.assign($set, cr.$set);
    }
    $set.stato = a;
    let lavorazione: ReturnType<typeof leggiLavorazione> | null = null;
    if (azione === 'prendiInCarico') {
      lavorazione = leggiLavorazione(body, false);
      await this.controllaRisorse(lavorazione.assegnatariIds!);
      $set.assegnatariIds = lavorazione.assegnatariIds;
      $set.stimaGiorni = lavorazione.stimaGiorni ?? r.stimaGiorni ?? null;
      if (lavorazione.previstaIl !== undefined) $set.previstaIl = lavorazione.previstaIl;
    }
    if (azione === 'risolta') $set.risoltaIl = ora;
    if (azione === 'riapri') $set.risoltaIl = null;
    if (azione === 'chiudi') $set.chiusura = { da: chi, il: ora, motivo };
    if (azione === 'annulla') $set.annullamento = { da: chi, il: ora, motivo };
    await this.connection.transaction(async (session) => {
      if (azione === 'prendiInCarico') {
        if (r.attivitaId) {
          await this.attivita
            .updateOne({ _id: r.attivitaId }, { $set: { stato: 'attiva', risorseAssegnateIds: $set.assegnatariIds, stimaGiorni: $set.stimaGiorni ?? undefined } }, { session })
            .exec();
        } else {
          const oggi = new Date(Date.UTC(ora.getFullYear(), ora.getMonth(), ora.getDate()));
          const [att] = await this.attivita.create(
            [
              {
                progettoId: progetto._id,
                codice: r.numero,
                descrizione: r.titolo.slice(0, 500),
                dataInizio: oggi,
                stato: 'attiva' as const,
                ...($set.stimaGiorni ? { stimaGiorni: $set.stimaGiorni as number } : {}),
                percentualeCompletamento: 0,
                risorseAssegnateIds: $set.assegnatariIds as Id[],
                richiestaId: r._id,
              },
            ],
            { session },
          );
          $set.attivitaId = att._id;
          await this.audit.registra(
            { collezione: 'attivita', documentoId: att._id, operazione: 'creazione', dopo: { codice: att.codice, descrizione: att.descrizione, richiesta: r.numero } },
            session,
          );
        }
      }
      const statoAttivita = azione === 'chiudi' || azione === 'annulla' ? 'chiusa' : azione === 'riapri' ? 'attiva' : null;
      if (statoAttivita && r.attivitaId) {
        await this.attivita.updateOne({ _id: r.attivitaId }, { $set: { stato: statoAttivita } }, { session }).exec();
        await this.audit.registra(
          { collezione: 'attivita', documentoId: r.attivitaId, operazione: 'stato', prima: { stato: statoAttivita === 'chiusa' ? 'attiva' : 'chiusa' }, dopo: { stato: statoAttivita, richiesta: r.numero } },
          session,
        );
      }
      const evento = { tipo: azione, daStato: r.stato, aStato: a, ...(motivo ? { motivo } : {}), da: chi, il: ora };
      const dopo = await this.richieste
        .findOneAndUpdate({ _id: r._id, stato: r.stato }, { $set, $push: { eventi: evento }, $inc: { versione: 1 } }, { returnDocument: 'after', session })
        .lean()
        .exec();
      if (!dopo) throw conflitto();
      await this.audit.registra(
        {
          collezione: 'richieste',
          documentoId: r._id,
          operazione: `richiesta: ${azione}`,
          prima: { stato: r.stato },
          dopo: { stato: a, ...(lavorazione ? { assegnatariIds: lavorazione.assegnatariIds, stimaGiorni: $set.stimaGiorni } : {}) },
          ...(motivo ? { motivazione: motivo } : {}),
        },
        session,
      );
    });
    return this.dettaglio(s, id);
  }

  /**
   * Passaggi della CR (H3): stima iniziale, invio del preventivo con le tariffe fotografate (in approvazione se è
   * sotto il margine minimo e chi lo manda non è PMSenior; decisione 5), approvazione interna, esito del cliente,
   * riapertura della stima con la versione precedente conservata. `null` = nessun dato in più.
   */
  private async passaggioCr(
    azione: Azione,
    r: RichiestaDoc,
    permessi: PermessiRichieste,
    body: unknown,
    motivo: string | null,
    ora: Date,
    chi: string,
  ): Promise<{ a?: StatoRichiesta; $set: Record<string, unknown> } | null> {
    if (r.tipo !== 'cr') return null;
    const stima: StimaCr = r.stima ?? stimaVuota();
    switch (azione) {
      case 'avviaStima':
        return { $set: { stima: r.stima ?? stimaVuota() } };
      case 'inviaPreventivo': {
        const [{ totali, tariffe }, off, nomi] = await Promise.all([this.calcolaOggi(r, stima), this.parametroOfferte(), this.nomiRuoli(ruoliDeiGruppi(stima.gruppi))]);
        const problemi = problemiPreventivo(totali, stima.prezzoACorpoCentesimi, (id) => nomi.get(id) ?? id);
        if (problemi.length) throw new BadRequestException({ message: problemi.join(' '), problemi });
        const approvazione = serveApprovazione(totali, off.margineMinimoPercento, permessi.pmSenior);
        if (!approvazione && permessi.pmSenior && totali.marginePercento !== null && totali.marginePercento < off.margineMinimoPercento && !motivo) {
          throw new BadRequestException(`motivo: obbligatorio, il margine (${totali.marginePercento}%) è sotto il minimo del ${off.margineMinimoPercento}%`);
        }
        const fotografata = { ...stima, totali, tariffe: fotografiaTariffe(totali, tariffe), dataRiferimento: this.oggiUtc(ora), inviataIl: approvazione ? null : ora };
        return {
          a: approvazione ? 'inApprovazione' : 'preventivoInviato',
          $set: { stima: fotografata, approvazioneInterna: approvazione ? null : { da: chi, il: ora, nota: motivo } },
        };
      }
      case 'approvaStima':
        return { $set: { stima: { ...stima, inviataIl: ora }, approvazioneInterna: { da: chi, il: ora, nota: motivo } } };
      case 'respingiStima':
        return { $set: { stima: { ...stima, totali: null, tariffe: null, dataRiferimento: null }, approvazioneInterna: { da: chi, il: ora, motivo } } };
      case 'accettata': {
        const c = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
        const riferimento = testo(c.riferimento, 'riferimento', { max: 500 }) ?? null;
        const giorni = stima.totali?.giorniConContingenza ?? 0;
        return {
          $set: {
            esitoCliente: { esito: 'approvata', data: this.oggiUtc(ora), riferimento, motivo, da: chi, il: ora },
            ...(r.stimaGiorni == null && giorni > 0 ? { stimaGiorni: mezzeGiornate(giorni) } : {}),
          },
        };
      }
      case 'rifiutata':
        return { $set: { esitoCliente: { esito: 'rifiutata', data: this.oggiUtc(ora), riferimento: null, motivo, da: chi, il: ora } } };
      case 'riapriStima': {
        const precedente = { ...stima, esitoCliente: r.esitoCliente ?? null, motivo, riapertaDa: chi, riapertaIl: ora };
        return {
          $set: {
            stima: { ...stima, totali: null, tariffe: null, dataRiferimento: null, inviataIl: null, numero: stima.numero + 1 },
            stimeRifiutate: [...(r.stimeRifiutate ?? []), precedente],
            esitoCliente: null,
            approvazioneInterna: null,
          },
        };
      }
      default:
        return null;
    }
  }

  /**
   * Salva la stima della CR (H3), con la versione letta: gruppi e voci chi gestisce la richiesta, il resto il PM
   * e il PMSenior (gli importi solo chi li vede). Restituisce la stima con i totali alle tariffe di oggi.
   */
  async salvaStima(s: Soggetto, id: string, body: unknown) {
    const { r, permessi } = await this.trova(s, id);
    if (r.tipo !== 'cr') throw new BadRequestException('Solo le change request hanno una stima con il preventivo');
    if (r.stato !== 'inStima') throw new ConflictException('La stima si modifica solo con la richiesta in stima');
    if (!permessi.gestisce) throw new ForbiddenException('La stima la scrivono TL, PM e PMSenior del progetto');
    const ruoli = new Set((await this.connection.collection('ruoli').find({}, { projection: { _id: 1 } }).toArray()).map((x) => String(x._id)));
    const { versione, ...modifiche } = leggiModificheStima(body, ruoli, { completa: permessi.chiude, vedeEuro: permessi.vedeEuro });
    const nuova: StimaCr = { ...(r.stima ?? stimaVuota()), ...modifiche };
    await this.connection.transaction(async (session) => {
      const dopo = await this.richieste
        .findOneAndUpdate({ _id: r._id, versione, stato: 'inStima' }, { $set: { stima: nuova }, $inc: { versione: 1 } }, { returnDocument: 'after', session })
        .lean()
        .exec();
      if (!dopo) throw conflitto();
      const giorni = nuova.gruppi.reduce((t, g) => t + g.voci.reduce((u, v) => u + v.giorni, 0), 0);
      await this.audit.registra(
        { collezione: 'richieste', documentoId: r._id, operazione: 'richiesta: stima', dopo: { gruppi: nuova.gruppi.length, giorni, contingenzaPercento: nuova.contingenzaPercento } },
        session,
      );
    });
    const { r: dopo, permessi: p2 } = await this.trova(s, id);
    return (await this.preventivoDi(dopo, p2)).stima;
  }

  /** Preventivo della CR in Word (H3): solo a chi vede gli euro, dopo l'invio. Mai costi né margini. */
  async preventivoWord(s: Soggetto, id: string) {
    const { r, progetto, permessi } = await this.trova(s, id);
    if (r.tipo !== 'cr' || !r.stima?.totali) throw new ConflictException('Il preventivo c\'è dopo l\'invio della stima');
    if (!permessi.vedeEuro) throw new ForbiddenException('Il preventivo lo scarica chi vede gli importi');
    if (!STATI_PREVENTIVO.includes(r.stato)) throw new ConflictException('Il preventivo c\'è dopo l\'invio');
    const [clienti, off] = await Promise.all([this.nomiClienti([r.clienteId]), this.parametroOfferte()]);
    const doc = documentoPreventivo(
      { numero: r.numero, titolo: r.titolo, descrizione: r.descrizione ?? null, progetto: `${progetto.codice} · ${progetto.titolo}` },
      r.clienteId ? (clienti.get(String(r.clienteId)) ?? null) : null,
      r.stima,
      r.stima.totali,
      off.validitaGiorni,
      new Date(),
    );
    return fileWord(doc, `${r.numero}${r.stima.numero > 1 ? `-v${r.stima.numero}` : ''}.docx`);
  }

  /** Ruoli attivi, per le voci della stima. */
  async ruoli() {
    const elenco = await this.connection
      .collection<{ _id: Id; codice: string; descrizione: string }>('ruoli')
      .find({ attivo: { $ne: false } }, { projection: { codice: 1, descrizione: 1 } })
      .sort({ codice: 1 })
      .toArray();
    return elenco.map((r) => ({ _id: r._id, codice: r.codice, descrizione: r.descrizione }));
  }

  /** Stima (vista come una revisione d'offerta) e dati del preventivo di una CR, per la pagina. */
  private async preventivoDi(r: RichiestaDoc, permessi: PermessiRichieste) {
    if (!r.stima) return { stima: null, preventivo: null };
    const [off, oreGiorno] = await Promise.all([this.parametroOfferte(), this.parametri.leggi<number>('oreGiorno', 8)]);
    let totali: TotaliStima;
    if (r.stima.totali) totali = r.stima.totali;
    else if (r.stima.tariffe) totali = totaliStima(r.stima, tariffeFotografate(r.stima.tariffe, oreGiorno), oreGiorno);
    else totali = (await this.calcolaOggi(r, r.stima)).totali;
    const euro = permessi.vedeEuro;
    const precedenti = (r.stimeRifiutate ?? []).map((x) => ({
      numero: x.numero,
      giorni: x.totali?.giorniConContingenza ?? null,
      ...(euro ? { prezzoCentesimi: x.totali?.prezzoCentesimi ?? null } : {}),
      esito: x.esitoCliente?.esito ?? null,
      motivo: x.motivo ?? null,
      riapertaIl: x.riapertaIl ?? null,
    }));
    return {
      stima: vistaStima(r, r.stima, totali, euro, off.margineMinimoPercento),
      preventivo: {
        numero: r.stima.numero,
        inviatoIl: r.stima.inviataIl ?? null,
        approvazioneInterna: r.approvazioneInterna ?? null,
        esitoCliente: r.esitoCliente ?? null,
        validitaGiorni: off.validitaGiorni,
        precedenti,
      },
    };
  }

  /** Totali e tariffe alle tariffe di oggi, con il listino del cliente del progetto. */
  private async calcolaOggi(r: RichiestaDoc, stima: StimaCr) {
    const oggi = this.oggiUtc(new Date());
    const [tariffe, oreGiorno] = await Promise.all([
      this.listino.tariffePerStima(ruoliDeiGruppi(stima.gruppi), r.clienteId ?? null, oggi),
      this.parametri.leggi<number>('oreGiorno', 8),
    ]);
    return { totali: totaliStima(stima, tariffe, oreGiorno), tariffe };
  }

  private parametroOfferte() {
    return this.parametri.leggi<ParametroOfferte>('offerte', OFFERTE_BASE);
  }

  private async nomiRuoli(ids: string[]) {
    const elenco = await this.connection
      .collection<{ _id: Id; codice: string }>('ruoli')
      .find({ _id: { $in: ids.filter((x) => mongoose.isValidObjectId(x)).map((x) => new mongoose.Types.ObjectId(x)) } }, { projection: { codice: 1 } })
      .toArray();
    return new Map(elenco.map((x) => [String(x._id), x.codice]));
  }

  private oggiUtc(d: Date) {
    return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  }

  /**
   * Risorse, stima e data prevista della lavorazione (H2), finché la richiesta non è chiusa: aggiorna anche
   * l'attività del progetto, se c'è già.
   */
  async lavorazione(s: Soggetto, id: string, body: unknown) {
    const { r, permessi } = await this.trova(s, id);
    if (!permessi.gestisce) throw new ForbiddenException('Risorse e stima le cambiano TL, PM e PMSenior del progetto');
    if (!STATI_LAVORAZIONE.includes(r.stato)) throw new ConflictException('La richiesta è chiusa: risorse e stima non si cambiano più');
    const d = leggiLavorazione(body, true);
    if (!Object.keys(d).length) throw new BadRequestException('Nessun dato da modificare');
    if (d.assegnatariIds) await this.controllaRisorse(d.assegnatariIds);
    if (d.assegnatariIds && !r.attivitaId && r.stato !== 'inLavorazione') {
      // Prima della presa in carico le risorse si scelgono con "Prendi in carico".
      throw new ConflictException('Le risorse si assegnano con la presa in carico');
    }
    const $set = d as Record<string, unknown>;
    await this.connection.transaction(async (session) => {
      const dopo = await this.richieste.findOneAndUpdate({ _id: r._id, stato: r.stato }, { $set, $inc: { versione: 1 } }, { returnDocument: 'after', session }).lean().exec();
      if (!dopo) throw conflitto();
      if (r.attivitaId) {
        const att: Record<string, unknown> = {};
        const togli: Record<string, 1> = {};
        if (d.assegnatariIds) att.risorseAssegnateIds = d.assegnatariIds;
        if (d.stimaGiorni !== undefined) {
          if (d.stimaGiorni === null) togli.stimaGiorni = 1;
          else att.stimaGiorni = d.stimaGiorni;
        }
        if (Object.keys(att).length || Object.keys(togli).length) {
          await this.attivita.updateOne({ _id: r.attivitaId }, { ...(Object.keys(att).length ? { $set: att } : {}), ...(Object.keys(togli).length ? { $unset: togli } : {}) }, { session }).exec();
        }
      }
      const diff = differenze(r, $set);
      if (diff) await this.audit.registra({ collezione: 'richieste', documentoId: r._id, operazione: 'richiesta: lavorazione', ...diff }, session);
    });
    return this.dettaglio(s, id);
  }

  /** Risorse attive da assegnare alle richieste, per i moduli. */
  async risorse() {
    const elenco = await this.connection
      .collection<{ _id: Id; nome: string; cognome: string }>('risorse')
      .find({ attiva: { $ne: false } }, { projection: { nome: 1, cognome: 1 } })
      .sort({ cognome: 1, nome: 1 })
      .toArray();
    return elenco.map((r) => ({ _id: r._id, nome: `${r.cognome} ${r.nome}`.trim() }));
  }

  private async controllaRisorse(ids: Id[]) {
    const n = await this.connection.collection('risorse').countDocuments({ _id: { $in: ids } });
    if (n !== ids.length) throw new NotFoundException('assegnatariIds: una o più risorse inesistenti');
  }

  /** Attività della richiesta e lavoro consuntivato su di essa: giornate di tutte le righe, costo delle approvate. */
  private async lavorazioneDi(r: RichiestaDoc, vedeEuro: boolean) {
    if (!r.attivitaId) return null;
    const [att, ore, oreGiorno] = await Promise.all([
      this.attivita.findById(r.attivitaId, { codice: 1, stato: 1, stimaGiorni: 1, percentualeCompletamento: 1 }).lean().exec(),
      this.connection
        .collection('consuntivi')
        .aggregate<{ minuti: number; minutiApprovati: number; costo: number }>([
          { $match: { 'righe.attivitaId': r.attivitaId } },
          { $unwind: '$righe' },
          { $match: { 'righe.attivitaId': r.attivitaId, 'righe.stato': { $ne: 'respinta' } } },
          {
            $group: {
              _id: null,
              minuti: { $sum: '$righe.minuti' },
              minutiApprovati: { $sum: { $cond: [{ $in: ['$righe.stato', ['approvata', 'chiusa']] }, '$righe.minuti', 0] } },
              costo: { $sum: { $cond: [{ $in: ['$righe.stato', ['approvata', 'chiusa']] }, { $ifNull: ['$righe.costoCentesimi', 0] }, 0] } },
            },
          },
        ])
        .toArray(),
      this.parametri.leggi<number>('oreGiorno', 8),
    ]);
    if (!att) return null;
    const t = ore[0] ?? { minuti: 0, minutiApprovati: 0, costo: 0 };
    const giornate = (m: number) => Math.round((m / 60 / oreGiorno) * 100) / 100;
    return {
      attivita: { _id: att._id, codice: att.codice, stato: att.stato, stimaGiorni: att.stimaGiorni ?? null, percentualeCompletamento: att.percentualeCompletamento ?? 0 },
      giornate: giornate(t.minuti),
      giornateApprovate: giornate(t.minutiApprovati),
      ...(vedeEuro ? { costoCentesimi: t.costo } : {}),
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
      // L'attività della richiesta porta il suo titolo (T6).
      if (r.attivitaId && typeof $set.titolo === 'string' && $set.titolo !== r.titolo) {
        await this.attivita.updateOne({ _id: r.attivitaId }, { $set: { descrizione: $set.titolo.slice(0, 500) } }, { session }).exec();
      }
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
