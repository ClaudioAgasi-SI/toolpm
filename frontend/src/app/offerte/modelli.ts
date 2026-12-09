/** Modelli della sezione Offerte e preventivi (fase 5). */

// ---- Listino di vendita (blocco F1) ----

/** Voce del listino: tariffa giornaliera di vendita di un ruolo, standard (clienteId null) o per cliente. */
export interface VoceListino {
  _id: string;
  ruoloId: string;
  clienteId: string | null;
  validoDal: string;
  validoAl: string | null;
  centesimiGiorno: number;
}

export interface DatiVoceListino {
  validoDal: string;
  validoAl: string | null;
  centesimiGiorno: number;
}

export type FonteVendita = 'cliente' | 'standard';

export interface RuoloApplicabile {
  ruoloId: string;
  ruoloCodice: string;
  ruoloDescrizione: string;
  vendita: { fonte: FonteVendita | null; voceId: string | null; centesimiGiorno: number | null };
  costoPresente: boolean;
  costoCentesimiGiorno: number | null;
  /** Periodo della tariffa di costo usata ("AAAA-MM-GG"; al null = senza fine). */
  costoValidoDal: string | null;
  costoValidoAl: string | null;
}

export interface ListinoApplicabile {
  data: string;
  clienteId: string | null;
  oreGiorno: number;
  ruoli: RuoloApplicabile[];
  senzaVendita: number;
  senzaCosto: number;
}

/** "dal 01/01/2026" oppure "dal 01/01/2026 al 31/12/2026". */
export function periodoBreve(dal: string | null, al: string | null): string {
  if (!dal) return '';
  const it = (d: string) => d.slice(0, 10).split('-').reverse().join('/');
  return al ? `dal ${it(dal)} al ${it(al)}` : `dal ${it(dal)}`;
}

export const euroGiorno = (c: number | null | undefined) =>
  c === null || c === undefined ? '—' : `${(c / 100).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €/gg`;

/** Margine percentuale di una giornata venduta a listino rispetto al costo (un decimale), null se manca un importo. */
export function margineGiorno(venditaCentesimi: number | null | undefined, costoCentesimi: number | null | undefined): number | null {
  if (venditaCentesimi == null || costoCentesimi == null || venditaCentesimi === 0) return null;
  return Math.round(((venditaCentesimi - costoCentesimi) / venditaCentesimi) * 1000) / 10;
}

// ---- Offerte e stima (blocco F2) ----

export type TipoOfferta = 'corpo' | 'consuntivo' | 'pacchetto';
export type StatoOfferta = 'bozza' | 'inApprovazione' | 'approvata' | 'inviata' | 'vinta' | 'persa' | 'ritirata';

export const TIPI_OFFERTA: { valore: TipoOfferta; nome: string; spiegazione: string }[] = [
  { valore: 'corpo', nome: 'A corpo', spiegazione: 'prezzo fisso per un risultato; il prezzo finale lo decide il responsabile' },
  { valore: 'consuntivo', nome: 'A consuntivo', spiegazione: 'si fatturano i giorni lavorati alle tariffe di vendita; la stima è indicativa' },
  { valore: 'pacchetto', nome: 'Pacchetto di giornate', spiegazione: 'un monte di giorni per ruolo a prezzo concordato' },
];
export const nomeTipo = (t: TipoOfferta) => TIPI_OFFERTA.find((x) => x.valore === t)?.nome ?? t;

export const NOMI_STATO: Record<StatoOfferta, string> = {
  bozza: 'Bozza',
  inApprovazione: 'In approvazione',
  approvata: 'Approvata',
  inviata: 'Inviata',
  vinta: 'Vinta',
  persa: 'Persa',
  ritirata: 'Ritirata',
};
/** Tono del pallino di stato (stili globali data-tono). */
export const TONO_STATO: Record<StatoOfferta, string> = {
  bozza: 'nessuno',
  inApprovazione: 'attenzione',
  approvata: 'linea',
  inviata: 'linea',
  vinta: 'bene',
  persa: 'male',
  ritirata: 'nessuno',
};

