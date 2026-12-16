import { Injectable } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import mongoose, { type Connection, type Model } from 'mongoose';
import { giorniLavorativi, minutiPianificati } from '../../consuntivazione/report/pianificato-regole.js';
import { file, type Formato } from '../../consuntivazione/report/esporta.js';
import { ruoloAllaData, type VoceStoricoRuolo } from '../../consuntivazione/tariffe/risoluzione.js';
import { ParametriService } from '../../infrastruttura/parametri.service.js';
import { risolviVendita, type VoceListinoPeriodo } from '../../offerte/listino/risoluzione-listino.js';
import type { Soggetto } from '../../permessi/regole.js';
import { AccessoFatturazioneService, type ProgettoFatturazione } from '../accesso.service.js';
import { dettaglioConsuntivo, fineDelMese, meseDiData, nomeDelMese, type OraValorizzata, primoDelMese, tariffaDelRuolo, totaleDettaglio } from '../maturato/maturato.js';
import { MaturatoService } from '../maturato/maturato.service.js';
import type { Accordo, CondizioneRata, StatoRata } from '../piani/piano.js';
import { PianoFatturazione, RataFatturazione } from '../piani/piano.schema.js';
import {
  type Cella,
  cellaVuota,
  chiudiRiga,
  esportazionePrevisione,
  leggiPeriodo,
  leggiRaggruppa,
  media,
  meseDellaRata,
  mesiPrevisione,
  type RaggruppaPrevisione,
  type RigaPrevisione,
  spostaMese,
  totaliColonne,
} from './previsione.js';

type Id = mongoose.Types.ObjectId;
type PianoP = { _id: Id; progettoId: Id; accordi: Accordo[] };
type RataP = {
  progettoId: Id;
  accordoId: Id;
  stato: StatoRata;
  condizione: CondizioneRata;
  importoCentesimi: number;
  dataPrevista?: Date | null;
  milestoneId?: Id | null;
  fattura?: { data: Date; importoCentesimi: number } | null;
};
type RisorsaP = {
  _id: Id;
  planned?: { mese: string; progettoId?: Id | null; percentualeAllocazione?: number }[];
  storicoRuoli?: VoceStoricoRuolo[];
  oreContrattualiGiorno?: number;
  dataIngresso?: Date | null;
  dataUscita?: Date | null;
};

/** Mesi su cui si fa la media dei consuntivi senza allocazioni (decisione 8). */
const MESI_MEDIA = 3;

/**
 * Previsione di fatturazione (fase 6, blocco G6; RF-10, decisione 8, scelta T4): in un periodo (di base 12 mesi
 * prima di quello in corso e 12 da quello in corso) fatturato registrato dei mesi passati e previsto dagli altri, per progetto, cliente o centro di costo. Solo i progetti di cui chi
 * legge vede gli euro (il TL nessuno).
 */
@Injectable()
export class PrevisioneService {
  constructor(
    @InjectModel(PianoFatturazione.name) private readonly piani: Model<PianoFatturazione>,
    @InjectModel(RataFatturazione.name) private readonly rate: Model<RataFatturazione>,
    @InjectConnection() private readonly connection: Connection,
    private readonly accesso: AccessoFatturazioneService,
    private readonly maturato: MaturatoService,
    private readonly parametri: ParametriService,
  ) {}

