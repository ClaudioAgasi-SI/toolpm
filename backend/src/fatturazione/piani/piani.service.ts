import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import mongoose, { type ClientSession, type Connection, type Model } from 'mongoose';
import { Attivita } from '../../comuni/schemi/progetto.schema.js';
import { corpo, idRotta, numero, testo } from '../../comuni/validazione.js';
import { AuditService, differenze } from '../../infrastruttura/audit.service.js';
import { utenteCorrente } from '../../infrastruttura/contesto-utente.js';
import { ParametriService } from '../../infrastruttura/parametri.service.js';
import type { Soggetto } from '../../permessi/regole.js';
import { AccessoFatturazioneService, type PermessiFatturazione, type ProgettoFatturazione } from '../accesso.service.js';
import { MilestoneProgetto } from '../milestone/milestone.schema.js';
import {
  type Accordo,
  accordoDaOfferta,
  accordoDaSalvare,
  type AccordoInIngresso,
  aggiungiMesi,
  allineaCanone,
  CON_RATE_MANUALI,
  controlliConferma,
  importiRate,
  leggiPiano,
  type OffertaPerPiano,
  periodiCanone,
  type RataDoc,
  type StatoRata,
  totaleRate,
} from './piano.js';
import { MaturazioneService } from '../rate/maturazione.service.js';
import { azioni } from '../rate/ciclo-rate.js';
import { PianoFatturazione, RataFatturazione } from './piano.schema.js';

type Id = mongoose.Types.ObjectId;

interface PianoDoc {
  _id: Id;
  progettoId: Id;
  offertaId: Id | null;
  stato: 'bozza' | 'confermato';
  conferma: { da: string; il: Date } | null;
  accordi: Accordo[];
  versione: number;
}

type RataSalvata = RataDoc & {
  progettoId: Id;
  pianoId: Id;
  annullamento?: { da: string; il: Date; motivo: string | null } | null;
  pronta?: { il: Date; perche: string; da: string | null } | null;
  fattura?: { data: Date; numero: string; importoCentesimi: number; nota: string | null; da: string; il: Date } | null;
  storni?: { fattura: unknown; motivo: string; da: string; il: Date }[];
  versione: number;
};

const conflitto = () => new ConflictException('Il piano è stato modificato da qualcun altro: ricarica e riprova');
const PARAMETRO_PREDEFINITO = { sogliaPacchettoPercento: 80, mesiCanoni: 12, avanzamentoVecchioGiorni: 31 };

/** Riassunto di un piano per lo storico: per ogni accordo modalità, nome, valore e rate (numero, importo, data, condizione). */
function riassunto(accordi: readonly Accordo[], rate: readonly RataDoc[]) {
  return accordi.map((a) => ({
    modalita: a.modalita,
    nome: a.nome,
    valoreCentesimi: a.valoreCentesimi,
    ...(a.canone ? { canone: a.canone, dal: a.dal, al: a.al } : {}),
    ...(a.tariffe.length ? { tariffe: a.tariffe.length } : {}),
    ...(a.giornateAcquistate !== null ? { giornateAcquistate: a.giornateAcquistate } : {}),
    rate: rate
      .filter((r) => String(r.accordoId) === String(a._id) && r.condizione !== 'canone')
      .map((r) => `${r.numero}: ${r.importoCentesimi} ${r.dataPrevista ? r.dataPrevista.toISOString().slice(0, 10) : '—'} ${r.condizione}${r.stato !== 'prevista' ? ` (${r.stato})` : ''}`),
  }));
}

/** Toglie gli importi a chi non vede gli euro della fatturazione del progetto (RF-13). */
function senzaEuroAccordo(a: Accordo) {
  return {
    ...a,
    valoreCentesimi: undefined,
    tettoCentesimi: undefined,
    tariffe: a.tariffe.map((t) => ({ ruoloId: t.ruoloId })),
    canone: a.canone ? { periodicita: a.canone.periodicita, anticipato: a.canone.anticipato } : null,
  };
}