export interface Offerta {
  _id: string;
  numero: string;
  clienteId: string;
  titolo: string;
  descrizione: string | null;
  tipo: TipoOfferta;
  stato: StatoOfferta;
  responsabile: { utenteId: string };
  stimatori: string[];
  centroCostoId: string | null;
  dataRichiesta: string | null;
  scadenzaRisposta: string | null;
  validitaGiorni: number | null;
  inviataIl: string | null;
  revisioneCorrente: number;
  esito: { stato: 'vinta' | 'persa' | 'ritirata'; data: string; motivo: string | null; nota: string | null; da: string | null } | null;
  /** Ultimo giorno di validità dopo l'invio (F3). */
  fineValidita: string | null;
  /** Inviata e oltre la validità senza esito. */
  scaduta: boolean;
  versione: number;
  creatoIl: string | null;
}

/** Riga dell'elenco: prezzo e margine solo a chi vede gli euro di quell'offerta. */
export interface OffertaInElenco extends Offerta {
  giorniConContingenza: number;
  prezzoCentesimi?: number | null;
  marginePercento?: number | null;
}

export interface DatiTestata {
  clienteId?: string;
  titolo?: string;
  descrizione?: string | null;
  tipo?: TipoOfferta;
  centroCostoId?: string | null;
  dataRichiesta?: string | null;
  scadenzaRisposta?: string | null;
  validitaGiorni?: number | null;
  stimatori?: string[];
  responsabileId?: string;
  versione?: number;
}

export interface Persona {
  id: string;
  email: string;
  nome: string | null;
  abilitazione: string | null;
  puoEssereResponsabile: boolean;
}
export const nomePersona = (p: Persona | undefined) => (p ? (p.nome ?? p.email) : '');

export interface VoceStima {
  _id: string;
  ruoloId: string;
  giorni: number;
  descrizione: string | null;
}
export interface GruppoStima {
  _id: string;
  nome: string;
  voci: VoceStima[];
}

export interface TotaleRuolo {
  ruoloId: string;
  giorni: number;
  giorniConContingenza: number;
  costoCentesimiGiorno?: number | null;
  costoCentesimi?: number | null;
  venditaCentesimiGiorno?: number | null;
  prezzoListinoCentesimi?: number | null;
}

/** Totali della revisione: gli importi ci sono solo per chi vede gli euro. */
export interface TotaliStima {
  perRuolo: TotaleRuolo[];
  perGruppo: { nome: string; giorni: number; giorniConContingenza: number }[];
  giorni: number;
  giorniConContingenza: number;
  costoCentesimi?: number | null;
  prezzoListinoCentesimi?: number | null;
  prezzoCalcolatoCentesimi?: number | null;
  prezzoCentesimi?: number | null;
  margineCentesimi?: number | null;
  marginePercento?: number | null;
  ruoliSenzaCosto?: string[];
  ruoliSenzaVendita?: string[];
}

export type StatoRevisione = 'bozza' | 'inApprovazione' | 'approvata' | 'respinta' | 'inviata' | 'superata';
export const NOMI_STATO_REVISIONE: Record<StatoRevisione, string> = {
  bozza: 'Bozza',
  inApprovazione: 'In approvazione',
  approvata: 'Approvata',
  respinta: 'Respinta',
  inviata: 'Inviata',
  superata: 'Superata',
};

export interface Firma {
  da: string;
  il: string;
  nota?: string | null;
  motivo?: string | null;
}

export interface Revisione {
  _id: string;
  offertaId: string;
  numero: number;
  stato: StatoRevisione;
  gruppi: GruppoStima[];
  contingenzaPercento: number;
  condizioni: string | null;
  dataRiferimento: string | null;
  preparataDa: string | null;
  approvazione: Firma | null;
  rifiuto: Firma | null;
  inviataIl: string | null;
  versione: number;
  totali: TotaliStima;
  // Solo per chi vede gli euro:
  scontoPercento?: number;
  prezzoACorpoCentesimi?: number | null;
  sottoMargineMinimo?: boolean;
  margineMinimoPercento?: number;
}

export interface DatiRevisione {
  versione: number;
  gruppi?: GruppoStima[];
  contingenzaPercento?: number;
  scontoPercento?: number;
  prezzoACorpoCentesimi?: number | null;
  condizioni?: string | null;
}

