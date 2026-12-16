import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import mongoose, { type Connection, type Model } from 'mongoose';
import { type Colonna, type Esportazione, file, type Formato, type Valore } from '../../consuntivazione/report/esporta.js';
import type { Soggetto } from '../../permessi/regole.js';
import { AccessoFatturazioneService, type ProgettoFatturazione } from '../accesso.service.js';
import type { Accordo } from '../piani/piano.js';
import { PianoFatturazione, RataFatturazione } from '../piani/piano.schema.js';
import { NOMI_MODALITA } from '../rate/ciclo-rate.js';
import { dataDelCalcolo, fineDelMese, leggiMese, meseDiData, nomeDelMese, primoDelMese } from './maturato.js';
import { MaturatoService, type RisultatoAccordo } from './maturato.service.js';

type Id = mongoose.Types.ObjectId;

export const RAGGRUPPAMENTI = ['progetto', 'cliente', 'centroCosto'] as const;
export type Raggruppa = (typeof RAGGRUPPAMENTI)[number];

/** Accordo come lo vede chi legge: senza euro (né avvisi con euro) a chi non li vede. */
type AccordoVista = Omit<RisultatoAccordo, 'maturatoCentesimi' | 'fatturatoCentesimi' | 'daEmettereCentesimi' | 'anticipatoCentesimi'> & {
  maturatoCentesimi: number | null;
  fatturatoCentesimi: number | null;
  daEmettereCentesimi: number | null;
  anticipatoCentesimi: number | null;
};

interface Importi {
  giornate: number | null;
  maturatoCentesimi: number | null;
  fatturatoCentesimi: number | null;
  daEmettereCentesimi: number | null;
  anticipatoCentesimi: number | null;
}

export interface RigaMaturato extends Importi {
  chiave: string;
  codice: string | null;
  nome: string;
  progettoId: Id | null;
  /** Solo raggruppando per progetto. */
  accordi: AccordoVista[] | null;
  progetti: number;
  avvisi: string[];
}

const somma = (xs: (number | null)[]) => (xs.some((x) => x !== null) ? xs.reduce<number>((t, x) => t + (x ?? 0), 0) : null);
const sommaGiornate = (xs: (number | null)[]) => {
  const s = somma(xs);
  return s === null ? null : Math.round(s * 10_000) / 10_000;
};

function vistaAccordo(a: RisultatoAccordo, euro: boolean): AccordoVista {
  if (euro) return a;
  return {
    ...a,
    maturatoCentesimi: null,
    fatturatoCentesimi: null,
    daEmettereCentesimi: null,
    anticipatoCentesimi: null,
    dettaglio: a.dettaglio?.map((d) => ({ ...d, centesimiGiorno: null, importoCentesimi: null })) ?? null,
    avvisi: a.avvisi.filter((x) => !x.includes('€')),
  };
}

function importi(accordi: readonly AccordoVista[]): Importi {
  return {
    giornate: sommaGiornate(accordi.map((a) => a.giornate)),
    maturatoCentesimi: somma(accordi.map((a) => a.maturatoCentesimi)),
    fatturatoCentesimi: somma(accordi.map((a) => a.fatturatoCentesimi)),
    daEmettereCentesimi: somma(accordi.map((a) => a.daEmettereCentesimi)),
    anticipatoCentesimi: somma(accordi.map((a) => a.anticipatoCentesimi)),
  };
}

/**
 * Pagine del ricavo maturato (fase 6, G4): elenco per progetto, cliente o centro di costo, riepilogo del progetto
 * (pagina del piano e scheda costi) e rendiconto mensile degli accordi a consuntivo. Mesi chiusi dal SAL interno
 * salvato; mesi aperti calcolati al momento (alla fine del mese, o a oggi per il mese in corso).
 */