/**
 * Piano di fatturazione del progetto (fase 6, blocco G2): accordi nelle quattro modalità, rate a mano (a corpo e
 * pacchetto), rate dei canoni generate e allineate, conferma, piano in bozza dall'offerta vinta, elenco dei piani.
 * Ogni modifica va nello storico (`piani_fatturazione`, `rate_fatturazione`).
 */
@Injectable()
export class PianiService {
  constructor(
    @InjectModel(PianoFatturazione.name) private readonly piani: Model<PianoFatturazione>,
    @InjectModel(RataFatturazione.name) private readonly rate: Model<RataFatturazione>,
    @InjectModel(MilestoneProgetto.name) private readonly milestone: Model<MilestoneProgetto>,
    @InjectModel(Attivita.name) private readonly attivita: Model<Attivita>,
    @InjectConnection() private readonly connection: Connection,
    private readonly accesso: AccessoFatturazioneService,
    private readonly audit: AuditService,
    private readonly parametri: ParametriService,
    private readonly maturazione: MaturazioneService,
  ) {}

  // ---- Letture ----

  /** Elenco dei piani dei progetti visibili, con lo stato del piano e il conto delle rate. */
  async elenco(s: Soggetto) {
    const visibili = await this.accesso.progettiVisibili(s);
    const ids = visibili.map((v) => v.progetto._id);
    const [piani, conti, clienti] = await Promise.all([
      this.piani.find({ progettoId: { $in: ids } }).lean<PianoDoc[]>().exec(),
      this.rate.aggregate<{ _id: { p: Id; s: string }; n: number }>([
        { $match: { progettoId: { $in: ids } } },
        { $group: { _id: { p: '$progettoId', s: '$stato' }, n: { $sum: 1 } } },
      ]),
      this.connection
        .collection<{ _id: Id; codice: string; ragioneSociale?: string }>('clienti')
        .find({ _id: { $in: visibili.map((v) => v.progetto.clienteId).filter((x): x is Id => !!x) } }, { projection: { codice: 1, ragioneSociale: 1 } })
        .toArray(),
    ]);
    const pianoDi = new Map(piani.map((p) => [String(p.progettoId), p]));
    const nomeCliente = new Map(clienti.map((c) => [String(c._id), c.ragioneSociale ?? c.codice]));
    return visibili.map(({ progetto: p, permessi }) => {
      const piano = pianoDi.get(String(p._id));
      const rate = (stato: string) => conti.find((c) => String(c._id.p) === String(p._id) && c._id.s === stato)?.n ?? 0;
      return {
        progetto: { _id: p._id, codice: p.codice, titolo: p.titolo, stato: p.stato, cliente: p.clienteId ? (nomeCliente.get(String(p.clienteId)) ?? null) : null },
        piano: piano
          ? {
              stato: piano.stato,
              accordi: piano.accordi.map((a) => ({ modalita: a.modalita, nome: a.nome })),
              ...(permessi.vedeEuro ? { valoreCentesimi: piano.accordi.reduce((t, a) => t + (a.modalita === 'canone' ? 0 : (a.valoreCentesimi ?? 0)), 0) } : {}),
            }
          : null,
        rate: { previste: rate('prevista'), daFatturare: rate('daFatturare'), fatturate: rate('fatturata') },
      };
    });
  }

  /** Il piano del progetto (null se non c'è ancora) con rate, totali, problemi per la conferma e permessi. */
  async dettaglio(s: Soggetto, progettoId: string) {
    const { progetto, permessi } = await this.accesso.progetto(s, progettoId);
    return this.vista(progetto, permessi);
  }