export interface PermessiOfferta {
  modifica: boolean;
  stima: boolean;
  vedeEuro: boolean;
  cambiaResponsabile: boolean;
  /** PM del progetto nato dall'offerta: la legge per intero, senza modificarla (deciso il 09/12/2026). */
  pmProgetto: boolean;
}

export type Azione = 'inviaInApprovazione' | 'approva' | 'respingi' | 'segnaInviata' | 'nuovaRevisione' | 'vinta' | 'persa' | 'ritira' | 'creaProgetto';

export interface RevisioneInElenco {
  numero: number;
  stato: StatoRevisione;
  inviataIl: string | null;
  giorniConContingenza: number;
  prezzoCentesimi?: number | null;
  marginePercento?: number | null;
}

export interface DettaglioOfferta {
  offerta: Offerta;
  /** Progetto creato dall'offerta vinta (F4). */
  progetto: { _id: string; codice: string; titolo: string } | null;
  revisione: Revisione | null;
  revisioni: RevisioneInElenco[];
  permessi: PermessiOfferta;
  /** Azioni del ciclo di vita possibili ora per chi legge (F3). */
  azioni: Azione[];
  /** Perché manca un'azione attesa (es. la revisione che aspetta un PMSenior). */
  notaAzioni: string | null;
  motiviPerdita: string[];
}

export interface EsitoApprovazione {
  decisione: 'approva' | 'respingi';
  versione: number;
  nota?: string | null;
  motivo?: string;
}

export interface DatiEsito {
  stato: 'vinta' | 'persa' | 'ritirata';
  data?: string;
  motivo?: string;
  nota?: string | null;
}

/** "30/11/2026" da una data ISO; vuoto se manca. */
export const dataIt = (d: string | null | undefined) => (d ? d.slice(0, 10).split('-').reverse().join('/') : '');

/** Importi ("18.867,20 €") e giorni ("13,2") con il punto delle migliaia: gli stessi formati dei report. */
export { euro, gg as giorniTesto } from '../consuntivazione/report-testi';

/** Id nuovo per gruppi e voci creati nella pagina (24 cifre esadecimali, come gli ObjectId). */
export function nuovoId(): string {
  const tempo = Math.floor(Date.now() / 1000).toString(16).padStart(8, '0');
  let resto = '';
  for (let i = 0; i < 16; i++) resto += Math.floor(Math.random() * 16).toString(16);
  return tempo + resto;
}

// ---- Dall'offerta vinta al progetto (blocco F4) ----

export interface AnteprimaProgetto {
  offerta: { _id: string; numero: string; titolo: string; revisione: number };
  proposta: {
    codice: string;
    titolo: string;
    descrizione: string | null;
    clienteId: string;
    cliente: string | null;
    centroCostoId: string | null;
    pmRisorsaId: string | null;
    stime: { managerialeGiorni: number; managerialeCentesimi?: number };
  };
  pmPossibili: { risorsaId: string; nome: string; abilitazione: string }[];
}

export interface DatiProgettoDaOfferta {
  codice: string;
  titolo: string;
  descrizione: string | null;
  centroCostoId: string;
  pmRisorsaId: string;
}

export interface ProgettoCreato {
  progetto: { _id: string; codice: string; titolo: string };
  dettaglio: DettaglioOfferta;
}

// ---- Elenco filtrato e pipeline (blocco F5) ----

export interface FiltriElenco {
  stato?: string;
  cliente?: string;
  responsabile?: string;
  tipo?: string;
  da?: string;
  a?: string;
  testo?: string;
}

/** Pipeline; i campi di valore mancano a chi non vede gli importi di nessuna offerta. */
export interface Pipeline {
  perStato: { stato: StatoOfferta; numero: number; giorni: number; valoreCentesimi?: number }[];
  aperte: { numero: number; valoreCentesimi?: number };
  inScadenza: { _id: string; numero: string; titolo: string; stato: StatoOfferta; tipo: 'risposta' | 'validita'; data: string; traGiorni: number }[];
  successo: {
    vinte: number;
    perse: number;
    ritirate: number;
    valoreVinteCentesimi?: number;
    valorePerseCentesimi?: number;
    tassoNumeroPercento: number | null;
    tassoValorePercento?: number | null;
  };
  valoriCompleti: boolean;
}