@Injectable()
export class MaturatoReportService {
  constructor(
    @InjectModel(PianoFatturazione.name) private readonly piani: Model<PianoFatturazione>,
    @InjectModel(RataFatturazione.name) private readonly rate: Model<RataFatturazione>,
    @InjectConnection() private readonly connection: Connection,
    private readonly accesso: AccessoFatturazioneService,
    private readonly maturato: MaturatoService,
  ) {}

  private async meseChiuso(mese: string) {
    return !!(await this.connection.collection('periodi').findOne({ mese: mese.replace('-', ''), stato: 'chiuso' }));
  }

  /** Il maturato dei progetti in un mese: salvato se il mese è chiuso (e c'è), altrimenti calcolato. */
  private async risultati(progetti: readonly ProgettoFatturazione[], mese: string) {
    const chiuso = await this.meseChiuso(mese);
    if (chiuso) {
      const salvate = await this.maturato.salvato(
        mese,
        progetti.map((p) => p._id),
      );
      if (salvate.length) {
        const per = new Map<string, RisultatoAccordo[]>();
        for (const r of salvate) {
          const k = String(r.progettoId);
          per.set(k, [
            ...(per.get(k) ?? []),
            {
              accordoId: r.accordoId,
              nome: r.nome ?? '—',
              modalita: r.modalita,
              avanzamento: r.avanzamento ?? null,
              giornate: r.giornate ?? null,
              maturatoCentesimi: r.maturatoCentesimi,
              fatturatoCentesimi: r.fatturatoCentesimi,
              daEmettereCentesimi: r.daEmettereCentesimi,
              anticipatoCentesimi: r.anticipatoCentesimi,
              pacchetto: r.pacchetto ?? null,
              dettaglio: r.dettaglio ?? null,
              avvisi: r.avvisi ?? [],
            },
          ]);
        }
        return { al: fineDelMese(mese), chiuso, salvato: true, calcolatoIl: salvate[0].calcolatoIl, per };
      }
      return { al: fineDelMese(mese), chiuso, salvato: false, calcolatoIl: new Date(), per: await this.maturato.calcola(progetti, fineDelMese(mese)) };
    }
    const al = dataDelCalcolo(mese, new Date());
    return { al, chiuso, salvato: false, calcolatoIl: new Date(), per: await this.maturato.calcola(progetti, al) };
  }

  // ---- Elenco ----