  async previsione(s: Soggetto, q: Record<string, unknown>) {
    const raggruppa = leggiRaggruppa(q.raggruppa);
    const corrente = meseDiData(new Date());
    const periodo = leggiPeriodo(q, corrente);
    const mesi = mesiPrevisione(corrente, periodo.da, periodo.mesi);
    const visibili = (await this.accesso.progettiVisibili(s)).filter((v) => v.permessi.vedeEuro).map((v) => v.progetto);
    const perProgetto = await this.perProgetto(visibili, mesi, corrente);
    const righe = await this.raggruppa(visibili, perProgetto, raggruppa, mesi.passati.length);
    const n = mesi.passati.length + mesi.futuri.length;
    const colonne = totaliColonne(righe, n);
    return {
      corrente,
      da: periodo.da,
      quanti: periodo.mesi,
      raggruppa,
      mesi: [...mesi.passati.map((m) => ({ mese: m, tipo: 'fatturato' as const })), ...mesi.futuri.map((m) => ({ mese: m, tipo: 'previsto' as const }))],
      righe,
      totali: {
        mesi: colonne,
        fatturatoCentesimi: righe.reduce((t, r) => t + r.fatturatoCentesimi, 0),
        previstoCentesimi: righe.reduce((t, r) => t + r.previstoCentesimi, 0),
        stimatoCentesimi: colonne.reduce((t, c) => t + c.stimatoCentesimi, 0),
        senzaDataCentesimi: righe.reduce((t, r) => t + r.senzaDataCentesimi, 0),
      },
    };
  }

  async esporta(s: Soggetto, q: Record<string, unknown>, formato: Formato) {
    const p = await this.previsione(s, q);
    const mesi = { passati: p.mesi.filter((m) => m.tipo === 'fatturato').map((m) => m.mese), futuri: p.mesi.filter((m) => m.tipo === 'previsto').map((m) => m.mese) };
    const note = [
      ...(mesi.passati.length ? [`Fatturato registrato da ${nomeDelMese(mesi.passati[0])} a ${nomeDelMese(mesi.passati.at(-1)!)}`] : []),
      ...(mesi.futuri.length ? [`Previsto da ${nomeDelMese(mesi.futuri[0])} a ${nomeDelMese(mesi.futuri.at(-1)!)}`] : []),
      `Di cui consuntivi stimati (allocazioni del Pianificatore o media degli ultimi ${MESI_MEDIA} mesi): ${(p.totali.stimatoCentesimi / 100).toLocaleString('it-IT', { minimumFractionDigits: 2 })} €`,
    ];
    return file(esportazionePrevisione(mesi, p.righe, p.raggruppa, note), formato);
  }

