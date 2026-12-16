import { ConflictException, Injectable, type OnModuleInit } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import mongoose, { type ClientSession, type Connection, type Model } from 'mongoose';
import { PeriodiService } from '../../consuntivazione/periodi/periodi.service.js';
import { ruoloAllaData, type VoceStoricoRuolo } from '../../consuntivazione/tariffe/risoluzione.js';
import { AuditService } from '../../infrastruttura/audit.service.js';
import { ParametriService } from '../../infrastruttura/parametri.service.js';
import { risolviVendita, type VoceListinoPeriodo } from '../../offerte/listino/risoluzione-listino.js';
import type { ProgettoFatturazione } from '../accesso.service.js';
import type { Accordo, CondizioneRata, Modalita, StatoRata } from '../piani/piano.js';
import { PianoFatturazione, RataFatturazione } from '../piani/piano.schema.js';
import {
  avanzamentoAllaData,
  avvisi,
  type CambioAvanzamento,
  type ConsumoPacchetto,
  confronto,
  daMesePeriodo,
  type DettaglioRuolo,
  dettaglioConsuntivo,
  fatturatoAl,
  fineDelMese,
  giornateDettaglio,
  maturatoCanone,
  maturatoCorpo,
  maturatoPacchetto,
  nomeDelMese,
  type OraValorizzata,
  primoDelMese,
  tariffaDelRuolo,
  totaleDettaglio,
} from './maturato.js';

type Id = mongoose.Types.ObjectId;
const GIORNO = 86_400_000;

type PianoM = { _id: Id; progettoId: Id; stato: 'bozza' | 'confermato'; accordi: Accordo[] };
type RataM = {
  _id: Id;
  pianoId: Id;
  accordoId: Id;
  numero: number;
  stato: StatoRata;
  condizione: CondizioneRata;
  importoCentesimi: number;
  periodo?: { dal: Date; al: Date } | null;
  fattura?: { data: Date; importoCentesimi: number } | null;
};
/** Una riga di consuntivo approvata (o chiusa) del progetto. */
type OraGrezza = { progettoId: Id; attivitaId: Id | null; risorsaId: Id; data: Date; minuti: number };
export type ProgettoMaturato = Pick<ProgettoFatturazione, '_id' | 'codice' | 'titolo' | 'clienteId' | 'centroCostoId' | 'percentualeCompletamento'>;

/** Il maturato di un accordo alla data. */
export interface RisultatoAccordo {
  accordoId: Id;
  nome: string;
  modalita: Modalita;
  avanzamento: number | null;
  giornate: number | null;
  maturatoCentesimi: number;
  fatturatoCentesimi: number;
  daEmettereCentesimi: number;
  anticipatoCentesimi: number;
  pacchetto: ConsumoPacchetto | null;
  dettaglio: (DettaglioRuolo & { ruolo: string | null })[] | null;
  avvisi: string[];
}

/** Il contesto letto una volta per un calcolo: piani, rate, ore, ruoli, listino, parametri. */
interface Contesto {
  d: Date;
  piani: PianoM[];
  rate: RataM[];
  cambi: Map<string, CambioAvanzamento[]>;
  ore: OraGrezza[];
  storicoRuoli: Map<string, VoceStoricoRuolo[]>;
  listino: VoceListinoPeriodo[];
  nomiRuoli: Map<string, string>;
  oreGiorno: number;
  soglia: number;
  vecchio: number;
}

const conOre = (m: Modalita) => m === 'consuntivo' || m === 'pacchetto';

/**
 * Ricavo maturato (fase 6, blocco G4): calcolo per progetto e accordo a una data, rata del consuntivo e SAL interno
 * (collection `maturato_mensile`) alla chiusura del mese, ritirati alla riapertura (decisioni 4 e 10; scelta T3:
 * ascoltatore dei Periodi nella stessa transazione).
 */