  private async vista(progetto: ProgettoFatturazione, permessi: PermessiFatturazione) {
    const piano = await this.piani.findOne({ progettoId: progetto._id }).lean<PianoDoc>().exec();
    const rate = piano ? await this.rate.find({ pianoId: piano._id }).sort({ numero: 1 }).lean<RataSalvata[]>().exec() : [];
    const milestone = await this.milestone.find({ progettoId: progetto._id }, { numero: 1, nome: 1, stato: 1, dataPrevista: 1 }).sort({ numero: 1 }).lean().exec();
    const offerta = piano?.offertaId ? await this.connection.collection('offerte').findOne({ _id: piano.offertaId }, { projection: { numero: 1 } }) : null;
    const modifica = piano ? (piano.stato === 'bozza' ? permessi.gestisce : permessi.correggeConfermato) : permessi.gestisce;
    const euro = permessi.vedeEuro;
    const ordine = new Map((piano?.accordi ?? []).map((a, i) => [String(a._id), i]));
    rate.sort((a, b) => (ordine.get(String(a.accordoId)) ?? 99) - (ordine.get(String(b.accordoId)) ?? 99) || a.numero - b.numero);
    return {
      progetto: { _id: progetto._id, codice: progetto.codice, titolo: progetto.titolo, stato: progetto.stato },
      permessi: { vedeEuro: euro, modifica, conferma: piano?.stato === 'bozza' && permessi.gestisce, annullaRata: permessi.annullaRata },
      offerta: offerta ? { _id: offerta._id, numero: offerta.numero as string } : null,
      piano: piano
        ? { _id: piano._id, stato: piano.stato, conferma: piano.conferma, versione: piano.versione, accordi: euro ? piano.accordi : piano.accordi.map(senzaEuroAccordo) }
        : null,
      rate: rate.map((r) => ({
        _id: r._id,
        accordoId: r.accordoId,
        numero: r.numero,
        descrizione: r.descrizione ?? null,
        ...(euro ? { importoCentesimi: r.importoCentesimi } : {}),
        percentuale: r.percentuale ?? null,
        dataPrevista: r.dataPrevista ?? null,
        condizione: r.condizione,
        milestoneId: r.milestoneId ?? null,
        periodo: r.periodo ?? null,
        stato: r.stato,
        annullamento: r.annullamento ?? null,
        pronta: r.pronta ?? null,
        // La fattura (con l'importo) e gli storni solo a chi vede gli euro.
        ...(euro ? { fattura: r.fattura ?? null, storni: r.storni ?? [] } : {}),
        versione: r.versione,
        ...(euro ? { azioni: azioni(r, permessi) } : {}),
      })),
      ...(euro && piano
        ? {
            totali: piano.accordi.map((a) => {
              const sue = rate.filter((r) => String(r.accordoId) === String(a._id));
              return { accordoId: a._id, valoreCentesimi: a.valoreCentesimi, rateCentesimi: totaleRate(sue), annullateCentesimi: sue.filter((r) => r.stato === 'annullata').reduce((t, r) => t + r.importoCentesimi, 0) };
            }),
            problemi: controlliConferma(piano.accordi, rate),
          }
        : {}),
      milestone: milestone.map((m) => ({ _id: m._id, numero: m.numero, nome: m.nome, stato: m.stato, dataPrevista: m.dataPrevista })),
    };
  }

  // ---- Modifiche ----

