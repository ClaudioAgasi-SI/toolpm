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
  link: LinkRichiesta[];
  progetto: { _id: string; codice: string; titolo: string };
  cliente: { _id: string; nome: string | null } | null;
  autore: string | null;
  creatoIl: string | null;
  versione: number;
  permessi: { modifica: boolean; gestisce: boolean; chiude: boolean; vedeEuro: boolean };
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