@Injectable()
export class MaturatoService implements OnModuleInit {
  constructor(
    @InjectModel(PianoFatturazione.name) private readonly piani: Model<PianoFatturazione>,
    @InjectModel(RataFatturazione.name) private readonly rate: Model<RataFatturazione>,
    @InjectConnection() private readonly connection: Connection,
    private readonly parametri: ParametriService,
    private readonly audit: AuditService,
    private readonly moduleRef: ModuleRef,
  ) {}

  onModuleInit() {
    const periodi = this.moduleRef.get(PeriodiService, { strict: false });
    periodi.registraAscoltatore({
      chiusura: (mese, session, da) => this.chiusuraMese(daMesePeriodo(mese), session, da),
      riapertura: (mese, session) => this.riaperturaMese(daMesePeriodo(mese), session),
    });
  }

  // ---- Calcolo ----

  /** Maturato alla data `d` degli accordi dei piani confermati dei progetti indicati, per progetto. */
  async calcola(progetti: readonly ProgettoMaturato[], d: Date, session?: ClientSession): Promise<Map<string, RisultatoAccordo[]>> {
    const ctx = await this.contesto(progetti, d, session);
    const perProgetto = new Map(progetti.map((p) => [String(p._id), p]));
    const esito = new Map<string, RisultatoAccordo[]>();
    for (const piano of ctx.piani) {
      const progetto = perProgetto.get(String(piano.progettoId));
      if (!progetto) continue;
      esito.set(String(progetto._id), this.calcolaPiano(progetto, piano, ctx));
    }
    return esito;
  }

  private calcolaPiano(progetto: ProgettoMaturato, piano: PianoM, ctx: Contesto): RisultatoAccordo[] {
    const aOre = piano.accordi.filter((a) => conOre(a.modalita));
    const condivise = aOre.filter((a) => !a.attivitaIds.length).length > 1;
    return piano.accordi.map((a) => {
      const sue = ctx.rate.filter((r) => String(r.accordoId) === String(a._id));
      const fatturato = fatturatoAl(sue, ctx.d);
      let maturato = 0;
      let avanzamento: number | null = null;
      let giornate: number | null = null;
      let pacchetto: ConsumoPacchetto | null = null;
      let dettaglio: RisultatoAccordo['dettaglio'] = null;
      let segnalazioni: string[] = [];
      if (a.modalita === 'corpo') {
        const av = avanzamentoAllaData(progetto.percentualeCompletamento ?? 0, ctx.cambi.get(String(progetto._id)) ?? [], ctx.d);
        avanzamento = av.percentuale;
        maturato = maturatoCorpo(a.valoreCentesimi ?? 0, av.percentuale);
        segnalazioni = avvisi({ modalita: 'corpo', avanzamentoIl: av.il, avanzamentoVecchioGiorni: ctx.vecchio }, ctx.d);
      } else if (a.modalita === 'canone') {
        const periodi = sue.filter((r) => r.condizione === 'canone' && r.stato !== 'annullata' && r.periodo).map((r) => ({ ...r.periodo!, importoCentesimi: r.importoCentesimi }));
        maturato = maturatoCanone(periodi, ctx.d);
      } else {
        const det = this.dettaglioAccordo(progetto, a, ctx, null, ctx.d);
        giornate = giornateDettaglio(det);
        dettaglio = det.map((x) => ({ ...x, ruolo: x.ruoloId ? (ctx.nomiRuoli.get(x.ruoloId) ?? null) : null }));
        if (a.modalita === 'consuntivo') {
          maturato = totaleDettaglio(det);
          segnalazioni = avvisi(
            {
              modalita: 'consuntivo',
              ruoliSenzaTariffa: dettaglio.filter((x) => x.importoCentesimi === null).map((x) => x.ruolo ?? 'Ruolo non indicato'),
              giornate,
              tettoGiornate: a.tettoGiornate,
              maturatoCentesimi: maturato,
              tettoCentesimi: a.tettoCentesimi,
              oreCondivise: condivise && !a.attivitaIds.length,
            },
            ctx.d,
          );
        } else {
          pacchetto = maturatoPacchetto(a.valoreCentesimi ?? 0, a.giornateAcquistate ?? 0, giornate);
          maturato = pacchetto.importoCentesimi;
          segnalazioni = avvisi({ modalita: 'pacchetto', pacchetto, sogliaPacchettoPercento: ctx.soglia, oreCondivise: condivise && !a.attivitaIds.length }, ctx.d);
        }
      }
      return {
        accordoId: a._id,
        nome: a.nome,
        modalita: a.modalita,
        avanzamento,
        giornate,
        maturatoCentesimi: maturato,
        fatturatoCentesimi: fatturato,
        ...confronto(maturato, fatturato),
        pacchetto,
        dettaglio,
        avvisi: segnalazioni,
      };
    });
  }