  /**
   * Salva il piano (nuovo con versione 0). In bozza lo modificano PM del progetto e PMSenior; confermato anche il
   * controller, e i controlli della conferma devono restare veri. Le rate a mano si allineano a quelle inviate (solo
   * le previste si cambiano o si tolgono); quelle dei canoni si rigenerano.
   */
  async salva(s: Soggetto, progettoId: string, body: unknown) {
    const { progetto, permessi } = await this.accesso.progetto(s, progettoId);
    const { versione, accordi } = leggiPiano(body);
    const attuale = await this.piani.findOne({ progettoId: progetto._id }).lean<PianoDoc>().exec();
    const puo = attuale ? (attuale.stato === 'bozza' ? permessi.gestisce : permessi.correggeConfermato) : permessi.gestisce;
    if (!puo) {
      throw new ForbiddenException(
        attuale?.stato === 'confermato'
          ? 'Il piano confermato lo correggono il PM del progetto, i PMSenior e il controller'
          : 'Il piano di fatturazione lo preparano il PM del progetto e i PMSenior',
      );
    }
    if (!attuale && versione !== 0) throw conflitto();
    if (attuale && versione !== attuale.versione) throw conflitto();
    await this.controllaRiferimenti(progetto._id, accordi);
    const mesiCanoni = await this.mesiCanoni();

    await this.connection.transaction(async (session) => {
      let piano: PianoDoc;
      const daSalvare = accordi.map(accordoDaSalvare);
      if (!attuale) {
        const [nuovo] = await this.piani.create([{ progettoId: progetto._id, offertaId: null, stato: 'bozza', conferma: null, accordi: daSalvare, versione: 1 }], { session });
        piano = nuovo.toObject() as unknown as PianoDoc;
      } else {
        // Gli accordi esistenti devono essere quelli del piano: un _id sconosciuto è un errore della pagina.
        const noti = new Set(attuale.accordi.map((a) => String(a._id)));
        const ignoto = accordi.find((a) => a.esistente && !noti.has(String(a._id)));
        if (ignoto) throw new BadRequestException(`accordi: l'accordo "${ignoto.nome}" non è di questo piano`);
        const aggiornato = await this.piani
          .findOneAndUpdate({ _id: attuale._id, versione }, { $set: { accordi: daSalvare }, $inc: { versione: 1 } }, { returnDocument: 'after', session })
          .lean<PianoDoc>()
          .exec();
        if (!aggiornato) throw conflitto();
        piano = aggiornato;
      }
      const primaRate = attuale ? await this.rate.find({ pianoId: piano._id }).session(session).lean<RataSalvata[]>().exec() : [];
      await this.allineaRate(piano, accordi, primaRate, mesiCanoni, session);
      const dopoRate = await this.rate.find({ pianoId: piano._id }).session(session).lean<RataSalvata[]>().exec();
      if (piano.stato === 'confermato') {
        const problemi = controlliConferma(piano.accordi, dopoRate);
        if (problemi.length) throw new BadRequestException(`Il piano è confermato e deve restare coerente: ${problemi.join('; ')}`);
      }
      const diff = differenze({ accordi: attuale ? riassunto(attuale.accordi, primaRate) : [] }, { accordi: riassunto(piano.accordi, dopoRate) });
      if (!attuale) {
        await this.audit.registra({ collezione: 'piani_fatturazione', documentoId: piano._id, operazione: 'creazione', dopo: { progettoId: progetto._id, accordi: riassunto(piano.accordi, dopoRate) } }, session);
      } else if (diff) {
        await this.audit.registra({ collezione: 'piani_fatturazione', documentoId: piano._id, operazione: 'modifica', ...diff }, session);
      }
      // Piano confermato: le rate nuove o spostate a una data passata maturano subito (G3).
      if (piano.stato === 'confermato') await this.maturazione.maturaPiano(piano._id, new Date(), session);
    });
    return this.vista(progetto, permessi);
  }

  /** Conferma il piano in bozza se i controlli sono a posto (PM del progetto e PMSenior). */
  async conferma(s: Soggetto, progettoId: string, body: unknown) {
    const { progetto, permessi } = await this.accesso.progetto(s, progettoId);
    if (!permessi.gestisce) throw new ForbiddenException('Il piano lo confermano il PM del progetto e i PMSenior');
    const versione = numero(corpo(body).versione, 'versione', { obbligatorio: true, intero: true, min: 1 })!;
    const piano = await this.piani.findOne({ progettoId: progetto._id }).lean<PianoDoc>().exec();
    if (!piano) throw new NotFoundException('Il progetto non ha ancora un piano di fatturazione');
    if (piano.stato !== 'bozza') throw new ConflictException('Il piano è già confermato');
    const rate = await this.rate.find({ pianoId: piano._id }).lean<RataSalvata[]>().exec();
    const problemi = controlliConferma(piano.accordi, rate);
    if (problemi.length) throw new BadRequestException(`Il piano non si può ancora confermare: ${problemi.join('; ')}`);
    await this.connection.transaction(async (session) => {
      const conferma = { da: utenteCorrente(), il: new Date() };
      const r = await this.piani.updateOne({ _id: piano._id, versione, stato: 'bozza' }, { $set: { stato: 'confermato', conferma }, $inc: { versione: 1 } }, { session }).exec();
      if (!r.modifiedCount) throw conflitto();
      await this.audit.registra({ collezione: 'piani_fatturazione', documentoId: piano._id, operazione: 'stato: confermato', prima: { stato: 'bozza' }, dopo: { stato: 'confermato' } }, session);
      // Con la conferma maturano le rate già arrivate alla data e quelle di milestone già raggiunte (G3).
      await this.maturazione.maturaPiano(piano._id, new Date(), session);
    });
    return this.vista(progetto, permessi);
  }