  async elenco(s: Soggetto, q: Record<string, unknown>) {
    const mese = q.mese ? leggiMese(q.mese) : meseDiData(new Date());
    const raggruppa = (typeof q.raggruppa === 'string' && q.raggruppa ? q.raggruppa : 'progetto') as Raggruppa;
    if (!RAGGRUPPAMENTI.includes(raggruppa)) throw new BadRequestException(`raggruppa: uno tra ${RAGGRUPPAMENTI.join(', ')}`);
    const visibili = await this.accesso.progettiVisibili(s);
    const r = await this.risultati(
      visibili.map((v) => v.progetto),
      mese,
    );
    const perProgetto = visibili
      .filter((v) => r.per.has(String(v.progetto._id)))
      .map((v) => {
        const accordi = r.per.get(String(v.progetto._id))!.map((a) => vistaAccordo(a, v.permessi.vedeEuro));
        return { progetto: v.progetto, permessi: v.permessi, accordi, ...importi(accordi), avvisi: accordi.flatMap((a) => a.avvisi.map((x) => `${a.nome}: ${x}`)) };
      });
    const euroVisibili = perProgetto.some((p) => p.permessi.vedeEuro);
    let righe: RigaMaturato[];
    if (raggruppa === 'progetto') {
      righe = perProgetto.map((p) => ({
        chiave: String(p.progetto._id),
        codice: p.progetto.codice,
        nome: p.progetto.titolo,
        progettoId: p.progetto._id,
        accordi: p.accordi,
        progetti: 1,
        giornate: p.giornate,
        maturatoCentesimi: p.maturatoCentesimi,
        fatturatoCentesimi: p.fatturatoCentesimi,
        daEmettereCentesimi: p.daEmettereCentesimi,
        anticipatoCentesimi: p.anticipatoCentesimi,
        avvisi: p.avvisi,
      }));
    } else {
      const campo = raggruppa === 'cliente' ? 'clienteId' : 'centroCostoId';
      const collezione = raggruppa === 'cliente' ? 'clienti' : 'centri_costo';
      const ids = [...new Set(perProgetto.map((p) => p.progetto[campo]).filter((x): x is Id => !!x).map(String))].map((x) => new mongoose.Types.ObjectId(x));
      const anagrafica = await this.connection
        .collection<{ _id: Id; codice: string; ragioneSociale?: string; descrizione?: string }>(collezione)
        .find({ _id: { $in: ids } }, { projection: { codice: 1, ragioneSociale: 1, descrizione: 1 } })
        .toArray();
      const nomi = new Map(anagrafica.map((a) => [String(a._id), { codice: a.codice, nome: a.ragioneSociale ?? a.descrizione ?? a.codice }]));
      const gruppi = new Map<string, typeof perProgetto>();
      for (const p of perProgetto) {
        const k = String(p.progetto[campo] ?? '-');
        gruppi.set(k, [...(gruppi.get(k) ?? []), p]);
      }
      righe = [...gruppi.entries()].map(([k, ps]) => {
        const n = nomi.get(k);
        return {
          chiave: k,
          codice: n?.codice ?? null,
          nome: n?.nome ?? (raggruppa === 'cliente' ? 'Senza cliente' : 'Senza centro di costo'),
          progettoId: null,
          accordi: null,
          progetti: ps.length,
          giornate: sommaGiornate(ps.map((p) => p.giornate)),
          maturatoCentesimi: somma(ps.map((p) => p.maturatoCentesimi)),
          fatturatoCentesimi: somma(ps.map((p) => p.fatturatoCentesimi)),
          daEmettereCentesimi: somma(ps.map((p) => p.daEmettereCentesimi)),
          anticipatoCentesimi: somma(ps.map((p) => p.anticipatoCentesimi)),
          avvisi: ps.flatMap((p) => p.avvisi.map((x) => `${p.progetto.codice} · ${x}`)),
        };
      });
    }
    righe.sort((a, b) => (a.codice ?? '~').localeCompare(b.codice ?? '~') || a.nome.localeCompare(b.nome));
    const totali = {
      giornate: sommaGiornate(righe.map((x) => x.giornate)),
      maturatoCentesimi: somma(righe.map((x) => x.maturatoCentesimi)),
      fatturatoCentesimi: somma(righe.map((x) => x.fatturatoCentesimi)),
      daEmettereCentesimi: somma(righe.map((x) => x.daEmettereCentesimi)),
      anticipatoCentesimi: somma(righe.map((x) => x.anticipatoCentesimi)),
    };
    return { mese, nome: nomeDelMese(mese), al: r.al, chiuso: r.chiuso, salvato: r.salvato, calcolatoIl: r.calcolatoIl, raggruppa, vedeEuro: euroVisibili, righe, totali };
  }