  /**
   * Dettaglio per ruolo delle ore approvate dell'accordo dal giorno `da` (o dall'inizio) al giorno `a`, dentro le
   * date dell'accordo e, se indicate, solo sulle sue attività. Tariffe alla data del lavoro (decisione 5).
   */
  private dettaglioAccordo(progetto: ProgettoMaturato, a: Accordo, ctx: Contesto, da: Date | null, fino: Date): DettaglioRuolo[] {
    return dettaglioConsuntivo(this.oreAccordo(progetto, a, ctx, da, fino), ctx.oreGiorno);
  }

  private oreAccordo(progetto: ProgettoMaturato, a: Accordo, ctx: Contesto, da: Date | null, fino: Date): (OraValorizzata & { data: Date })[] {
    const attivita = new Set(a.attivitaIds.map(String));
    const inizio = Math.max(da?.getTime() ?? -Infinity, a.dal?.getTime() ?? -Infinity);
    const fine = Math.min(fino.getTime(), a.al?.getTime() ?? Infinity);
    return ctx.ore
      .filter(
        (o) =>
          String(o.progettoId) === String(progetto._id) &&
          o.data.getTime() >= inizio &&
          o.data.getTime() <= fine &&
          (!attivita.size || (o.attivitaId !== null && attivita.has(String(o.attivitaId)))),
      )
      .map((o) => {
        const ruoloId = ruoloAllaData(ctx.storicoRuoli.get(String(o.risorsaId)), o.data);
        const listino = ruoloId ? risolviVendita(ruoloId, progetto.clienteId ?? null, o.data, ctx.listino).centesimiGiorno : null;
        return { ruoloId, attivitaId: o.attivitaId ? String(o.attivitaId) : null, minuti: o.minuti, tariffaCentesimiGiorno: tariffaDelRuolo(a, ruoloId, listino), data: o.data };
      });
  }

  private async contesto(progetti: readonly ProgettoMaturato[], d: Date, session?: ClientSession): Promise<Contesto> {
    const s = session ?? null;
    const ids = progetti.map((p) => p._id);
    const piani = await this.piani.find({ progettoId: { $in: ids }, stato: 'confermato' }).session(s).lean<PianoM[]>().exec();
    const rate = piani.length ? await this.rate.find({ pianoId: { $in: piani.map((p) => p._id) } }).session(s).lean<RataM[]>().exec() : [];
    const conCorpo = piani.filter((p) => p.accordi.some((a) => a.modalita === 'corpo')).map((p) => p.progettoId);
    const conOreIds = piani.filter((p) => p.accordi.some((a) => conOre(a.modalita))).map((p) => p.progettoId);
    const db = this.connection;
    const [cambi, ore, listino, ruoli, oreGiorno, par] = await Promise.all([
      conCorpo.length
        ? db
            .collection<CambioAvanzamento & { progettoId: Id }>('avanzamenti')
            .find({ progettoId: { $in: conCorpo }, attivitaId: null }, { session: session ?? undefined, projection: { progettoId: 1, il: 1, valorePrecedente: 1, valoreNuovo: 1 } })
            .toArray()
        : [],
      conOreIds.length ? this.oreApprovate(conOreIds, d, session) : [],
      conOreIds.length ? db.collection<VoceListinoPeriodo>('listino_vendita').find({}, { session: session ?? undefined }).toArray() : [],
      db.collection<{ _id: Id; descrizione: string; codice: string }>('ruoli').find({}, { projection: { descrizione: 1, codice: 1 }, session: session ?? undefined }).toArray(),
      this.parametri.leggi<number>('oreGiorno', 8),
      this.parametri.leggi<{ sogliaPacchettoPercento: number; avanzamentoVecchioGiorni: number }>('fatturazione', { sogliaPacchettoPercento: 80, avanzamentoVecchioGiorni: 31 }),
    ]);
    const risorse = ore.length
      ? await db
          .collection<{ _id: Id; storicoRuoli?: VoceStoricoRuolo[] }>('risorse')
          .find({ _id: { $in: [...new Set(ore.map((o) => String(o.risorsaId)))].map((x) => new mongoose.Types.ObjectId(x)) } }, { projection: { storicoRuoli: 1 }, session: session ?? undefined })
          .toArray()
      : [];
    const perProgetto = new Map<string, CambioAvanzamento[]>();
    for (const c of cambi) {
      const k = String(c.progettoId);
      perProgetto.set(k, [...(perProgetto.get(k) ?? []), c]);
    }
    return {
      d,
      piani,
      rate,
      cambi: perProgetto,
      ore,
      storicoRuoli: new Map(risorse.map((r) => [String(r._id), r.storicoRuoli ?? []])),
      listino,
      nomiRuoli: new Map(ruoli.map((r) => [String(r._id), r.descrizione ?? r.codice])),
      oreGiorno,
      soglia: par.sogliaPacchettoPercento,
      vecchio: par.avanzamentoVecchioGiorni,
    };
  }