  /** Toglie una rata prevista o da fatturare (es. di un canone che non prosegue), con il motivo (decisione 7). */
  async annullaRata(s: Soggetto, rataId: string, body: unknown) {
    const { rata, progetto, permessi } = await this.rataGuidata(s, rataId);
    const motivo = testo(corpo(body).motivo, 'motivo', { obbligatorio: true, max: 500 })!;
    if (rata.stato !== 'prevista' && rata.stato !== 'daFatturare') throw new ConflictException(`La rata è ${rata.stato}: si toglie solo finché non è fatturata`);
    await this.cambiaStatoRata(rata, rata.stato, 'annullata', { annullamento: { da: utenteCorrente(), il: new Date(), motivo }, pronta: null }, { motivo });
    return this.vista(progetto, permessi);
  }

  /** Riporta a prevista una rata annullata per errore. */
  async ripristinaRata(s: Soggetto, rataId: string) {
    const { rata, progetto, permessi } = await this.rataGuidata(s, rataId);
    if (rata.stato !== 'annullata') throw new ConflictException('La rata non è annullata');
    await this.cambiaStatoRata(rata, 'annullata', 'prevista', { annullamento: null }, {});
    return this.vista(progetto, permessi);
  }

  /**
   * Bozza del piano dal progetto creato da un'offerta vinta (RF-02), nella stessa transazione della creazione del
   * progetto. Un accordo del tipo dell'offerta, da rivedere e confermare.
   */
  async creaDaOfferta(progettoId: Id, offertaId: Id, offerta: OffertaPerPiano, session: ClientSession) {
    const accordo = accordoDaOfferta(offerta, new Date());
    const [piano] = await this.piani.create([{ progettoId, offertaId, stato: 'bozza', conferma: null, accordi: [accordoDaSalvare(accordo)], versione: 1 }], { session });
    const doc = piano.toObject() as unknown as PianoDoc;
    await this.allineaRate(doc, [accordo], [], 0, session);
    const rate = await this.rate.find({ pianoId: doc._id }).session(session).lean<RataSalvata[]>().exec();
    await this.audit.registra(
      { collezione: 'piani_fatturazione', documentoId: doc._id, operazione: 'creazione', dopo: { progettoId, daOfferta: offerta.numero, accordi: riassunto(doc.accordi, rate) } },
      session,
    );
  }

  // ---- Parte interna ----

  private async mesiCanoni() {
    const p = { ...PARAMETRO_PREDEFINITO, ...(await this.parametri.leggi<Partial<typeof PARAMETRO_PREDEFINITO>>('fatturazione', PARAMETRO_PREDEFINITO)) };
    return p.mesiCanoni;
  }

  /** Attività degli accordi e milestone delle rate devono essere del progetto (le milestone non annullate). */
  private async controllaRiferimenti(progettoId: Id, accordi: readonly AccordoInIngresso[]) {
    const attivita = [...new Set(accordi.flatMap((a) => a.attivitaIds.map(String)))];
    if (attivita.length && (await this.attivita.countDocuments({ _id: { $in: attivita.map((x) => new mongoose.Types.ObjectId(x)) }, progettoId }).exec()) !== attivita.length) {
      throw new BadRequestException('attivitaIds: ci sono attività che non sono di questo progetto');
    }
    const milestone = [...new Set(accordi.flatMap((a) => a.rate.filter((r) => r.milestoneId).map((r) => String(r.milestoneId))))];
    if (
      milestone.length &&
      (await this.milestone.countDocuments({ _id: { $in: milestone.map((x) => new mongoose.Types.ObjectId(x)) }, progettoId, stato: { $ne: 'annullata' } }).exec()) !== milestone.length
    ) {
      throw new BadRequestException('milestoneId: le rate si legano a milestone di questo progetto non annullate');
    }
  }

