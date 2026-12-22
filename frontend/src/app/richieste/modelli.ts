import type { Revisione } from '../offerte/modelli';
import type { TipoRichiesta } from './tipi';

/** Tipi e testi delle richieste (fase 7). */

export type StatoRichiesta =
  | 'nuova'
  | 'inStima'
  | 'inApprovazione'
  | 'preventivoInviato'
  | 'approvata'
  | 'rifiutata'
  | 'inLavorazione'
  | 'inAttesaCliente'
  | 'risolta'
  | 'chiusa'
  | 'annullata';
export type Priorita = 'bloccante' | 'alta' | 'media' | 'bassa';
export type Origine = 'mail' | 'telefono' | 'riunione' | 'interna' | 'esterna';

export const NOMI_STATO: Record<StatoRichiesta, string> = {
  nuova: 'Nuova',
  inStima: 'In stima',
  inApprovazione: 'In approvazione',
  preventivoInviato: 'Preventivo inviato',
  approvata: 'Approvata',
  rifiutata: 'Rifiutata',
  inLavorazione: 'In lavorazione',
  inAttesaCliente: 'In attesa del cliente',
  risolta: 'Risolta',
  chiusa: 'Chiusa',
  annullata: 'Annullata',
};

/** Stati che ogni tipo attraversa, nell'ordine (per i contatori della sezione). */
export const STATI_DEL_TIPO: Record<TipoRichiesta, StatoRichiesta[]> = {
  cr: ['nuova', 'inStima', 'inApprovazione', 'preventivoInviato', 'approvata', 'inLavorazione', 'risolta', 'chiusa', 'rifiutata', 'annullata'],
  evolutiva: ['nuova', 'inLavorazione', 'risolta', 'chiusa', 'annullata'],
  bugFixing: ['nuova', 'inLavorazione', 'risolta', 'chiusa', 'annullata'],
  assistenza: ['nuova', 'inLavorazione', 'inAttesaCliente', 'risolta', 'chiusa', 'annullata'],
};

export const STATI_FINALI: StatoRichiesta[] = ['chiusa', 'annullata', 'rifiutata'];

/** Ordine degli stati nei contatori dell'elenco unico. */
const ORDINE_STATI: StatoRichiesta[] = ['nuova', 'inStima', 'inApprovazione', 'preventivoInviato', 'approvata', 'inLavorazione', 'inAttesaCliente', 'risolta', 'chiusa', 'rifiutata', 'annullata'];

/** Stati che attraversano i tipi scelti (nessuno = tutti), nell'ordine dei contatori. */
export function statiDeiTipi(tipi: TipoRichiesta[]): StatoRichiesta[] {
  const usati = new Set((tipi.length ? tipi : (Object.keys(STATI_DEL_TIPO) as TipoRichiesta[])).flatMap((t) => STATI_DEL_TIPO[t]));
  return ORDINE_STATI.filter((s) => usati.has(s));
}

export const NOMI_PRIORITA: Record<Priorita, string> = { bloccante: 'Bloccante', alta: 'Alta', media: 'Media', bassa: 'Bassa' };
export const PRIORITA: Priorita[] = ['bloccante', 'alta', 'media', 'bassa'];

export const NOMI_ORIGINE: Record<Origine, string> = {
  mail: 'Mail',
  telefono: 'Telefono',
  riunione: 'Riunione',
  interna: 'Interna',
  esterna: 'Sistema esterno',
};
export const ORIGINI_MANUALI: Origine[] = ['mail', 'telefono', 'riunione', 'interna'];

export interface LinkRichiesta {
  url: string;
  descrizione: string | null;
}

export type Azione =
  | 'avviaStima'
  | 'inviaPreventivo'
  | 'approvaStima'
  | 'respingiStima'
  | 'accettata'
  | 'rifiutata'
  | 'riapriStima'
  | 'prendiInCarico'
  | 'attesaCliente'
  | 'ripresa'
  | 'risolta'
  | 'riapri'
  | 'chiudi'
  | 'annulla';

