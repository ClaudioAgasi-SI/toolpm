import { NOMI_STATO, type StatoRiga } from './modelli';
import { scriviOre } from './ore';

/** Nomi delle operazioni dello storico, come li leggono le persone. */
export const NOMI_OPERAZIONE: Record<string, string> = {
  invio: 'Inviata',
  ritiro: 'Invio ritirato',
  viaLibera: 'Via libera del TL',
  approvazione: 'Approvata',
  rifiuto: 'Respinta',
  correzione: 'Corretta dopo il rifiuto',
  cancellazione: 'Cancellata',
  ricalcolo: 'Costo ricalcolato',
  chiusura: 'Mese chiuso',
  riapertura: 'Mese riaperto',
  creazione: 'Creazione',
  modifica: 'Modifica',
  stato: 'Cambio di stato',
  approvatori: 'Approvatori',
  assegnazioni: 'Risorse assegnate',
  // Offerte (fase 5)
  'stato: inApprovazione': 'Offerta in approvazione',
  'stato: bozza': 'Offerta tornata in bozza',
  'stato: approvata': 'Offerta approvata',
  'stato: inviata': 'Offerta inviata',
  'stato: vinta': 'Offerta vinta',
  'stato: persa': 'Offerta persa',
  'stato: ritirata': 'Offerta ritirata',
  progetto: 'Progetto creato dall\'offerta',
  // Fatturazione (fase 6): milestone di progetto, piani e rate
  'stato: raggiunta': 'Milestone raggiunta',
  'stato: annullata': 'Annullata',
  'stato: pianificata': 'Riportata a pianificata',
  'stato: confermato': 'Piano confermato',
  'stato: prevista': 'Riportata a prevista',
  'stato: daFatturare': 'Rata da fatturare',
  'stato: fatturata': 'Rata fatturata',
  storno: 'Fattura stornata',
  eliminazione: 'Eliminazione',
  // SAL per il cliente (fase 6, G5)
  'stato: inviato': 'SAL inviato al cliente',
  'stato: approvato': 'SAL approvato dal cliente',
  'stato: contestato': 'SAL contestato dal cliente',
  // Richieste (fase 7, H2)
  'richiesta: avviaStima': 'Stima avviata',
  'richiesta: prendiInCarico': 'Presa in carico',
  'richiesta: attesaCliente': 'In attesa del cliente',
  'richiesta: ripresa': 'Ripresa',
  'richiesta: risolta': 'Risolta',
  'richiesta: riapri': 'Riaperta',
  'richiesta: chiudi': 'Chiusa',
  'richiesta: annulla': 'Annullata',
  'richiesta: lavorazione': 'Risorse e stima',
};

/** Nomi delle collection dello storico. */
export const NOMI_COLLEZIONE: Record<string, string> = {
  consuntivi: 'Consuntivo',
  periodi: 'Mese',
  progetti: 'Progetto',
  attivita: 'Attività',
  tipologie_costo: 'Tipologia di costo',
  tariffe_standard: 'Tariffa standard',
  tariffe_personalizzate: 'Tariffa personalizzata',
  listino_vendita: 'Tariffa di vendita',
  offerte: 'Offerta',
  offerte_revisioni: 'Stima dell\'offerta',
  milestone_progetto: 'Milestone di progetto',
  piani_fatturazione: 'Piano di fatturazione',
  rate_fatturazione: 'Rata di fatturazione',
  sal: 'SAL per il cliente',
  richieste: 'Richiesta',
};

/** Stati delle offerte che non hanno un nome tra quelli delle righe di consuntivo. */
const STATI_OFFERTA: Record<string, string> = {
  inApprovazione: 'In approvazione',
  vinta: 'Vinta',
  persa: 'Persa',
  ritirata: 'Ritirata',
  pianificata: 'Pianificata',
  raggiunta: 'Raggiunta',
  annullata: 'Annullata',
  bozza: 'In bozza',
  confermato: 'Confermato',
  prevista: 'Prevista',
  // Richieste (fase 7)
  nuova: 'Nuova',
  inStima: 'In stima',
  inLavorazione: 'In lavorazione',
  inAttesaCliente: 'In attesa del cliente',
  risolta: 'Risolta',
  chiusa: 'Chiusa',
};

/** Tipi delle richieste (fase 7). */
const TIPI_RICHIESTA: Record<string, string> = {
  cr: 'Change request',
  evolutiva: 'Richiesta evolutiva',
  bugFixing: 'Bug fixing',
  assistenza: 'Assistenza',
};

/** Campi in euro (centesimi) e in percentuale. */
const IN_EURO = new Set(['costo', 'prezzoCentesimi', 'prezzoACorpoCentesimi']);
const IN_PERCENTO = new Set(['contingenzaPercento', 'scontoPercento', 'marginePercento']);