  /** Celle dei 24 mesi per progetto, più le rate senza data. */
  private async perProgetto(progetti: readonly ProgettoFatturazione[], mesi: { passati: string[]; futuri: string[] }, corrente: string) {
    const tutti = [...mesi.passati, ...mesi.futuri];
    const indice = new Map(tutti.map((m, i) => [m, i]));
    const esito = new Map<string, { mesi: Cella[]; senzaDataCentesimi: number }>();
    const cella = (progettoId: Id) => {
      const k = String(progettoId);
      if (!esito.has(k)) esito.set(k, { mesi: tutti.map(() => cellaVuota()), senzaDataCentesimi: 0 });
      return esito.get(k)!;
    };
    if (!progetti.length) return esito;
    const piani = await this.piani.find({ progettoId: { $in: progetti.map((p) => p._id) }, stato: 'confermato' }).lean<PianoP[]>().exec();
    if (!piani.length) return esito;
    const rate = await this.rate.find({ pianoId: { $in: piani.map((p) => p._id) } }).lean<RataP[]>().exec();
    const idsMilestone = rate.filter((r) => r.condizione === 'milestone' && !r.dataPrevista && r.milestoneId).map((r) => r.milestoneId as Id);
    const milestone = idsMilestone.length
      ? await this.connection.collection<{ _id: Id; dataPrevista: Date }>('milestone_progetto').find({ _id: { $in: idsMilestone } }, { projection: { dataPrevista: 1 } }).toArray()
      : [];
    const dataMilestone = new Map(milestone.map((m) => [String(m._id), m.dataPrevista]));

    // Fatturato registrato e rate ancora da fatturare.
    for (const r of rate) {
      if (r.stato === 'fatturata' && r.fattura) {
        const m = meseDiData(r.fattura.data);
        const i = indice.get(m);
        if (i !== undefined && (i < mesi.passati.length || m === corrente)) {
          const c = cella(r.progettoId).mesi[i];
          c.importoCentesimi += r.fattura.importoCentesimi;
          if (m === corrente) c.registratoCentesimi += r.fattura.importoCentesimi;
        }
      } else if (r.stato === 'prevista' || r.stato === 'daFatturare') {
        const m = meseDellaRata(r.dataPrevista, r.milestoneId ? dataMilestone.get(String(r.milestoneId)) : null, corrente);
        if (m === null) cella(r.progettoId).senzaDataCentesimi += r.importoCentesimi;
        else {
          const i = indice.get(m);
          if (i !== undefined) cella(r.progettoId).mesi[i].importoCentesimi += r.importoCentesimi;
        }
      }
    }

    // Consuntivi stimati dei mesi non ancora chiusi (quelli chiusi hanno già la loro rata).
    const conConsuntivo = piani.filter((p) => p.accordi.some((a) => a.modalita === 'consuntivo'));
    if (!conConsuntivo.length) return esito;
    const progettiConsuntivo = progetti.filter((p) => conConsuntivo.some((x) => String(x.progettoId) === String(p._id)));
    const ultimiMesi = Array.from({ length: MESI_MEDIA }, (_, i) => spostaMese(corrente, i - MESI_MEDIA));
    const chiusi = new Set(
      (await this.connection.collection<{ mese: string }>('periodi').find({ stato: 'chiuso' }, { projection: { mese: 1 } }).toArray()).map((p) => `${p.mese.slice(0, 4)}-${p.mese.slice(4, 6)}`),
    );
    const [storico, risorse, listino, oreGiorno] = await Promise.all([
      this.maturato.consuntivoPerMesi(progettiConsuntivo, ultimiMesi),
      this.connection
        .collection<RisorsaP>('risorse')
        .find(
          { planned: { $elemMatch: { progettoId: { $in: conConsuntivo.map((p) => p.progettoId) }, mese: { $gte: corrente.replace('-', '') }, percentualeAllocazione: { $gt: 0 } } } },
          { projection: { planned: 1, storicoRuoli: 1, oreContrattualiGiorno: 1, dataIngresso: 1, dataUscita: 1 } },
        )
        .toArray(),
      this.connection.collection<VoceListinoPeriodo>('listino_vendita').find({}).toArray(),
      this.parametri.leggi<number>('oreGiorno', 8),
    ]);
    for (const piano of conConsuntivo) {
      const progetto = progettiConsuntivo.find((p) => String(p._id) === String(piano.progettoId))!;
      const accordi = piano.accordi.filter((a) => a.modalita === 'consuntivo');
      for (const [j, m] of mesi.futuri.entries()) {
        if (chiusi.has(m)) continue;
        const primo = primoDelMese(m);
        const fine = fineDelMese(m);
        const attivi = accordi.filter((a) => (!a.dal || a.dal <= fine) && (!a.al || a.al >= primo));
        // Le allocazioni sono per progetto: vanno al primo accordo a consuntivo valido nel mese.
        let allocazioniUsate = false;
        for (const a of attivi) {
          let stima = 0;
          const ore = allocazioniUsate ? [] : this.oreAllocate(risorse, progetto, a, m, oreGiorno, listino);
          if (ore.length) {
            allocazioniUsate = true;
            stima = totaleDettaglio(dettaglioConsuntivo(ore, oreGiorno));
          } else {
            stima = media(ultimiMesi.map((x) => storico.get(`${String(progetto._id)}|${String(a._id)}|${x}`) ?? 0));
          }
          const c = cella(progetto._id).mesi[mesi.passati.length + j];
          c.importoCentesimi += stima;
          c.stimatoCentesimi += stima;
        }
      }
    }
    return esito;
  }