/** Pulsanti dei passaggi di stato (H2) e se chiedono il motivo. */
export const AZIONI: Record<Azione, { nome: string; motivo: 'obbligatorio' | 'facoltativo' | 'no'; spiegazione: string; etichettaMotivo?: string }> = {
  avviaStima: { nome: 'Avvia la stima', motivo: 'no', spiegazione: 'La change request passa in stima: si compila la stima nella linguetta "Stima e preventivo".' },
  inviaPreventivo: {
    nome: 'Invia il preventivo',
    motivo: 'facoltativo',
    etichettaMotivo: 'Nota (obbligatoria per il PMSenior sotto il margine minimo)',
    spiegazione: 'Le tariffe si fotografano a oggi. Sotto il margine minimo il preventivo va prima a un PMSenior; altrimenti è pronto da scaricare in Word e mandare al cliente.',
  },
  approvaStima: { nome: 'Approva il preventivo', motivo: 'obbligatorio', etichettaMotivo: 'Nota', spiegazione: 'Il margine è sotto il minimo: con la tua nota il preventivo si può mandare al cliente.' },
  respingiStima: { nome: 'Respingi il preventivo', motivo: 'obbligatorio', spiegazione: 'La stima torna al PM da correggere.' },
  accettata: {
    nome: 'Approvata dal cliente',
    motivo: 'facoltativo',
    etichettaMotivo: 'Nota',
    spiegazione: 'Il cliente ha approvato il preventivo: la richiesta si può prendere in carico.',
  },
  rifiutata: { nome: 'Rifiutata dal cliente', motivo: 'obbligatorio', spiegazione: 'Il cliente non accetta il preventivo. Si potrà riaprire la stima e rimandarlo.' },
  riapriStima: { nome: 'Riapri la stima', motivo: 'obbligatorio', spiegazione: 'Si corregge la stima e si rimanda il preventivo: la versione attuale resta nello storico.' },
  prendiInCarico: { nome: 'Prendi in carico', motivo: 'no', spiegazione: 'Nasce l\'attività del progetto con il numero della richiesta: le risorse scelte ci consuntivano le ore.' },
  attesaCliente: { nome: 'In attesa del cliente', motivo: 'facoltativo', spiegazione: 'Si aspetta una risposta del cliente.' },
  ripresa: { nome: 'Riprendi', motivo: 'no', spiegazione: 'Il cliente ha risposto: si torna a lavorare.' },
  risolta: { nome: 'Segna risolta', motivo: 'facoltativo', spiegazione: 'Il lavoro è consegnato: il cliente lo verifica.' },
  riapri: { nome: 'Riapri', motivo: 'obbligatorio', spiegazione: 'Il cliente segnala che non va: la richiesta e la sua attività tornano in lavorazione.' },
  chiudi: { nome: 'Chiudi', motivo: 'facoltativo', spiegazione: 'Il cliente ha confermato: la richiesta e la sua attività si chiudono.' },
  annulla: { nome: 'Annulla', motivo: 'obbligatorio', spiegazione: 'La richiesta non si fa (o è del tipo sbagliato: si registra una nuova richiesta del tipo giusto).' },
};

export interface Lavorazione {
  attivita: { _id: string; codice: string; stato: 'attiva' | 'chiusa'; stimaGiorni: number | null; percentualeCompletamento: number };
  giornate: number;
  giornateApprovate: number;
  /** Solo a chi vede gli euro. */
  costoCentesimi?: number;
}

/** Dati del preventivo di una CR (H3). */
export interface Preventivo {
  numero: number;
  inviatoIl: string | null;
  approvazioneInterna: { da: string; il: string; nota?: string | null; motivo?: string | null } | null;
  esitoCliente: { esito: 'approvata' | 'rifiutata'; data: string | null; riferimento: string | null; motivo: string | null; da: string; il: string } | null;
  validitaGiorni: number;
  precedenti: { numero: number; giorni: number | null; prezzoCentesimi?: number | null; esito: string | null; motivo: string | null; riapertaIl: string | null }[];
}

export interface RisorsaDaAssegnare {
  _id: string;
  nome: string;
}

export interface RigaRichiesta {
  _id: string;
  numero: string;
  tipo: TipoRichiesta;
  titolo: string;
  priorita: Priorita;
  stato: StatoRichiesta;
  progetto: { _id: string; codice: string; titolo: string } | null;
  cliente: string | null;
  richiedente: string | null;
  ricevutaIl: string;
  desiderataIl: string | null;
  assegnati: string[];
  daChiudere: boolean;
}

