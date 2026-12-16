import { BadRequestException } from '@nestjs/common';
import mongoose from 'mongoose';
import { booleano, corpo, data, elencoObjectId, numero, objectId, presente, scelta, testo } from '../../comuni/validazione.js';

/**
 * Regole pure del piano di fatturazione (fase 6, blocco G2; analisi "Modalità di fatturazione" e decisioni 5, 7,
 * 11, 14). Nessun accesso al database: lettura e controllo dei dati, importi delle rate, controlli per la conferma,
 * periodi e rate dei canoni, piano proposto dall'offerta vinta.
 */

export const MODALITA = ['corpo', 'consuntivo', 'pacchetto', 'canone'] as const;
export type Modalita = (typeof MODALITA)[number];
export const PERIODICITA = ['mensile', 'trimestrale', 'semestrale', 'annuale'] as const;
export type Periodicita = (typeof PERIODICITA)[number];
export const MESI_PERIODO: Record<Periodicita, number> = { mensile: 1, trimestrale: 3, semestrale: 6, annuale: 12 };
export const STATI_RATA = ['prevista', 'daFatturare', 'fatturata', 'annullata'] as const;
export type StatoRata = (typeof STATI_RATA)[number];
export const CONDIZIONI_RATA = ['data', 'viaLibera', 'consuntivo', 'canone', 'milestone', 'sal'] as const;
export type CondizioneRata = (typeof CONDIZIONI_RATA)[number];
/** Condizioni che si scelgono a mano su una rata a corpo o di un pacchetto (il SAL arriva con G5). */
/** Condizioni delle rate scritte a mano; "sal": al SAL per il cliente approvato che le sceglie (G5). */
export const CONDIZIONI_MANUALI = ['data', 'viaLibera', 'milestone', 'sal'] as const;
/** Modalità con rate scritte a mano. */
export const CON_RATE_MANUALI: readonly Modalita[] = ['corpo', 'pacchetto'];

type Id = mongoose.Types.ObjectId;

export interface Canone {
  importoCentesimi: number;
  periodicita: Periodicita;
  anticipato: boolean;
}

export interface Accordo {
  _id: Id;
  modalita: Modalita;
  nome: string;
  valoreCentesimi: number | null;
  dal: Date | null;
  al: Date | null;
  tariffe: { ruoloId: Id; centesimiGiorno: number }[];
  scontoPercento: number;
  attivitaIds: Id[];
  giornateAcquistate: number | null;
  tettoGiornate: number | null;
  tettoCentesimi: number | null;
  canone: Canone | null;
  note: string | null;
}

/** Rata scritta a mano (a corpo o pacchetto) come arriva dalla pagina; `numero` per quelle già salvate. */
export interface RataManuale {
  numero: number | null;
  descrizione: string | null;
  percentuale: number | null;
  importoCentesimi: number | null;
  dataPrevista: Date | null;
  condizione: (typeof CONDIZIONI_MANUALI)[number];
  milestoneId: Id | null;
}

export interface AccordoInIngresso extends Accordo {
  /** true se l'_id è arrivato dalla pagina (accordo già salvato). */
  esistente: boolean;
  rate: RataManuale[];
}

/** Rata salvata (collection rate_fatturazione), nei campi che servono a queste regole. */
export interface RataDoc {
  _id: Id;
  accordoId: Id;
  numero: number;
  descrizione?: string | null;
  importoCentesimi: number;
  percentuale?: number | null;
  dataPrevista?: Date | null;
  condizione: CondizioneRata;
  milestoneId?: Id | null;
  salId?: Id | null;
  periodo?: { dal: Date; al: Date } | null;
  stato: StatoRata;
}

// ---- Lettura dei dati ----

const giornoUTC = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

