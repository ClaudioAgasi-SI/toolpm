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
  versione: number;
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
