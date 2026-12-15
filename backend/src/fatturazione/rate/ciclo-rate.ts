import { BadRequestException } from '@nestjs/common';
import mongoose from 'mongoose';
import { corpo, data, numero, objectId, testo } from '../../comuni/validazione.js';
import type { Colonna, Esportazione } from '../../consuntivazione/report/esporta.js';
import type { PermessiFatturazione } from '../accesso.service.js';
import { type CondizioneRata, MODALITA, type Modalita, STATI_RATA, type StatoRata } from '../piani/piano.js';

/**
 * Regole pure del ciclo delle rate (fase 6, blocco G3; analisi "Ciclo di vita" e decisioni 1, 3, 14).
 * prevista → da fatturare (per data, via libera, milestone raggiunta se legata; consuntivo e SAL nei blocchi G4–G5)
 * → fatturata (riferimenti della fattura emessa nel gestionale) → storno di nuovo a da fatturare.
 */

const giorno = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

/** Riferimenti della fattura emessa nel gestionale (decisione 1). */
export interface DatiFattura {
  data: Date;
  numero: string;
  importoCentesimi: number | null;
  nota: string | null;
}

/** Legge i riferimenti della fattura: data (mai futura), numero, importo facoltativo, nota. */
export function leggiFattura(body: unknown, oggi: Date): DatiFattura {
  const c = corpo(body);
  const d = data(c.data, 'data', true)!;
  if (giorno(d) > giorno(oggi)) throw new BadRequestException('data: la fattura non può avere una data futura');
  return {
    data: d,
    numero: testo(c.numero, 'numero', { obbligatorio: true, max: 40 })!,
    importoCentesimi: numero(c.importoCentesimi, 'importoCentesimi', { min: 0, intero: true }) ?? null,
    nota: testo(c.nota, 'nota', { max: 500 }) ?? null,
  };
}

/** Importo fatturato: quello della rata, o uno diverso solo con una nota che lo spieghi. */
export function importoFatturato(importoRata: number, f: Pick<DatiFattura, 'importoCentesimi' | 'nota'>): number {
  if (f.importoCentesimi === null || f.importoCentesimi === importoRata) return importoRata;
  if (!f.nota) throw new BadRequestException('nota: un importo fatturato diverso da quello della rata va spiegato in una nota');
  return f.importoCentesimi;
}

/** Più rate su una stessa fattura: le rate (con la versione letta), data, numero e nota comuni. */
export function leggiFatturaMultipla(body: unknown, oggi: Date): { rate: { id: mongoose.Types.ObjectId; versione: number }[]; fattura: DatiFattura } {
  const c = corpo(body);
  if (!Array.isArray(c.rate) || !c.rate.length) throw new BadRequestException('rate: indica almeno una rata');
  if (c.rate.length > 100) throw new BadRequestException('rate: al massimo 100 rate per volta');
  const rate = c.rate.map((r, i) => {
    const x = corpo(r);
    return { id: objectId(x.id, `rate[${i}].id`, true)!, versione: numero(x.versione, `rate[${i}].versione`, { obbligatorio: true, intero: true, min: 1 })! };
  });
  if (new Set(rate.map((r) => String(r.id))).size !== rate.length) throw new BadRequestException('rate: la stessa rata compare due volte');
  const fattura = leggiFattura({ data: c.data, numero: c.numero, nota: c.nota }, oggi);
  return { rate, fattura };
}

/** Condizioni che maturano da sole per data (le rate a data e quelle dei canoni). */
export const MATURANO_PER_DATA: readonly CondizioneRata[] = ['data', 'canone'];

/** La rata prevista matura per data: condizione a data o canone e data prevista arrivata (oggi compreso). */
export function maturaPerData(r: { stato: StatoRata; condizione: CondizioneRata; dataPrevista?: Date | null }, oggi: Date): boolean {
  return r.stato === 'prevista' && MATURANO_PER_DATA.includes(r.condizione) && !!r.dataPrevista && giorno(r.dataPrevista) <= giorno(oggi);
}

// ---- Elenco "Da fatturare" ----

export const STATI_FILTRO = [...STATI_RATA, 'tutte'] as const;

export interface FiltriRate {
  stato: (typeof STATI_FILTRO)[number];
  /** AAAA-MM: mese della fattura per le fatturate, della data prevista (o del via libera) per le altre. */
  mese: string | null;
  clienteId: mongoose.Types.ObjectId | null;
  centroCostoId: mongoose.Types.ObjectId | null;
  modalita: Modalita | null;
  testo: string | null;
}

/** Valore di un parametro della query come testo (un array o un oggetto valgono come assenti). */
const parametro = (x: unknown) => (typeof x === 'string' || typeof x === 'number' ? String(x) : '');

