/** Tipi della sezione Fatturazione e SAL (fase 6), come li restituisce /api/fatturazione. */

export type StatoMilestone = 'pianificata' | 'raggiunta' | 'annullata';
export type AzioneMilestone = 'modifica' | 'raggiunta' | 'annulla' | 'ripristina';

export interface Milestone {
  _id: string;
  progettoId: string;
  numero: number;
  nome: string;
  descrizione: string | null;
  attivitaIds: string[];
  dataPrevista: string;
  dataEffettiva: string | null;
  stato: StatoMilestone;
  annullamento: { da: string; il: string; motivo: string | null } | null;
  inRitardo: boolean;
  /** Giorni di ritardo (pianificata e scaduta) o scarto della consegna (raggiunta: negativo = in anticipo). */
  scostamentoGiorni: number | null;
  azioni: AzioneMilestone[];
  versione: number;
}

export interface ElencoMilestone {
  progetto: { _id: string; codice: string; titolo: string };
  permessi: { gestisce: boolean };
  milestone: Milestone[];
}

export interface DatiMilestone {
  nome: string;
  descrizione: string | null;
  attivitaIds: string[];
  dataPrevista: string;
}

export const NOMI_STATO_MILESTONE: Record<StatoMilestone, string> = {
  pianificata: 'Pianificata',
  raggiunta: 'Raggiunta',
  annullata: 'Annullata',
};

/** "2027-03-31T00:00:00.000Z" → "31/03/2027" (le date delle milestone sono giorni, senza ora). */
export const dataBreve = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }) : '';

/** "2027-03-31T00:00:00.000Z" → "2027-03-31", per i campi data. */
export const dataCampo = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : '');