  async esporta(s: Soggetto, q: Record<string, unknown>, formato: Formato) {
    const e = await this.elenco(s, q);
    const euro = (c: number | null) => (c === null ? null : c / 100);
    const titoloGruppo = { progetto: 'Progetto', cliente: 'Cliente', centroCosto: 'Centro di costo' }[e.raggruppa];
    const colonne: Colonna[] = [
      { titolo: titoloGruppo, tipo: 'testo', larghezza: 28 },
      { titolo: 'Accordo', tipo: 'testo', larghezza: 22 },
      { titolo: 'Modalità', tipo: 'testo', larghezza: 13 },
      { titolo: 'Avanzamento', tipo: 'percento', larghezza: 12 },
      { titolo: 'Giornate', tipo: 'giorni', larghezza: 10 },
      { titolo: 'Maturato', tipo: 'euro', larghezza: 14 },
      { titolo: 'Fatturato', tipo: 'euro', larghezza: 14 },
      { titolo: 'Da emettere', tipo: 'euro', larghezza: 14 },
      { titolo: 'Anticipato', tipo: 'euro', larghezza: 14 },
      { titolo: 'Avvisi', tipo: 'testo', larghezza: 50 },
    ];
    const righe: Valore[][] = [];
    const livelli: number[] = [];
    for (const r of e.righe) {
      const nome = r.codice ? `${r.codice} — ${r.nome}` : r.nome;
      righe.push([nome, null, null, null, r.giornate, euro(r.maturatoCentesimi), euro(r.fatturatoCentesimi), euro(r.daEmettereCentesimi), euro(r.anticipatoCentesimi), r.avvisi.join('; ') || null]);
      livelli.push(0);
      for (const a of r.accordi ?? []) {
        righe.push([null, a.nome, NOMI_MODALITA[a.modalita], a.avanzamento, a.giornate, euro(a.maturatoCentesimi), euro(a.fatturatoCentesimi), euro(a.daEmettereCentesimi), euro(a.anticipatoCentesimi), a.avvisi.join('; ') || null]);
        livelli.push(1);
      }
    }
    const t = e.totali;
    const esportazione: Esportazione = {
      titolo: `ToolPM — Ricavo maturato di ${e.nome}`,
      base: `ricavo-maturato-${e.mese}`,
      note: [
        `Al ${e.al.toLocaleDateString('it-IT', { timeZone: 'UTC' })}${e.chiuso ? (e.salvato ? ' — mese chiuso, SAL interno salvato' : ' — mese chiuso, ricalcolato') : ' — mese aperto, calcolato al momento'}`,
        `Per ${titoloGruppo.toLowerCase()}`,
      ],
      fogli: [{ nome: 'Ricavo maturato', colonne, righe, livelli, totale: ['Totale', null, null, null, t.giornate, euro(t.maturatoCentesimi), euro(t.fatturatoCentesimi), euro(t.daEmettereCentesimi), euro(t.anticipatoCentesimi), null] }],
    };
    return file(esportazione, formato);
  }

  // ---- Riepilogo del progetto ----

  /** Numeri della fatturazione del progetto (pagina del piano, scheda costi): valore, maturato, fatturato, pacchetti. */
  async progetto(s: Soggetto, id: string, q: Record<string, unknown>) {
    const { progetto, permessi } = await this.accesso.progetto(s, id);
    const mese = q.mese ? leggiMese(q.mese) : meseDiData(new Date());
    const piano = await this.piani.findOne({ progettoId: progetto._id }).lean<{ _id: Id; stato: string; accordi: Accordo[] }>().exec();
    if (!piano) return { mese, piano: null };
    const r = await this.risultati([progetto], mese);
    const accordi = (r.per.get(String(progetto._id)) ?? []).map((a) => vistaAccordo(a, permessi.vedeEuro));
    const rate = await this.rate.find({ pianoId: piano._id }, { stato: 1, importoCentesimi: 1, accordoId: 1 }).lean().exec();
    const tot = (st: string) => rate.filter((x) => x.stato === st).reduce((t, x) => t + x.importoCentesimi, 0);
    // Valore del piano: accordi a corpo, consuntivo (stimato) e pacchetto, più le rate dei canoni non tolte.
    const canoni = new Set(piano.accordi.filter((a) => a.modalita === 'canone').map((a) => String(a._id)));
    const valore =
      piano.accordi.reduce((t, a) => t + (a.modalita === 'canone' ? 0 : (a.valoreCentesimi ?? 0)), 0) +
      rate.filter((x) => x.stato !== 'annullata' && canoni.has(String(x.accordoId))).reduce((t, x) => t + x.importoCentesimi, 0);
    return {
      mese,
      nome: nomeDelMese(mese),
      al: r.al,
      chiuso: r.chiuso,
      salvato: r.salvato,
      piano: { stato: piano.stato },
      vedeEuro: permessi.vedeEuro,
      accordi,
      totali: { ...importi(accordi) },
      rate: permessi.vedeEuro
        ? { valoreCentesimi: valore, previsteCentesimi: tot('prevista'), daFatturareCentesimi: tot('daFatturare'), fatturateCentesimi: tot('fatturata') }
        : null,
      consuntivo: piano.accordi.some((a) => a.modalita === 'consuntivo'),
    };
  }