  /** Righe di consuntivo approvate o chiuse dei progetti fino al giorno `d` compreso. */
  private async oreApprovate(progettoIds: readonly Id[], d: Date, session?: ClientSession): Promise<OraGrezza[]> {
    return this.connection
      .collection('consuntivi')
      .aggregate<OraGrezza>(
        [
          { $match: { data: { $lt: new Date(d.getTime() + GIORNO) }, 'righe.progettoId': { $in: progettoIds } } },
          { $unwind: '$righe' },
          { $match: { 'righe.progettoId': { $in: progettoIds }, 'righe.stato': { $in: ['approvata', 'chiusa'] } } },
          { $project: { _id: 0, progettoId: '$righe.progettoId', attivitaId: '$righe.attivitaId', risorsaId: 1, data: 1, minuti: '$righe.minuti' } },
        ],
        { session: session ?? undefined },
      )
      .toArray();
  }

  /**
   * Ore approvate valorizzate degli accordi a consuntivo dei piani confermati, mese per mese (previsione, G6: media
   * degli ultimi mesi). Chiave "progettoId|accordoId|AAAA-MM".
   */
  async consuntivoPerMesi(progetti: readonly ProgettoMaturato[], mesi: readonly string[]): Promise<Map<string, number>> {
    const esito = new Map<string, number>();
    if (!mesi.length || !progetti.length) return esito;
    const ultimo = [...mesi].sort().at(-1)!;
    const ctx = await this.contesto(progetti, fineDelMese(ultimo));
    for (const piano of ctx.piani) {
      const progetto = progetti.find((p) => String(p._id) === String(piano.progettoId));
      if (!progetto) continue;
      for (const a of piano.accordi.filter((x) => x.modalita === 'consuntivo')) {
        for (const m of mesi) esito.set(`${String(progetto._id)}|${String(a._id)}|${m}`, totaleDettaglio(this.dettaglioAccordo(progetto, a, ctx, primoDelMese(m), fineDelMese(m))));
      }
    }
    return esito;
  }

