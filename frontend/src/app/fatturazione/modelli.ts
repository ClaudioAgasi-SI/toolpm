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