export interface ElencoRichieste {
  righe: RigaRichiesta[];
  totale: number;
  pagina: number;
  perPagina: number;
  contatori: Record<StatoRichiesta, number>;
  aperte: number;
  permessi: { registra: boolean };
}

export interface ProgettoRegistrabile {
  _id: string;
  codice: string;
  titolo: string;
  cliente: string | null;
}

export interface Richiesta {
  _id: string;
  numero: string;
  tipo: TipoRichiesta;
  titolo: string;
  descrizione: string | null;
  priorita: Priorita;
  stato: StatoRichiesta;
  richiedente: { nome: string | null; contatto: string | null } | null;
  origine: Origine;
  sistemaEsterno: string | null;
  riferimentoEsterno: string | null;
  ricevutaIl: string;
  desiderataIl: string | null;
  previstaIl: string | null;
  assegnati: { _id: string; nome: string }[];
  attivitaId: string | null;
  stimaGiorni: number | null;
  risoltaIl: string | null;
  chiusura: { da: string; il: string; motivo: string | null } | null;
  annullamento: { da: string; il: string; motivo: string | null } | null;
  daChiudere: boolean;
  lavorazione: Lavorazione | null;
  azioni: Azione[];
  /** Solo CR, dalla stima in poi (H3): la stima ha la forma di una revisione d'offerta. */
  stima?: Revisione | null;
  preventivo?: Preventivo | null;
  link: LinkRichiesta[];
  progetto: { _id: string; codice: string; titolo: string };
  cliente: { _id: string; nome: string | null } | null;
  autore: string | null;
  creatoIl: string | null;
  versione: number;
  permessi: {
    modifica: boolean;
    gestisce: boolean;
    chiude: boolean;
    vedeEuro: boolean;
    lavorazione: boolean;
    stima: boolean;
    stimaCompleta: boolean;
    word: boolean;
  };
}

/** Dati del modulo di una richiesta, come li manda il frontend (date AAAA-MM-GG). */
export interface DatiRichiesta {
  titolo: string;
  descrizione: string | null;
  priorita: Priorita;
  origine: Origine;
  richiedente: { nome: string | null; contatto: string | null } | null;
  ricevutaIl: string;
  desiderataIl: string | null;
  link: LinkRichiesta[];
}

export interface VoceStoricoRichiesta {
  il: string;
  operazione: string;
  nomeUtente: string;
  prima: unknown;
  dopo: unknown;
  motivazione: string | null;
}

/** Giornate con la virgola: 1,5. */
export const giornate = (g: number | null | undefined) => (g === null || g === undefined ? '—' : g.toLocaleString('it-IT', { maximumFractionDigits: 2 }));

export const euro = (centesimi: number) => (centesimi / 100).toLocaleString('it-IT', { style: 'currency', currency: 'EUR' });

/** "2027-01-08T00:00:00.000Z" → "08/01/2027" (date senza fuso). */
export const dataBreve = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }) : '';

/** "2027-03-31T00:00:00.000Z" → "2027-03-31", per i campi data. */
export const dataCampo = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : '');

export function oggiCampo(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Dal modulo ai dati da mandare: testi vuoti → null, link senza indirizzo tolti, richiedente vuoto → null. */
export function datiDaModulo(m: {
  titolo: string;
  descrizione: string;
  priorita: Priorita;
  origine: Origine;
  richiedenteNome: string;
  richiedenteContatto: string;
  ricevutaIl: string;
  desiderataIl: string;
  link: { url: string; descrizione: string }[];
}): DatiRichiesta {
  const t = (x: string) => x.trim() || null;
  const nome = t(m.richiedenteNome);
  const contatto = t(m.richiedenteContatto);
  return {
    titolo: m.titolo.trim(),
    descrizione: t(m.descrizione),
    priorita: m.priorita,
    origine: m.origine,
    richiedente: nome || contatto ? { nome, contatto } : null,
    ricevutaIl: m.ricevutaIl,
    desiderataIl: m.desiderataIl || null,
    link: m.link.filter((l) => l.url.trim()).map((l) => ({ url: l.url.trim(), descrizione: t(l.descrizione) })),
  };
}
