import { BadRequestException } from '@nestjs/common';
import type { Colonna, Esportazione, Valore } from '../../consuntivazione/report/esporta.js';

/**
 * Regole pure della previsione (fase 6, blocco G6; RF-10, decisione 8).
 * 24 mesi: i 12 passati con il fatturato registrato (data della fattura), il mese in corso e gli 11 successivi con il
 * previsto (nel mese in corso anche le fatture già emesse nel mese): rate previste e da fatturare alla loro data (in ritardo → mese in corso; legate a una milestone senza data
 * → data prevista della milestone; senza data → a parte), consuntivi dei mesi non chiusi stimati dalle allocazioni del
 * Pianificatore o, senza allocazioni, dalla media degli ultimi 3 mesi.
 */

export const MESI_PREVISIONE = 12;
export const RAGGRUPPAMENTI_PREVISIONE = ['progetto', 'cliente', 'centroCosto'] as const;
export type RaggruppaPrevisione = (typeof RAGGRUPPAMENTI_PREVISIONE)[number];

/** AAAA-MM spostato di n mesi. */
export function spostaMese(mese: string, n: number): string {
  const d = new Date(Date.UTC(Number(mese.slice(0, 4)), Number(mese.slice(5, 7)) - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

/** I 12 mesi passati e i 12 dal mese in corso. */
export function mesiPrevisione(corrente: string) {
  return {
    passati: Array.from({ length: MESI_PREVISIONE }, (_, i) => spostaMese(corrente, i - MESI_PREVISIONE)),
    futuri: Array.from({ length: MESI_PREVISIONE }, (_, i) => spostaMese(corrente, i)),
  };
}

export function leggiRaggruppa(x: unknown): RaggruppaPrevisione {
  const r = typeof x === 'string' && x ? x : 'progetto';
  if (!(RAGGRUPPAMENTI_PREVISIONE as readonly string[]).includes(r)) throw new BadRequestException(`raggruppa: uno tra ${RAGGRUPPAMENTI_PREVISIONE.join(', ')}`);
  return r as RaggruppaPrevisione;
}

/**
 * Mese in cui si prevede di fatturare una rata non ancora fatturata: la data prevista (o quella della milestone a cui è
 * legata), portata al mese in corso se è passata; null se la rata non ha una data.
 */
export function meseDellaRata(dataPrevista: Date | null | undefined, dataMilestone: Date | null | undefined, corrente: string): string | null {
  const d = dataPrevista ?? dataMilestone ?? null;
  if (!d) return null;
  const m = d.toISOString().slice(0, 7);
  return m < corrente ? corrente : m;
}

/** Media dei mesi indicati (quelli senza ore valgono zero), in centesimi. */
export const media = (importi: readonly number[]) => (importi.length ? Math.round(importi.reduce((t, x) => t + x, 0) / importi.length) : 0);

// ---- Tabella ----

export interface Cella {
  /** Fatturato registrato (mesi passati) o previsto (mesi futuri), in centesimi. */
  importoCentesimi: number;
  /** Parte stimata dei consuntivi (mesi futuri). */
  stimatoCentesimi: number;
  /** Mese in corso: parte già fatturata (fatture con data nel mese), compresa nell'importo. */
  registratoCentesimi: number;
}

export const cellaVuota = (): Cella => ({ importoCentesimi: 0, stimatoCentesimi: 0, registratoCentesimi: 0 });

export interface RigaPrevisione {
  chiave: string;
  codice: string | null;
  nome: string;
  mesi: Cella[];
  senzaDataCentesimi: number;
  fatturatoCentesimi: number;
  previstoCentesimi: number;
}

/** Somme di riga: fatturato dei mesi passati, previsto dei futuri (senza le rate senza data). */
export function chiudiRiga(r: Omit<RigaPrevisione, 'fatturatoCentesimi' | 'previstoCentesimi'>, passati: number): RigaPrevisione {
  return {
    ...r,
    fatturatoCentesimi: r.mesi.slice(0, passati).reduce((t, c) => t + c.importoCentesimi, 0),
    previstoCentesimi: r.mesi.slice(passati).reduce((t, c) => t + c.importoCentesimi, 0),
  };
}

export function totaliColonne(righe: readonly RigaPrevisione[], n: number): Cella[] {
  return Array.from({ length: n }, (_, i) => ({
    importoCentesimi: righe.reduce((t, r) => t + r.mesi[i].importoCentesimi, 0),
    stimatoCentesimi: righe.reduce((t, r) => t + r.mesi[i].stimatoCentesimi, 0),
    registratoCentesimi: righe.reduce((t, r) => t + r.mesi[i].registratoCentesimi, 0),
  }));
}

const nomeMeseBreve = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('it-IT', { month: 'short', year: '2-digit', timeZone: 'UTC' });

/** File della previsione: una riga per gruppo, una colonna per mese (passati = fatturato, futuri = previsto), totali. */
export function esportazionePrevisione(
  mesi: { passati: string[]; futuri: string[] },
  righe: readonly RigaPrevisione[],
  raggruppa: RaggruppaPrevisione,
  note: string[],
): Esportazione {
  const euro = (c: number) => c / 100;
  const tutti = [...mesi.passati, ...mesi.futuri];
  const titolo = { progetto: 'Progetto', cliente: 'Cliente', centroCosto: 'Centro di costo' }[raggruppa];
  const colonne: Colonna[] = [
    { titolo, tipo: 'testo', larghezza: 30 },
    ...tutti.map((m, i) => ({ titolo: `${nomeMeseBreve(m)}${i < mesi.passati.length ? ' fatt.' : ' prev.'}`, tipo: 'euro' as const, larghezza: 12 })),
    { titolo: 'Fatturato 12 mesi', tipo: 'euro', larghezza: 15 },
    { titolo: 'Previsto 12 mesi', tipo: 'euro', larghezza: 15 },
    { titolo: 'Senza data', tipo: 'euro', larghezza: 12 },
  ];
  const tot = totaliColonne(righe, tutti.length);
  const valori = (r: RigaPrevisione): Valore[] => [
    r.codice ? `${r.codice} — ${r.nome}` : r.nome,
    ...r.mesi.map((c) => euro(c.importoCentesimi)),
    euro(r.fatturatoCentesimi),
    euro(r.previstoCentesimi),
    euro(r.senzaDataCentesimi),
  ];
  return {
    titolo: 'ToolPM — Previsione di fatturazione',
    base: `previsione-fatturazione-${mesi.futuri[0]}`,
    note,
    fogli: [
      {
        nome: 'Previsione',
        colonne,
        righe: righe.map(valori),
        totale: [
          'Totale',
          ...tot.map((c) => euro(c.importoCentesimi)),
          euro(righe.reduce((t, r) => t + r.fatturatoCentesimi, 0)),
          euro(righe.reduce((t, r) => t + r.previstoCentesimi, 0)),
          euro(righe.reduce((t, r) => t + r.senzaDataCentesimi, 0)),
        ],
      },
    ],
  };
}