export function leggiFiltriRate(q: Record<string, unknown>): FiltriRate {
  const stato = parametro(q.stato) || 'daFatturare';
  if (!(STATI_FILTRO as readonly string[]).includes(stato)) throw new BadRequestException(`stato: uno tra ${STATI_FILTRO.join(', ')}`);
  const mese = parametro(q.mese) || null;
  if (mese && !/^\d{4}-(0[1-9]|1[0-2])$/.test(mese)) throw new BadRequestException('mese: nel formato AAAA-MM');
  const modalita = parametro(q.modalita) || null;
  if (modalita && !(MODALITA as readonly string[]).includes(modalita)) throw new BadRequestException(`modalita: una tra ${MODALITA.join(', ')}`);
  const id = (x: unknown, nome: string) => (parametro(x) ? objectId(parametro(x), nome, true)! : null);
  return {
    stato: stato as FiltriRate['stato'],
    mese,
    clienteId: id(q.cliente, 'cliente'),
    centroCostoId: id(q.centroCosto, 'centroCosto'),
    modalita: modalita as Modalita | null,
    testo: parametro(q.testo).trim().slice(0, 100) || null,
  };
}

/** Data di riferimento di una rata per il filtro del mese e l'ordine: fattura, poi data prevista, poi via libera. */
export function dataRiferimento(r: { stato: StatoRata; dataPrevista?: Date | null; pronta?: { il: Date } | null; fattura?: { data: Date } | null }): Date | null {
  if (r.stato === 'fatturata' && r.fattura) return r.fattura.data;
  return r.dataPrevista ?? r.pronta?.il ?? null;
}

export const meseDi = (d: Date | null) => (d ? d.toISOString().slice(0, 7) : null);

export interface RigaRata {
  progetto: string;
  cliente: string | null;
  accordo: string;
  modalita: Modalita;
  numero: number;
  descrizione: string;
  condizione: string;
  dataPrevista: Date | null;
  prontaIl: Date | null;
  stato: StatoRata;
  importoCentesimi: number;
  fatturaNumero: string | null;
  fatturaData: Date | null;
  fatturaImportoCentesimi: number | null;
}

export const NOMI_STATO_RATA: Record<StatoRata, string> = { prevista: 'Prevista', daFatturare: 'Da fatturare', fatturata: 'Fatturata', annullata: 'Tolta' };
export const NOMI_MODALITA: Record<Modalita, string> = { corpo: 'A corpo', consuntivo: 'A consuntivo', pacchetto: 'Pacchetto', canone: 'Canone' };

/** File (Excel o CSV) dell'elenco delle rate, con il totale degli importi. */
export function esportazioneRate(righe: readonly RigaRata[], note: string[]): Esportazione {
  const euro = (c: number | null) => (c === null ? null : c / 100);
  const colonne: Colonna[] = [
    { titolo: 'Progetto', tipo: 'testo', larghezza: 14 },
    { titolo: 'Cliente', tipo: 'testo', larghezza: 24 },
    { titolo: 'Accordo', tipo: 'testo', larghezza: 22 },
    { titolo: 'Modalità', tipo: 'testo', larghezza: 13 },
    { titolo: 'Rata', tipo: 'numero', larghezza: 6 },
    { titolo: 'Descrizione', tipo: 'testo', larghezza: 30 },
    { titolo: 'Quando', tipo: 'testo', larghezza: 22 },
    { titolo: 'Data prevista', tipo: 'data', larghezza: 12 },
    { titolo: 'Pronta il', tipo: 'data', larghezza: 12 },
    { titolo: 'Stato', tipo: 'testo', larghezza: 13 },
    { titolo: 'Importo', tipo: 'euro', larghezza: 14 },
    { titolo: 'Fattura', tipo: 'testo', larghezza: 14 },
    { titolo: 'Data fattura', tipo: 'data', larghezza: 12 },
    { titolo: 'Importo fatturato', tipo: 'euro', larghezza: 14 },
  ];
  const totale = righe.reduce((t, r) => t + r.importoCentesimi, 0);
  const fatturato = righe.reduce((t, r) => t + (r.fatturaImportoCentesimi ?? 0), 0);
  return {
    titolo: 'ToolPM — Rate di fatturazione',
    base: 'rate-fatturazione',
    note,
    fogli: [
      {
        nome: 'Rate',
        colonne,
        righe: righe.map((r) => [
          r.progetto,
          r.cliente,
          r.accordo,
          NOMI_MODALITA[r.modalita],
          r.numero,
          r.descrizione,
          r.condizione,
          r.dataPrevista,
          r.prontaIl,
          NOMI_STATO_RATA[r.stato],
          euro(r.importoCentesimi),
          r.fatturaNumero,
          r.fatturaData,
          euro(r.fatturaImportoCentesimi),
        ]),
        totale: ['Totale', null, null, null, null, null, null, null, null, null, euro(totale), null, null, euro(fatturato)],
      },
    ],
  };
}

/** Le azioni possibili sulla rata per chi legge. */
export function azioni(r: { stato: StatoRata }, p: Pick<PermessiFatturazione, 'gestisce' | 'segnaFatturato' | 'annullaRata'>) {
  return {
    viaLibera: r.stato === 'prevista' && p.gestisce,
    fattura: r.stato === 'daFatturare' && p.segnaFatturato,
    storno: r.stato === 'fatturata' && p.segnaFatturato,
    togli: (r.stato === 'prevista' || r.stato === 'daFatturare') && p.annullaRata,
  };
}