function leggiRata(v: unknown, campo: string): RataManuale {
  const c = corpo(v);
  const condizione = scelta(c.condizione ?? 'data', `${campo}.condizione`, CONDIZIONI_MANUALI, true)!;
  const percentuale = numero(c.percentuale, `${campo}.percentuale`, { min: 0, max: 100 }) ?? null;
  const importoCentesimi = numero(c.importoCentesimi, `${campo}.importoCentesimi`, { min: 0, intero: true }) ?? null;
  if (percentuale === null && importoCentesimi === null) throw new BadRequestException(`${campo}: indica la percentuale o l'importo`);
  if (percentuale !== null && importoCentesimi !== null) throw new BadRequestException(`${campo}: indica la percentuale oppure l'importo, non entrambi`);
  const dataPrevista = data(c.dataPrevista, `${campo}.dataPrevista`, condizione === 'data') ?? null;
  const milestoneId = condizione === 'milestone' ? objectId(c.milestoneId, `${campo}.milestoneId`, true)! : null;
  return {
    numero: numero(c.numero, `${campo}.numero`, { min: 1, intero: true }) ?? null,
    descrizione: testo(c.descrizione, `${campo}.descrizione`, { max: 200 }) ?? null,
    percentuale,
    importoCentesimi,
    dataPrevista,
    condizione,
    milestoneId,
  };
}

function leggiAccordo(v: unknown, i: number): AccordoInIngresso {
  const campo = `accordi[${i}]`;
  const c = corpo(v);
  const modalita = scelta(c.modalita, `${campo}.modalita`, MODALITA, true)!;
  const esistente = presente(c, '_id') && c._id != null;
  const _id = esistente ? objectId(c._id, `${campo}._id`, true)! : new mongoose.Types.ObjectId();
  const dal = data(c.dal, `${campo}.dal`, modalita === 'canone') ?? null;
  const al = data(c.al, `${campo}.al`) ?? null;
  if (dal && al && al < dal) throw new BadRequestException(`${campo}.al: non può precedere dal`);
  const intero = (x: unknown, nome: string, obbligatorio = false, min = 0) => numero(x, `${campo}.${nome}`, { min, intero: true, obbligatorio }) ?? null;
  const giorni = (x: unknown, nome: string, obbligatorio = false) => {
    const g = numero(x, `${campo}.${nome}`, { min: 0, obbligatorio }) ?? null;
    if (g !== null && Math.round(g * 2) !== g * 2) throw new BadRequestException(`${campo}.${nome}: giornate intere o mezze giornate`);
    return g;
  };

  const tariffe = c.tariffe == null ? [] : leggiTariffe(c.tariffe, `${campo}.tariffe`);
  const rateGrezze = c.rate == null ? [] : c.rate;
  if (!Array.isArray(rateGrezze)) throw new BadRequestException(`${campo}.rate: deve essere un elenco`);
  if (rateGrezze.length > 60) throw new BadRequestException(`${campo}.rate: al massimo 60 rate`);
  const rate = CON_RATE_MANUALI.includes(modalita) ? rateGrezze.map((r, j) => leggiRata(r, `${campo}.rate[${j}]`)) : [];
  if (!CON_RATE_MANUALI.includes(modalita) && rateGrezze.length) {
    throw new BadRequestException(`${campo}.rate: le rate ${modalita === 'canone' ? 'dei canoni si generano da sole' : 'dei consuntivi nascono alla chiusura del mese'}`);
  }

  let canone: Canone | null = null;
  if (modalita === 'canone') {
    const k = corpo(c.canone ?? {});
    canone = {
      importoCentesimi: numero(k.importoCentesimi, `${campo}.canone.importoCentesimi`, { min: 0, intero: true, obbligatorio: true })!,
      periodicita: scelta(k.periodicita, `${campo}.canone.periodicita`, PERIODICITA, true)!,
      anticipato: booleano(k.anticipato, `${campo}.canone.anticipato`) ?? true,
    };
  }

  return {
    _id,
    esistente,
    modalita,
    nome: testo(c.nome, `${campo}.nome`, { obbligatorio: true, max: 120 })!,
    valoreCentesimi: intero(c.valoreCentesimi, 'valoreCentesimi', modalita === 'corpo' || modalita === 'pacchetto', 0),
    dal,
    al,
    tariffe,
    scontoPercento: numero(c.scontoPercento, `${campo}.scontoPercento`, { min: 0, max: 100 }) ?? 0,
    attivitaIds: c.attivitaIds == null ? [] : elencoObjectId(c.attivitaIds, `${campo}.attivitaIds`),
    giornateAcquistate: modalita === 'pacchetto' ? giorni(c.giornateAcquistate, 'giornateAcquistate', true) : null,
    tettoGiornate: modalita === 'consuntivo' ? giorni(c.tettoGiornate, 'tettoGiornate') : null,
    tettoCentesimi: modalita === 'consuntivo' ? intero(c.tettoCentesimi, 'tettoCentesimi') : null,
    canone,
    note: testo(c.note, `${campo}.note`, { max: 2000 }) ?? null,
    rate,
  };
}