  /**
   * Allinea le rate agli accordi salvati. Accordi tolti o cambiati di modalità: si tolgono le loro rate previste o
   * annullate (409 se ce n'è una da fatturare o fatturata). A corpo e pacchetto: le rate inviate aggiornano le previste
   * con lo stesso numero, quelle nuove prendono il numero seguente, le previste non inviate si tolgono. Canoni: periodi.
   */
  private async allineaRate(piano: PianoDoc, accordi: readonly AccordoInIngresso[], prima: readonly RataSalvata[], mesiCanoni: number, session: ClientSession) {
    const nuovi = new Map(accordi.map((a) => [String(a._id), a]));
    const vecchi = new Map(prima.map((r) => [String(r.accordoId), [] as RataSalvata[]]));
    for (const r of prima) vecchi.get(String(r.accordoId))!.push(r);
    const modalitaPrima = new Map<string, string>();
    for (const r of prima) modalitaPrima.set(String(r.accordoId), r.condizione === 'canone' ? 'canone' : r.condizione === 'consuntivo' ? 'consuntivo' : 'manuale');

    // Accordi tolti o di altra natura.
    for (const [accordoId, sue] of vecchi) {
      const a = nuovi.get(accordoId);
      const tipoNuovo = !a ? null : a.modalita === 'canone' ? 'canone' : a.modalita === 'consuntivo' ? 'consuntivo' : 'manuale';
      if (a && tipoNuovo === modalitaPrima.get(accordoId)) continue;
      const bloccanti = sue.filter((r) => r.stato === 'daFatturare' || r.stato === 'fatturata');
      if (bloccanti.length) throw new ConflictException(`L'accordo ha rate già ${bloccanti[0].stato === 'fatturata' ? 'fatturate' : 'da fatturare'}: non si toglie né si cambia di modalità`);
      await this.rate.deleteMany({ _id: { $in: sue.map((r) => r._id) } }, { session }).exec();
      vecchi.set(accordoId, []);
    }

    const base = (a: AccordoInIngresso) => ({ progettoId: piano.progettoId, pianoId: piano._id, accordoId: a._id, versione: 1, stato: 'prevista' as const, annullamento: null });
    for (const a of accordi) {
      const sue = vecchi.get(String(a._id)) ?? [];
      if (CON_RATE_MANUALI.includes(a.modalita)) {
        const perNumero = new Map(sue.map((r) => [r.numero, r]));
        const importi = importiRate(a.valoreCentesimi ?? 0, a.rate);
        let prossimo = sue.reduce((m, r) => Math.max(m, r.numero), 0) + 1;
        const tenute = new Set<number>();
        for (const [i, r] of a.rate.entries()) {
          const campi = {
            descrizione: r.descrizione,
            percentuale: r.percentuale,
            importoCentesimi: importi[i],
            dataPrevista: r.dataPrevista,
            condizione: r.condizione,
            milestoneId: r.milestoneId,
          };
          const esistente = r.numero !== null ? perNumero.get(r.numero) : undefined;
          if (r.numero !== null && !esistente) throw new BadRequestException(`accordi: la rata ${r.numero} di "${a.nome}" non esiste`);
          if (esistente) {
            if (esistente.stato !== 'prevista') throw new ConflictException(`La rata ${esistente.numero} di "${a.nome}" è ${esistente.stato}: non si modifica più`);
            tenute.add(esistente.numero);
            // Il legame con un SAL resta finché la rata aspetta un SAL (G5).
            await this.rate.updateOne({ _id: esistente._id, stato: 'prevista' }, { $set: { ...campi, ...(r.condizione !== 'sal' ? { salId: null } : {}) }, $inc: { versione: 1 } }, { session }).exec();
          } else {
            await this.rate.create([{ ...base(a), ...campi, numero: prossimo++, periodo: null, salId: null }], { session });
          }
        }
        const daTogliere = sue.filter((r) => r.stato === 'prevista' && !tenute.has(r.numero)).map((r) => r._id);
        if (daTogliere.length) await this.rate.deleteMany({ _id: { $in: daTogliere } }, { session }).exec();
      } else if (a.modalita === 'canone') {
        await this.allineaCanone(piano, a, sue, mesiCanoni, session);
      }
      // A consuntivo le rate nascono alla chiusura del mese (G4).
    }
  }