  /** Righe del rendiconto mensile degli accordi a consuntivo: per ruolo (tariffa e importo) e per attività. */
  async righeRendiconto(progetto: ProgettoMaturato, accordi: readonly Accordo[], dal: Date, al: Date) {
    const ctx = await this.contesto([progetto], al);
    const attivita = await this.connection
      .collection<{ _id: Id; codice: string; descrizione: string }>('attivita')
      .find({ progettoId: progetto._id }, { projection: { codice: 1, descrizione: 1 } })
      .toArray();
    const nomeAttivita = new Map(attivita.map((x) => [String(x._id), `${x.codice} ${x.descrizione}`]));
    const nomeRuolo = (id: string | null) => (id ? (ctx.nomiRuoli.get(id) ?? 'Ruolo sconosciuto') : 'Ruolo non indicato');
    const ruoli: { accordo: string; ruolo: string; giornate: number; centesimiGiorno: number | null; importoCentesimi: number | null }[] = [];
    const perAttivita: { accordo: string; attivita: string; ruolo: string; giornate: number }[] = [];
    for (const a of accordi) {
      const ore = this.oreAccordo(progetto, a, ctx, dal, al);
      for (const d of dettaglioConsuntivo(ore, ctx.oreGiorno)) ruoli.push({ accordo: a.nome, ruolo: nomeRuolo(d.ruoloId), giornate: d.giornate, centesimiGiorno: d.centesimiGiorno, importoCentesimi: d.importoCentesimi });
      const gruppi = new Map<string, OraValorizzata[]>();
      for (const o of ore) {
        const k = `${o.attivitaId ?? '-'}|${o.ruoloId ?? '-'}`;
        gruppi.set(k, [...(gruppi.get(k) ?? []), o]);
      }
      for (const g of gruppi.values()) {
        perAttivita.push({
          accordo: a.nome,
          attivita: g[0].attivitaId ? (nomeAttivita.get(g[0].attivitaId) ?? '—') : 'Senza attività',
          ruolo: nomeRuolo(g[0].ruoloId),
          giornate: giornateDettaglio(dettaglioConsuntivo(g, ctx.oreGiorno)),
        });
      }
    }
    perAttivita.sort((x, y) => x.accordo.localeCompare(y.accordo) || x.attivita.localeCompare(y.attivita) || x.ruolo.localeCompare(y.ruolo));
    return { ruoli, attivita: perAttivita, oreGiorno: ctx.oreGiorno };
  }

  // ---- Chiusura e riapertura del mese ----