function leggiTariffe(v: unknown, campo: string) {
  if (!Array.isArray(v)) throw new BadRequestException(`${campo}: deve essere un elenco`);
  const tariffe = v.map((t, j) => {
    const c = corpo(t);
    return {
      ruoloId: objectId(c.ruoloId, `${campo}[${j}].ruoloId`, true)!,
      centesimiGiorno: numero(c.centesimiGiorno, `${campo}[${j}].centesimiGiorno`, { min: 0, intero: true, obbligatorio: true })!,
    };
  });
  if (new Set(tariffe.map((t) => String(t.ruoloId))).size !== tariffe.length) throw new BadRequestException(`${campo}: un ruolo compare due volte`);
  return tariffe;
}

/** Legge il piano dal corpo della richiesta: versione (0 = nuovo) e accordi con le loro rate a mano. */
export function leggiPiano(body: unknown): { versione: number; accordi: AccordoInIngresso[] } {
  const c = corpo(body);
  const versione = numero(c.versione, 'versione', { min: 0, intero: true, obbligatorio: true })!;
  if (!Array.isArray(c.accordi)) throw new BadRequestException('accordi: deve essere un elenco');
  if (c.accordi.length > 20) throw new BadRequestException('accordi: al massimo 20 accordi');
  const accordi = c.accordi.map((a, i) => leggiAccordo(a, i));
  const ids = accordi.map((a) => String(a._id));
  if (new Set(ids).size !== ids.length) throw new BadRequestException('accordi: lo stesso accordo compare due volte');
  return { versione, accordi };
}

/** L'accordo senza i campi di lavoro (da salvare nel piano). */
export function accordoDaSalvare(a: AccordoInIngresso): Accordo {
  const { esistente: _e, rate: _r, ...accordo } = a;
  return accordo;
}

// ---- Importi delle rate ----

/**
 * Importi delle rate a mano: l'importo indicato o la percentuale del valore arrotondata al centesimo. Se tutte le
 * rate sono in percentuale e fanno 100, l'ultima prende la differenza di arrotondamento, così la somma torna al centesimo.
 */
export function importiRate(valoreCentesimi: number, rate: readonly Pick<RataManuale, 'percentuale' | 'importoCentesimi'>[]): number[] {
  const importi = rate.map((r) => r.importoCentesimi ?? Math.round((valoreCentesimi * (r.percentuale ?? 0)) / 100));
  const tuttePercentuali = rate.length > 0 && rate.every((r) => r.percentuale !== null && r.importoCentesimi === null);
  const totalePercento = rate.reduce((s, r) => s + (r.percentuale ?? 0), 0);
  if (tuttePercentuali && Math.abs(totalePercento - 100) < 1e-9) {
    importi[importi.length - 1] = valoreCentesimi - importi.slice(0, -1).reduce((s, x) => s + x, 0);
  }
  return importi;
}

/** Totale delle rate che contano (tutte tranne le annullate). */
export const totaleRate = (rate: readonly Pick<RataDoc, 'importoCentesimi' | 'stato'>[]) =>
  rate.filter((r) => r.stato !== 'annullata').reduce((s, r) => s + r.importoCentesimi, 0);