  /**
   * Rate di un canone allineate ai periodi fino a `mesiCanoni` mesi da oggi (decisione 7): nuove, aggiornate (solo
   * previste) e tolte oltre la fine. Le rate da fatturare, fatturate o tolte a mano non si toccano.
   */
  private async allineaCanone(piano: PianoDoc, a: Accordo, sue: readonly RataDoc[], mesiCanoni: number, session: ClientSession) {
    const base = { progettoId: piano.progettoId, pianoId: piano._id, accordoId: a._id, versione: 1, stato: 'prevista' as const, annullamento: null };
    const fino = aggiungiMesi(new Date(), mesiCanoni);
    const ops = allineaCanone(sue, periodiCanone(a, fino));
    for (const p of ops.crea) {
      await this.rate.create(
        [{ ...base, numero: p.numero, descrizione: null, importoCentesimi: p.importoCentesimi, percentuale: null, dataPrevista: p.dataPrevista, condizione: 'canone', milestoneId: null, salId: null, periodo: { dal: p.dal, al: p.al } }],
        { session },
      );
    }
    for (const x of ops.aggiorna) {
      await this.rate
        .updateOne({ _id: x._id, stato: 'prevista' }, { $set: { importoCentesimi: x.periodo.importoCentesimi, dataPrevista: x.periodo.dataPrevista, periodo: { dal: x.periodo.dal, al: x.periodo.al } }, $inc: { versione: 1 } }, { session })
        .exec();
    }
    if (ops.elimina.length) await this.rate.deleteMany({ _id: { $in: ops.elimina }, stato: 'prevista' }, { session }).exec();
  }

  /**
   * Rigenera le rate di tutti i canoni (lavoro notturno, fase 6 G3): man mano che passano i mesi la finestra dei
   * `mesiCanoni` mesi avanza e nascono le rate dei nuovi periodi. Restituisce i piani toccati.
   */
  async rigeneraCanoni(): Promise<number> {
    const mesiCanoni = await this.mesiCanoni();
    const piani = await this.piani.find({ 'accordi.modalita': 'canone' }).lean<PianoDoc[]>().exec();
    for (const piano of piani) {
      await this.connection.transaction(async (session) => {
        for (const a of piano.accordi.filter((x) => x.modalita === 'canone')) {
          const sue = await this.rate.find({ pianoId: piano._id, accordoId: a._id }).session(session).lean<RataSalvata[]>().exec();
          await this.allineaCanone(piano, a, sue, mesiCanoni, session);
        }
      });
    }
    return piani.length;
  }

  /** La rata con il suo progetto, se chi chiede può annullarla (404 se non la vede, 403 se non può). */
  private async rataGuidata(s: Soggetto, rataId: string) {
    const _id = idRotta(rataId);
    const rata = _id ? await this.rate.findById(_id).lean<RataSalvata>().exec() : null;
    if (!rata) throw new NotFoundException('Rata non trovata');
    const { progetto, permessi } = await this.accesso.progetto(s, rata.progettoId).catch(() => {
      throw new NotFoundException('Rata non trovata');
    });
    if (!permessi.annullaRata) throw new ForbiddenException('Le rate le tolgono il PM del progetto, i PMSenior e il controller');
    return { rata, progetto, permessi };
  }

  private async cambiaStatoRata(rata: RataSalvata, da: StatoRata, a: StatoRata, $set: Record<string, unknown>, dettagli: Record<string, unknown>) {
    await this.connection.transaction(async (session) => {
      const r = await this.rate.updateOne({ _id: rata._id, stato: da }, { $set: { ...$set, stato: a }, $inc: { versione: 1 } }, { session }).exec();
      if (!r.modifiedCount) throw new ConflictException('La rata è stata modificata da qualcun altro: ricarica e riprova');
      await this.audit.registra({ collezione: 'rate_fatturazione', documentoId: rata._id, operazione: `stato: ${a}`, prima: { stato: da }, dopo: { stato: a, ...dettagli } }, session);
    });
  }
}