  /**
   * Chiusura di un mese (AAAA-MM): per ogni accordo a consuntivo dei piani confermati nasce la rata del mese, da
   * fatturare, con il dettaglio per ruolo (decisione 4); poi si salva il SAL interno di tutti i progetti con un piano
   * confermato (decisione 10).
   */
  async chiusuraMese(mese: string, session: ClientSession, da: string) {
    const piani = await this.piani.find({ stato: 'confermato' }, { progettoId: 1 }).session(session).lean().exec();
    if (!piani.length) return;
    const progetti = await this.connection
      .collection<ProgettoMaturato>('progetti')
      .find({ _id: { $in: piani.map((p) => p.progettoId) } }, { projection: { codice: 1, titolo: 1, clienteId: 1, centroCostoId: 1, percentualeCompletamento: 1 }, session })
      .toArray();
    const fine = fineDelMese(mese);
    const inizio = primoDelMese(mese);

    // Rate del consuntivo del mese.
    const ctx = await this.contesto(progetti, fine, session);
    for (const piano of ctx.piani) {
      const progetto = progetti.find((p) => String(p._id) === String(piano.progettoId))!;
      for (const a of piano.accordi.filter((x) => x.modalita === 'consuntivo')) {
        const det = this.dettaglioAccordo(progetto, a, ctx, inizio, fine);
        if (!det.length) continue;
        const gia = ctx.rate.filter((r) => String(r.accordoId) === String(a._id));
        if (gia.some((r) => r.condizione === 'consuntivo' && r.periodo && r.periodo.dal.getTime() === inizio.getTime())) continue;
        const numero = Math.max(0, ...gia.map((r) => r.numero)) + 1;
        const importo = totaleDettaglio(det);
        const rata = {
          progettoId: piano.progettoId,
          pianoId: piano._id,
          accordoId: a._id,
          numero,
          descrizione: `Consuntivo di ${nomeDelMese(mese)}`,
          importoCentesimi: importo,
          percentuale: null,
          dataPrevista: fine,
          condizione: 'consuntivo',
          milestoneId: null,
          salId: null,
          periodo: { dal: inizio, al: fine },
          dettaglio: det.map((x) => ({ ...x, ruoloId: x.ruoloId ? new mongoose.Types.ObjectId(x.ruoloId) : null })),
          stato: 'daFatturare',
          pronta: { il: new Date(), perche: 'consuntivo', da },
          fattura: null,
          storni: [],
          annullamento: null,
          versione: 1,
        };
        const [creata] = await this.rate.create([rata as unknown as RataFatturazione], { session });
        ctx.rate.push({ ...rata, _id: creata._id } as unknown as RataM);
        await this.audit.registra(
          { collezione: 'rate_fatturazione', documentoId: creata._id, operazione: 'creazione', prima: null, dopo: { stato: 'daFatturare', perche: 'consuntivo', mese, importoCentesimi: importo, giornate: giornateDettaglio(det) } },
          session,
        );
      }
    }

    // SAL interno del mese, con le rate appena nate.
    const adesso = new Date();
    const righe = [];
    for (const piano of ctx.piani) {
      const progetto = progetti.find((p) => String(p._id) === String(piano.progettoId))!;
      for (const r of this.calcolaPiano(progetto, piano, ctx)) {
        righe.push({
          mese,
          progettoId: progetto._id,
          accordoId: r.accordoId,
          modalita: r.modalita,
          nome: r.nome,
          centroCostoId: progetto.centroCostoId ?? null,
          clienteId: progetto.clienteId ?? null,
          maturatoCentesimi: r.maturatoCentesimi,
          fatturatoCentesimi: r.fatturatoCentesimi,
          daEmettereCentesimi: r.daEmettereCentesimi,
          anticipatoCentesimi: r.anticipatoCentesimi,
          avanzamento: r.avanzamento,
          giornate: r.giornate,
          pacchetto: r.pacchetto,
          dettaglio: r.dettaglio,
          avvisi: r.avvisi,
          calcolatoIl: adesso,
          creatoIl: adesso,
          creatoDa: da,
        });
      }
    }
    const coll = this.connection.collection('maturato_mensile');
    await coll.deleteMany({ mese }, { session });
    if (righe.length) await coll.insertMany(righe, { session });
  }

  /**
   * Riapertura: si tolgono le rate del consuntivo del mese e il SAL interno; si rifanno alla nuova chiusura. Se una
   * rata del consuntivo del mese è già fatturata il mese non si riapre (409): prima va stornata.
   */
  async riaperturaMese(mese: string, session: ClientSession) {
    const inizio = primoDelMese(mese);
    const rate = await this.rate.find({ condizione: 'consuntivo', 'periodo.dal': inizio }).session(session).lean<RataM[]>().exec();
    if (rate.some((r) => r.stato === 'fatturata')) {
      throw new ConflictException(`Le rate del consuntivo di ${nomeDelMese(mese)} sono già fatturate: stornale prima di riaprire il mese`);
    }
    for (const r of rate) {
      await this.rate.deleteOne({ _id: r._id }, { session }).exec();
      await this.audit.registra(
        { collezione: 'rate_fatturazione', documentoId: r._id, operazione: 'eliminazione', prima: { stato: r.stato, importoCentesimi: r.importoCentesimi }, dopo: { motivo: `Riaperto il mese di ${nomeDelMese(mese)}` } },
        session,
      );
    }
    await this.connection.collection('maturato_mensile').deleteMany({ mese }, { session });
  }

  /** Il SAL interno salvato di un mese chiuso (righe per accordo), vuoto se il mese non è stato chiuso con G4. */
  async salvato(mese: string, progettoIds: readonly Id[]) {
    return this.connection
      .collection<{ progettoId: Id; accordoId: Id; nome?: string; modalita: Modalita } & Omit<RisultatoAccordo, 'accordoId' | 'nome' | 'modalita'> & { calcolatoIl: Date }>('maturato_mensile')
      .find({ mese, progettoId: { $in: [...progettoIds] } })
      .toArray();
  }
}