// ---- Controlli per la conferma ----

/** Euro per i messaggi: 1500050 → "15.000,50 €". */
export const euro = (centesimi: number) =>
  `${(centesimi / 100).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' })} €`;

/**
 * Cosa manca perché il piano si possa confermare (vuoto = si può). `rate` sono quelle salvate dell'accordo.
 * A corpo e a pacchetto le rate (non annullate) devono fare il valore dell'accordo al centesimo (RF-03).
 */
export function controlliConferma(accordi: readonly Accordo[], rate: readonly RataDoc[]): string[] {
  const problemi: string[] = [];
  if (!accordi.length) problemi.push('Il piano non ha accordi');
  for (const a of accordi) {
    const sue = rate.filter((r) => String(r.accordoId) === String(a._id));
    if (CON_RATE_MANUALI.includes(a.modalita)) {
      if (!sue.some((r) => r.stato !== 'annullata')) problemi.push(`${a.nome}: mancano le rate`);
      else if (totaleRate(sue) !== (a.valoreCentesimi ?? 0)) {
        problemi.push(`${a.nome}: le rate fanno ${euro(totaleRate(sue))} su un valore di ${euro(a.valoreCentesimi ?? 0)}`);
      }
    }
    if (a.modalita === 'consuntivo' && !a.tariffe.length) problemi.push(`${a.nome}: mancano le tariffe di vendita dei ruoli`);
  }
  return problemi;
}

// ---- Canoni (decisione 7) ----

/** Aggiunge mesi a una data tenendo il giorno, o l'ultimo del mese se non c'è (31 gennaio + 1 mese = 28/29 febbraio). */
export function aggiungiMesi(d: Date, mesi: number): Date {
  const anno = d.getUTCFullYear();
  const mese = d.getUTCMonth() + mesi;
  const ultimo = new Date(Date.UTC(anno, mese + 1, 0)).getUTCDate();
  return new Date(Date.UTC(anno, mese, Math.min(d.getUTCDate(), ultimo)));
}

export interface PeriodoCanone {
  numero: number;
  dal: Date;
  al: Date;
  importoCentesimi: number;
  dataPrevista: Date;
}

/**
 * Periodi del canone da `dal` fino alla fine del canone (`al`) o, se aperto o più lontano, ai periodi che iniziano
 * entro `fino` (oggi + mesi dei canoni). Un periodo tagliato da `al` vale in proporzione ai giorni. La rata è a
 * inizio periodo se il canone è anticipato, alla fine se posticipato. Il numero della rata è quello del periodo.
 */
export function periodiCanone(accordo: Pick<Accordo, 'dal' | 'al' | 'canone'>, fino: Date): PeriodoCanone[] {
  const { dal, canone } = accordo;
  if (!dal || !canone) return [];
  const mesi = MESI_PERIODO[canone.periodicita];
  const al = accordo.al ? giornoUTC(accordo.al) : null;
  const limite = giornoUTC(fino);
  const periodi: PeriodoCanone[] = [];
  for (let k = 0; k < 600; k++) {
    const inizio = aggiungiMesi(giornoUTC(dal), k * mesi);
    if (inizio > limite || (al && inizio > al)) break;
    const finePiena = new Date(aggiungiMesi(giornoUTC(dal), (k + 1) * mesi).getTime() - 86_400_000);
    const fine = al && al < finePiena ? al : finePiena;
    const giorniPieni = (finePiena.getTime() - inizio.getTime()) / 86_400_000 + 1;
    const giorni = (fine.getTime() - inizio.getTime()) / 86_400_000 + 1;
    periodi.push({
      numero: k + 1,
      dal: inizio,
      al: fine,
      importoCentesimi: giorni === giorniPieni ? canone.importoCentesimi : Math.round((canone.importoCentesimi * giorni) / giorniPieni),
      dataPrevista: canone.anticipato ? inizio : fine,
    });
  }
  return periodi;
}

