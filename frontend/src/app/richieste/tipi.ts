/** Tipi di richiesta (fase 7): uno per sezione, con il prefisso del numero (decisione 1) e il percorso nel menu. */
export type TipoRichiesta = 'cr' | 'evolutiva' | 'bugFixing' | 'assistenza';

export interface InfoTipo {
  tipo: TipoRichiesta;
  /** Segmento dell'indirizzo sotto /richieste. */
  percorso: 'cr' | 're' | 'bf' | 'as';
  prefisso: 'CR' | 'RE' | 'BF' | 'AS';
  nome: string;
  descrizione: string;
}

export const TIPI: readonly InfoTipo[] = [
  {
    tipo: 'cr',
    percorso: 'cr',
    prefisso: 'CR',
    nome: 'Change request',
    descrizione:
      'Modifiche e funzioni nuove: si stimano con lo strumento delle offerte, il preventivo va al cliente e, approvato, la richiesta diventa un\'attività del progetto.',
  },
  {
    tipo: 'evolutiva',
    percorso: 're',
    prefisso: 'RE',
    nome: 'Richieste evolutive',
    descrizione: 'Piccole modifiche lavorate subito, senza preventivo; si fatturano a consuntivo o scalando un pacchetto di giornate.',
  },
  {
    tipo: 'bugFixing',
    percorso: 'bf',
    prefisso: 'BF',
    nome: 'Bug fixing',
    descrizione: 'Anomalie in garanzia: si correggono senza fatturarle; giornate e costo restano visibili.',
  },
  {
    tipo: 'assistenza',
    percorso: 'as',
    prefisso: 'AS',
    nome: 'Assistenza',
    descrizione:
      'Ticket con priorità e tempi massimi di presa in carico e di risoluzione in ore lavorative; quelli in scadenza o fuori tempo sono segnalati.',
  },
];

export const infoDaPercorso = (percorso: string | undefined): InfoTipo => TIPI.find((t) => t.percorso === percorso) ?? TIPI[0];