  // ---- Rendiconto mensile (decisione 12) ----

  /** Rendiconto del mese degli accordi a consuntivo: giornate per ruolo (con tariffa e importo) e per attività. */
  async rendiconto(s: Soggetto, id: string, q: Record<string, unknown>, formato: Formato) {
    const { progetto, permessi } = await this.accesso.progetto(s, id);
    if (!permessi.vedeEuro) throw new NotFoundException('Progetto non trovato');
    const mese = leggiMese(q.mese);
    const piano = await this.piani.findOne({ progettoId: progetto._id, stato: 'confermato' }).lean<{ accordi: Accordo[] }>().exec();
    const accordi = piano?.accordi.filter((a) => a.modalita === 'consuntivo') ?? [];
    if (!accordi.length) throw new NotFoundException('Il progetto non ha accordi a consuntivo in un piano confermato');
    const righe = await this.maturato.righeRendiconto(progetto, accordi, primoDelMese(mese), fineDelMese(mese));
    const euro = (c: number | null) => (c === null ? null : c / 100);
    const perRuolo: Valore[][] = righe.ruoli.map((r) => [r.accordo, r.ruolo, r.giornate, euro(r.centesimiGiorno), euro(r.importoCentesimi)]);
    const perAttivita: Valore[][] = righe.attivita.map((r) => [r.accordo, r.attivita, r.ruolo, r.giornate]);
    const totale = righe.ruoli.reduce((t, r) => t + (r.importoCentesimi ?? 0), 0);
    const giornate = Math.round(righe.ruoli.reduce((t, r) => t + r.giornate, 0) * 10_000) / 10_000;
    const esportazione: Esportazione = {
      titolo: `ToolPM — Rendiconto di ${nomeDelMese(mese)}: ${progetto.codice} ${progetto.titolo}`,
      base: `rendiconto-${progetto.codice}-${mese}`,
      note: [`Giornate approvate di ${nomeDelMese(mese)} degli accordi a consuntivo, ore del giorno ${righe.oreGiorno}`],
      fogli: [
        {
          nome: 'Per ruolo',
          colonne: [
            { titolo: 'Accordo', tipo: 'testo', larghezza: 22 },
            { titolo: 'Ruolo', tipo: 'testo', larghezza: 26 },
            { titolo: 'Giornate', tipo: 'giorni', larghezza: 10 },
            { titolo: 'Tariffa giornaliera', tipo: 'euro', larghezza: 16 },
            { titolo: 'Importo', tipo: 'euro', larghezza: 14 },
          ],
          righe: perRuolo,
          totale: ['Totale', null, giornate, null, euro(totale)],
        },
        {
          nome: 'Per attività',
          colonne: [
            { titolo: 'Accordo', tipo: 'testo', larghezza: 22 },
            { titolo: 'Attività', tipo: 'testo', larghezza: 34 },
            { titolo: 'Ruolo', tipo: 'testo', larghezza: 26 },
            { titolo: 'Giornate', tipo: 'giorni', larghezza: 10 },
          ],
          righe: perAttivita,
          totale: ['Totale', null, null, giornate],
        },
      ],
    };
    return file(esportazione, formato);
  }
}

