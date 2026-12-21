/**
 * Sezioni di ToolPM mostrate nel menu principale e nella home.
 * Per aggiungere una sezione: aggiungi qui la voce e la rotta in app.routes.ts.
 */
export interface Sezione {
  /** Percorso di primo livello, es. "pianificatore". */
  percorso: string;
  nome: string;
  descrizione: string;
}

export const SEZIONI: Sezione[] = [
  {
    percorso: 'pianificatore',
    nome: 'Pianificatore risorse',
    descrizione:
      'Allocazione delle persone sui progetti nel tempo, in base a skill tecniche, funzionali, di ambito e importanza strategica.',
  },
  {
    percorso: 'comuni',
    nome: 'Anagrafiche',
    descrizione:
      'Dati comuni a tutte le sezioni: progetti con attività e approvatori, risorse, clienti, centri di costo, ruoli e utenti.',
  },
  {
    percorso: 'consuntivazione',
    nome: 'Consuntivazione',
    descrizione:
      'Ore lavorate giorno per giorno su progetti e attività, tipologie di costo e tariffe, costo del personale per progetto.',
  },
  {
    percorso: 'offerte',
    nome: 'Offerte e preventivi',
    descrizione: 'Stima per ruolo, costo, prezzo e margine delle offerte ai clienti, approvazione, esito e progetto dall\'offerta vinta.',
  },
  {
    percorso: 'fatturazione',
    nome: 'Fatturazione e SAL',
    descrizione: 'Milestone di progetto, piano di fatturazione, rate da fatturare, ricavo maturato, SAL per il cliente e previsione del fatturato.',
  },
  // Richieste evolutive (fase 7, decisione 2): quattro sezioni, una per tipo, con dati e report comuni.
  {
    percorso: 'richieste/cr',
    nome: 'Change request',
    descrizione: 'Modifiche e funzioni nuove chieste dal cliente: stima, preventivo, approvazione e lavorazione come attività del progetto.',
  },
  {
    percorso: 'richieste/re',
    nome: 'Richieste evolutive',
    descrizione: 'Piccole modifiche lavorate senza preventivo, fatturate a consuntivo o scalate da un pacchetto di giornate.',
  },
  {
    percorso: 'richieste/bf',
    nome: 'Bug fixing',
    descrizione: 'Anomalie in garanzia di quanto già consegnato: si correggono senza fatturarle, con tempi e costi tracciati.',
  },
  {
    percorso: 'richieste/as',
    nome: 'Assistenza',
    descrizione: 'Ticket di assistenza con priorità e livelli di servizio in ore lavorative, avvisi quando sono in scadenza.',
  },
];