/** Oggi come AAAA-MM-GG (ora locale). */
export function oggiCampo(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Testo dello scostamento: "in ritardo di 3 giorni", "2 giorni dopo la data prevista", "nei tempi". */
export function testoScostamento(m: Pick<Milestone, 'stato' | 'scostamentoGiorni' | 'inRitardo'>): string {
  const g = m.scostamentoGiorni;
  const giorni = (n: number) => (n === 1 ? '1 giorno' : `${n} giorni`);
  if (m.inRitardo && g !== null) return `in ritardo di ${giorni(g)}`;
  if (m.stato !== 'raggiunta' || g === null) return '';
  if (g === 0) return 'nei tempi';
  return g > 0 ? `${giorni(g)} dopo la data prevista` : `${giorni(-g)} prima della data prevista`;
}

// ---- Piani di fatturazione (G2) ----

export type Modalita = 'corpo' | 'consuntivo' | 'pacchetto' | 'canone';
export type Periodicita = 'mensile' | 'trimestrale' | 'semestrale' | 'annuale';
export type StatoRata = 'prevista' | 'daFatturare' | 'fatturata' | 'annullata';
export type CondizioneRata = 'data' | 'viaLibera' | 'consuntivo' | 'canone' | 'milestone' | 'sal';

export interface Accordo {
  _id: string;
  modalita: Modalita;
  nome: string;
  /** Assente a chi non vede gli euro. */
  valoreCentesimi?: number | null;
  dal: string | null;
  al: string | null;
  tariffe: { ruoloId: string; centesimiGiorno?: number }[];
  scontoPercento: number;
  attivitaIds: string[];
  giornateAcquistate: number | null;
  tettoGiornate: number | null;
  tettoCentesimi?: number | null;
  canone: { importoCentesimi?: number; periodicita: Periodicita; anticipato: boolean } | null;
  note: string | null;
}

export interface Rata {
  _id: string;
  accordoId: string;
  numero: number;
  descrizione: string | null;
  importoCentesimi?: number;
  percentuale: number | null;
  dataPrevista: string | null;
  condizione: CondizioneRata;
  milestoneId: string | null;
  periodo: { dal: string; al: string } | null;
  stato: StatoRata;
  annullamento: { da: string; il: string; motivo: string | null } | null;
  /** Quando e perché è diventata da fatturare (G3). */
  pronta?: { il: string; perche: CondizioneRata; da: string | null } | null;
  /** Riferimenti della fattura emessa (solo a chi vede gli euro). */
  fattura?: Fattura | null;
  storni?: { fattura: Fattura; motivo: string; da: string; il: string }[];
  /** Azioni possibili per chi legge (solo a chi vede gli euro). */
  azioni?: AzioniRata;
  versione: number;
}

export interface Fattura {
  data: string;
  numero: string;
  importoCentesimi: number;
  nota: string | null;
  da: string;
  il: string;
}

export interface AzioniRata {
  viaLibera: boolean;
  fattura: boolean;
  storno: boolean;
  togli: boolean;
}

/** Una riga dell'elenco "Da fatturare" (G3). */
export interface RigaRata {
  _id: string;
  progettoId: string;
  accordoId: string;
  numero: number;
  descrizione: string | null;
  importoCentesimi: number;
  dataPrevista: string | null;
  condizione: CondizioneRata;
  periodo: { dal: string; al: string } | null;
  stato: StatoRata;
  pronta: { il: string; perche: CondizioneRata; da: string | null } | null;
  fattura: Fattura | null;
  storni: { fattura: Fattura; motivo: string; da: string; il: string }[];
  annullamento: { da: string; il: string; motivo: string | null } | null;
  versione: number;
  progetto: { _id: string; codice: string; titolo: string; cliente: string | null; clienteId: string | null };
  accordo: { _id: string; nome: string; modalita: Modalita };
  condizioneTesto: string;
  dataRiferimento: string | null;
  permessi: AzioniRata;
}

export interface ElencoRate {
  righe: RigaRata[];
  totali: { rate: number; importoCentesimi: number; fatturatoCentesimi: number };
}

export type StatoFiltroRate = StatoRata | 'tutte';

/** Da fatturare (G3): si possono mettere sulla stessa fattura solo rate da fatturare di un solo cliente. */
export function problemaFatturaMultipla(righe: readonly Pick<RigaRata, 'stato' | 'progetto'>[]): string | null {
  if (!righe.length) return 'Scegli almeno una rata';
  if (righe.some((r) => r.stato !== 'daFatturare')) return 'Si fatturano solo rate da fatturare';
  if (new Set(righe.map((r) => r.progetto.clienteId ?? '')).size > 1) return 'Una fattura è di un solo cliente';
  return null;
}

export interface VistaPiano {
  progetto: { _id: string; codice: string; titolo: string; stato: string };
  permessi: { vedeEuro: boolean; modifica: boolean; conferma: boolean; annullaRata: boolean };
  offerta: { _id: string; numero: string } | null;
  piano: { _id: string; stato: 'bozza' | 'confermato'; conferma: { da: string; il: string } | null; versione: number; accordi: Accordo[] } | null;
  rate: Rata[];
  totali?: { accordoId: string; valoreCentesimi: number | null; rateCentesimi: number; annullateCentesimi: number }[];
  problemi?: string[];
  milestone: { _id: string; numero: number; nome: string; stato: StatoMilestone; dataPrevista: string }[];
}

export interface VocePiano {
  progetto: { _id: string; codice: string; titolo: string; stato: string; cliente: string | null };
  piano: { stato: 'bozza' | 'confermato'; accordi: { modalita: Modalita; nome: string }[]; valoreCentesimi?: number } | null;
  rate: { previste: number; daFatturare: number; fatturate: number };
}

export const NOMI_MODALITA: Record<Modalita, string> = {
  corpo: 'A corpo',
  consuntivo: 'A consuntivo',
  pacchetto: 'Pacchetto di giornate',
  canone: 'Canone',
};

export const NOMI_PERIODICITA: Record<Periodicita, string> = {
  mensile: 'mensile',
  trimestrale: 'trimestrale',
  semestrale: 'semestrale',
  annuale: 'annuale',
};

export const NOMI_STATO_RATA: Record<StatoRata, string> = {
  prevista: 'Prevista',
  daFatturare: 'Da fatturare',
  fatturata: 'Fatturata',
  annullata: 'Tolta',
};

export const NOMI_CONDIZIONE: Record<CondizioneRata, string> = {
  data: 'A una data',
  viaLibera: 'Via libera manuale',
  consuntivo: 'Chiusura del mese',
  canone: 'Periodo del canone',
  milestone: 'Milestone raggiunta',
  sal: 'SAL approvato',
};

// ---- Ricavo maturato (G4) ----

export type Raggruppa = 'progetto' | 'cliente' | 'centroCosto';

export interface AccordoMaturato {
  accordoId: string;
  nome: string;
  modalita: Modalita;
  avanzamento: number | null;
  giornate: number | null;
  maturatoCentesimi: number | null;
  fatturatoCentesimi: number | null;
  daEmettereCentesimi: number | null;
  anticipatoCentesimi: number | null;
  pacchetto: { consumate: number; acquistate: number; residue: number; oltre: number; consumoPercento: number } | null;
  dettaglio: { ruoloId: string | null; ruolo: string | null; giornate: number; centesimiGiorno: number | null; importoCentesimi: number | null }[] | null;
  avvisi: string[];
}

export interface ImportiMaturato {
  giornate: number | null;
  maturatoCentesimi: number | null;
  fatturatoCentesimi: number | null;
  daEmettereCentesimi: number | null;
  anticipatoCentesimi: number | null;
}

export interface RigaMaturato extends ImportiMaturato {
  chiave: string;
  codice: string | null;
  nome: string;
  progettoId: string | null;
  accordi: AccordoMaturato[] | null;
  progetti: number;
  avvisi: string[];
}

export interface ElencoMaturato {
  mese: string;
  nome: string;
  al: string;
  chiuso: boolean;
  salvato: boolean;
  calcolatoIl: string;
  raggruppa: Raggruppa;
  vedeEuro: boolean;
  righe: RigaMaturato[];
  totali: ImportiMaturato;
}

export interface MaturatoProgetto {
  mese: string;
  nome?: string;
  al?: string;
  chiuso?: boolean;
  salvato?: boolean;
  piano: { stato: 'bozza' | 'confermato' } | null;
  vedeEuro?: boolean;
  accordi?: AccordoMaturato[];
  totali?: ImportiMaturato;
  rate?: { valoreCentesimi: number; previsteCentesimi: number; daFatturareCentesimi: number; fatturateCentesimi: number } | null;
  consuntivo?: boolean;
}

/** AAAA-MM spostato di n mesi. */
export function spostaMese(mese: string, n: number): string {
  return new Date(Date.UTC(Number(mese.slice(0, 4)), Number(mese.slice(5, 7)) - 1 + n, 1)).toISOString().slice(0, 7);
}

/** Il mese corrente come AAAA-MM. */
export const meseCorrente = () => new Date().toISOString().slice(0, 7);

/** Giornate con al più due decimali ("18,5"). */
export const giornateTesto = (g: number | null) => (g === null ? '—' : g.toLocaleString('it-IT', { maximumFractionDigits: 2 }));

// ---- SAL per il cliente (G5) ----

export type StatoSal = 'bozza' | 'inviato' | 'approvato' | 'contestato';
export const NOMI_STATO_SAL: Record<StatoSal, string> = { bozza: 'Bozza', inviato: 'Inviato', approvato: 'Approvato', contestato: 'Contestato' };

export interface EsitoSal {
  da: string;
  il: string;
  data: string;
  riferimento: string | null;
  motivo: string | null;
}

export interface RigaSal {
  _id: string;
  progetto?: { _id: string; codice: string; titolo: string };
  numero: number;
  data: string;
  stato: StatoSal;
  percentualeComplessiva: number | null;
  inviatoIl: string | null;
  esito: EsitoSal | null;
  rateLegate?: number;
}

export interface MilestoneSal {
  milestoneId: string;
  numero: number;
  nome: string;
  dataPrevista: string;
  dataEffettiva: string | null;
  statoAlSal: 'raggiunta' | 'prossima';
  inRitardo: boolean;
}

export interface Sal {
  _id: string;
  progetto: { _id: string; codice: string; titolo: string };
  numero: number;
  data: string;
  stato: StatoSal;
  percentualeComplessiva: number | null;
  percentualeProgetto: number;
  avanzamento: { attivitaId: string; codice: string; descrizione: string; percentuale: number; percentualeAttuale: number }[];
  altreAttivita: { attivitaId: string; codice: string; descrizione: string; percentualeAttuale: number }[];
  milestone: MilestoneSal[];
  mostraImporti: boolean;
  importi: { maturatoCentesimi: number; fatturatoCentesimi: number } | null;
  note: string | null;
  rate: { _id: string; accordo: string; numero: number; descrizione: string | null; importoCentesimi: number; dataPrevista: string | null; stato: StatoRata; scelta: boolean }[] | null;
  inviatoIl: string | null;
  esito: EsitoSal | null;
  sostituisce: { _id: string; numero: number } | null;
  sostituitoDa: { _id: string; numero: number } | null;
  versione: number;
  permessi: { modifica: boolean; invio: boolean; esito: boolean; nuovo: boolean; elimina: boolean; vedeEuro: boolean };
}

/** Il SAL come lo salva la pagina (PUT). */
export function corpoSal(s: Sal, rateScelte: readonly string[]) {
  return {
    versione: s.versione,
    data: s.data.slice(0, 10),
    avanzamento: s.avanzamento.map((a) => ({ attivitaId: a.attivitaId, percentuale: Number(a.percentuale) })),
    percentualeComplessiva: s.percentualeComplessiva === null || (s.percentualeComplessiva as unknown) === '' ? null : Number(s.percentualeComplessiva),
    mostraImporti: s.mostraImporti,
    note: s.note?.trim() || null,
    rate: [...rateScelte],
  };
}

// ---- Previsione (G6) ----

export interface CellaPrevisione {
  importoCentesimi: number;
  stimatoCentesimi: number;
  registratoCentesimi: number;
}

export interface RigaPrevisione {
  chiave: string;
  codice: string | null;
  nome: string;
  mesi: CellaPrevisione[];
  senzaDataCentesimi: number;
  fatturatoCentesimi: number;
  previstoCentesimi: number;
}

export interface Previsione {
  corrente: string;
  /** Primo mese e numero di mesi del periodo. */
  da: string;
  quanti: number;
  raggruppa: Raggruppa;
  mesi: { mese: string; tipo: 'fatturato' | 'previsto' }[];
  righe: RigaPrevisione[];
  totali: { mesi: CellaPrevisione[]; fatturatoCentesimi: number; previstoCentesimi: number; stimatoCentesimi: number; senzaDataCentesimi: number };
}

/** Le tre parti di una barra: fatturato (registrato), rate previste, consuntivi stimati. */
export function partiBarra(c: CellaPrevisione, tipo: 'fatturato' | 'previsto') {
  if (tipo === 'fatturato') return { fatturato: c.importoCentesimi, rate: 0, stimato: 0 };
  return { fatturato: c.registratoCentesimi, rate: c.importoCentesimi - c.registratoCentesimi - c.stimatoCentesimi, stimato: c.stimatoCentesimi };
}

/** Euro senza decimali, con il punto delle migliaia anche sotto i 10.000. */
export function euroIntero(c: number): string {
  const n = Math.round(c / 100);
  return `${n < 0 ? '-' : ''}${String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} €`;
}

/** Mese breve: "dic 26". */
export const meseBreve = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('it-IT', { month: 'short', year: '2-digit', timeZone: 'UTC' });

/** Valori della scala del grafico: 0 e 4 tacche "tonde" fino al massimo. */
export function tacche(massimo: number): number[] {
  if (massimo <= 0) return [0];
  const passoGrezzo = massimo / 4;
  const potenza = 10 ** Math.floor(Math.log10(passoGrezzo));
  const passo = [1, 2, 2.5, 5, 10].map((x) => x * potenza).find((x) => x >= passoGrezzo)!;
  return Array.from({ length: Math.ceil(massimo / passo) + 1 }, (_, i) => i * passo);
}