const NOMI_CAMPO: Record<string, string> = {
  minuti: 'ore',
  stato: 'stato',
  nota: 'nota',
  tipologiaCodice: 'tipologia',
  centesimiOra: 'tariffa',
  centesimiGiorno: 'tariffa',
  costo: 'costo',
  validoDal: 'dal',
  validoAl: 'al',
  descrizione: 'descrizione',
  titolo: 'titolo',
  risorseAssegnateIds: 'risorse assegnate',
  approvatori: 'approvatori',
  rifiuto: 'rifiuto',
  giorni: 'giorni',
  gruppi: 'gruppi',
  contingenzaPercento: 'contingenza',
  scontoPercento: 'sconto',
  prezzoACorpoCentesimi: 'prezzo a corpo',
  prezzoCentesimi: 'prezzo',
  marginePercento: 'margine',
  condizioni: 'condizioni',
  motivo: 'motivo',
  revisione: 'revisione',
  copiaDi: 'copia della revisione',
  inviataIl: 'inviata il',
  numero: 'numero',
  tipo: 'tipo',
  codice: 'codice',
  data: 'data',
  dataPrevista: 'data prevista',
  dataEffettiva: 'data effettiva',
  attivitaIds: 'attività',
  accordi: 'accordi',
  // Richieste (fase 7)
  priorita: 'priorità',
  richiedente: 'richiedente',
  origine: 'origine',
  ricevutaIl: 'ricevuta il',
  desiderataIl: 'desiderata per il',
  link: 'link',
  progetto: 'progetto',
  assegnatariIds: 'risorse assegnate',
  stimaGiorni: 'stima (gg)',
  previstaIl: 'prevista per il',
  richiesta: 'richiesta',
};

const NASCOSTI = new Set(['_id', 'tariffaId', 'progettoId', 'attivitaId', 'fonte', 'ruoloId', 'risorsaId', 'tipologiaId', 'clienteId']);

/** Un valore dello storico in breve. */
export function valore(campo: string, v: unknown): string {
  if (v === null || v === undefined || v === '') return '—';
  if (campo === 'minuti' && typeof v === 'number') return scriviOre(v) || '0:00';
  if (IN_PERCENTO.has(campo) && typeof v === 'number') return `${v.toLocaleString('it-IT')}%`;
  if ((campo === 'centesimiOra' || campo === 'centesimiGiorno' || IN_EURO.has(campo)) && typeof v === 'number') {
    const unita = campo === 'centesimiOra' ? '/h' : campo === 'centesimiGiorno' ? '/gg' : '';
    return `${(v / 100).toLocaleString('it-IT', { minimumFractionDigits: 2 })} €${unita}`;
  }
  if (campo === 'stato' && typeof v === 'string' && v in NOMI_STATO) return NOMI_STATO[v as StatoRiga];
  if (campo === 'stato' && typeof v === 'string' && v in STATI_OFFERTA) return STATI_OFFERTA[v];
  if (campo === 'tipo' && typeof v === 'string' && v in TIPI_RICHIESTA) return TIPI_RICHIESTA[v];
  if (campo === 'richiedente' && typeof v === 'object') {
    const r = v as { nome?: string | null; contatto?: string | null };
    return [r.nome, r.contatto].filter(Boolean).join(', ') || '—';
  }
  if (campo === 'rifiuto' && typeof v === 'object') return `“${(v as { motivazione?: string }).motivazione ?? ''}”`;
  if (Array.isArray(v)) return `${v.length} ${v.length === 1 ? 'elemento' : 'elementi'}`;
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)) return new Date(v).toLocaleDateString('it-IT');
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v as string | number | boolean);
}

/** "ore: 8:00 → 6:00; nota: — → …": i campi di prima e dopo in breve. */
export function descriviModifica(prima: unknown, dopo: unknown): string {
  const p = (prima && typeof prima === 'object' && !Array.isArray(prima) ? prima : {}) as Record<string, unknown>;
  const d = (dopo && typeof dopo === 'object' && !Array.isArray(dopo) ? dopo : {}) as Record<string, unknown>;
  const campi = [...new Set([...Object.keys(p), ...Object.keys(d)])].filter((c) => !NASCOSTI.has(c));
  return campi
    .map((c) => {
      const nome = NOMI_CAMPO[c] ?? c;
      if (!(c in p)) return `${nome}: ${valore(c, d[c])}`;
      if (!(c in d)) return `${nome}: ${valore(c, p[c])}`;
      if (JSON.stringify(p[c] ?? null) === JSON.stringify(d[c] ?? null)) return '';
      return `${nome}: ${valore(c, p[c])} → ${valore(c, d[c])}`;
    })
    .filter(Boolean)
    .join('; ');
}

export const quando = (il: string) =>
  new Date(il).toLocaleString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