  /** Ore pianificate sul progetto nel mese (Pianificatore), con il ruolo e la tariffa al primo del mese. */
  private oreAllocate(risorse: readonly RisorsaP[], progetto: ProgettoFatturazione, a: Accordo, mese: string, oreGiorno: number, listino: readonly VoceListinoPeriodo[]): OraValorizzata[] {
    const m = mese.replace('-', '');
    const primo = primoDelMese(mese);
    const ore: OraValorizzata[] = [];
    for (const r of risorse) {
      for (const al of r.planned ?? []) {
        if (al.mese !== m || String(al.progettoId) !== String(progetto._id) || !(al.percentualeAllocazione ?? 0)) continue;
        const minuti = minutiPianificati(al.percentualeAllocazione!, giorniLavorativi(m, r.dataIngresso, r.dataUscita), r.oreContrattualiGiorno ?? oreGiorno);
        if (!minuti) continue;
        const ruoloId = ruoloAllaData(r.storicoRuoli, primo);
        const vendita = ruoloId ? risolviVendita(ruoloId, progetto.clienteId ?? null, primo, listino).centesimiGiorno : null;
        ore.push({ ruoloId, attivitaId: null, minuti, tariffaCentesimiGiorno: tariffaDelRuolo(a, ruoloId, vendita) });
      }
    }
    return ore;
  }

  private async raggruppa(
    progetti: readonly ProgettoFatturazione[],
    perProgetto: Map<string, { mesi: Cella[]; senzaDataCentesimi: number }>,
    raggruppa: RaggruppaPrevisione,
    passati: number,
  ): Promise<RigaPrevisione[]> {
    const conDati = progetti.filter((p) => perProgetto.has(String(p._id)));
    let righe: RigaPrevisione[];
    if (raggruppa === 'progetto') {
      righe = conDati.map((p) => chiudiRiga({ chiave: String(p._id), codice: p.codice, nome: p.titolo, ...perProgetto.get(String(p._id))! }, passati));
    } else {
      const campo = raggruppa === 'cliente' ? 'clienteId' : 'centroCostoId';
      const collezione = raggruppa === 'cliente' ? 'clienti' : 'centri_costo';
      const ids = [...new Set(conDati.map((p) => p[campo]).filter((x): x is Id => !!x).map(String))].map((x) => new mongoose.Types.ObjectId(x));
      const anagrafica = await this.connection
        .collection<{ _id: Id; codice: string; ragioneSociale?: string; descrizione?: string }>(collezione)
        .find({ _id: { $in: ids } }, { projection: { codice: 1, ragioneSociale: 1, descrizione: 1 } })
        .toArray();
      const nomi = new Map(anagrafica.map((a) => [String(a._id), { codice: a.codice, nome: a.ragioneSociale ?? a.descrizione ?? a.codice }]));
      const gruppi = new Map<string, { mesi: Cella[]; senzaDataCentesimi: number }>();
      for (const p of conDati) {
        const k = String(p[campo] ?? '-');
        const dati = perProgetto.get(String(p._id))!;
        const g = gruppi.get(k);
        if (!g) gruppi.set(k, { mesi: dati.mesi.map((c) => ({ ...c })), senzaDataCentesimi: dati.senzaDataCentesimi });
        else {
          dati.mesi.forEach((c, i) => {
            g.mesi[i].importoCentesimi += c.importoCentesimi;
            g.mesi[i].stimatoCentesimi += c.stimatoCentesimi;
            g.mesi[i].registratoCentesimi += c.registratoCentesimi;
          });
          g.senzaDataCentesimi += dati.senzaDataCentesimi;
        }
      }
      righe = [...gruppi.entries()].map(([k, g]) => {
        const n = nomi.get(k);
        return chiudiRiga({ chiave: k, codice: n?.codice ?? null, nome: n?.nome ?? (raggruppa === 'cliente' ? 'Senza cliente' : 'Senza centro di costo'), ...g }, passati);
      });
    }
    return righe.sort((a, b) => (a.codice ?? '~').localeCompare(b.codice ?? '~') || a.nome.localeCompare(b.nome));
  }
}