export interface OperazioniCanone {
  crea: PeriodoCanone[];
  aggiorna: { _id: Id; periodo: PeriodoCanone }[];
  elimina: Id[];
}

/**
 * Allinea le rate di un canone ai periodi: nuove per i periodi senza rata, aggiornate le previste cambiate, tolte le
 * previste oltre la fine. Le rate già da fatturare, fatturate o annullate (tolte a mano) non si toccano mai.
 */
export function allineaCanone(esistenti: readonly RataDoc[], periodi: readonly PeriodoCanone[]): OperazioniCanone {
  const perNumero = new Map(esistenti.map((r) => [r.numero, r]));
  const numeri = new Set(periodi.map((p) => p.numero));
  const ops: OperazioniCanone = { crea: [], aggiorna: [], elimina: [] };
  for (const p of periodi) {
    const r = perNumero.get(p.numero);
    if (!r) ops.crea.push(p);
    else if (r.stato === 'prevista') {
      const uguale =
        r.importoCentesimi === p.importoCentesimi &&
        r.dataPrevista?.getTime() === p.dataPrevista.getTime() &&
        r.periodo?.dal.getTime() === p.dal.getTime() &&
        r.periodo?.al.getTime() === p.al.getTime();
      if (!uguale) ops.aggiorna.push({ _id: r._id, periodo: p });
    }
  }
  for (const r of esistenti) if (r.stato === 'prevista' && !numeri.has(r.numero)) ops.elimina.push(r._id);
  return ops;
}

// ---- Piano dall'offerta vinta (RF-02) ----

export interface OffertaPerPiano {
  numero: string;
  tipo: 'corpo' | 'consuntivo' | 'pacchetto';
  scontoPercento: number;
  prezzoCentesimi: number | null;
  giorniConContingenza: number;
  tariffe: { ruoloId: Id; venditaCentesimiGiorno: number | null }[];
}

/**
 * Accordo proposto per il piano in bozza dal tipo dell'offerta: a corpo una rata unica del 100% "a fine lavori"
 * (via libera), a consuntivo le tariffe di vendita scontate e le giornate come tetto indicativo, a pacchetto
 * giornate, tariffe e una rata del 100% alla firma. Il PM lo rivede prima di confermare.
 */
export function accordoDaOfferta(o: OffertaPerPiano, oggi: Date): AccordoInIngresso {
  const tariffe = o.tariffe
    .filter((t) => t.venditaCentesimiGiorno !== null)
    .map((t) => ({ ruoloId: t.ruoloId, centesimiGiorno: Math.round(t.venditaCentesimiGiorno! * (1 - o.scontoPercento / 100)) }));
  const base: AccordoInIngresso = {
    _id: new mongoose.Types.ObjectId(),
    esistente: false,
    modalita: o.tipo,
    nome: `Offerta ${o.numero}`,
    valoreCentesimi: o.prezzoCentesimi,
    dal: null,
    al: null,
    tariffe: o.tipo === 'corpo' ? [] : tariffe,
    scontoPercento: 0,
    attivitaIds: [],
    giornateAcquistate: o.tipo === 'pacchetto' ? o.giorniConContingenza : null,
    tettoGiornate: o.tipo === 'consuntivo' ? o.giorniConContingenza : null,
    tettoCentesimi: null,
    canone: null,
    note: o.tipo === 'consuntivo' ? 'Valore e tetto indicativi, dalla stima dell\'offerta' : null,
    rate: [],
  };
  const rata = (descrizione: string, condizione: RataManuale['condizione'], dataPrevista: Date | null): RataManuale => ({
    numero: null,
    descrizione,
    percentuale: 100,
    importoCentesimi: null,
    dataPrevista,
    condizione,
    milestoneId: null,
  });
  if (o.tipo === 'corpo') base.rate = [rata('A fine lavori', 'viaLibera', null)];
  if (o.tipo === 'pacchetto') base.rate = [rata('Alla firma', 'data', giornoUTC(oggi))];
  return base;
}
