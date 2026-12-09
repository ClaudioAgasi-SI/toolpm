/**
 * Contenuti delle esportazioni delle offerte (fase 5, blocco F5), costruiti da funzioni pure:
 * - elenco delle offerte (Excel e CSV, con il motore dei report della Consuntivazione);
 * - stima di una revisione (Excel): costi, prezzi e margini solo se la revisione arriva con gli euro;
 * - documento d'offerta per il cliente (Word): solo campi ammessi, mai costi né margini.
 * Testate in esportazioni-offerte.spec.ts.
 */
import type { Colonna, Esportazione, Foglio, Valore } from '../consuntivazione/report/esporta.js';
import type { TotaliStima } from './calcoli.js';
import type { StatoOfferta } from './offerta.schema.js';

const STATI: Record<string, string> = {
  bozza: 'Bozza',
  inApprovazione: 'In approvazione',
  approvata: 'Approvata',
  inviata: 'Inviata',
  vinta: 'Vinta',
  persa: 'Persa',
  ritirata: 'Ritirata',
  superata: 'Superata',
  respinta: 'Respinta',
};
const TIPI: Record<string, string> = { corpo: 'A corpo', consuntivo: 'A consuntivo', pacchetto: 'Pacchetto di giornate' };
export const nomeStato = (s: string) => STATI[s] ?? s;
export const nomeTipo = (t: string) => TIPI[t] ?? t;
const euro = (c: number | null | undefined) => (c == null ? null : c / 100);
/** "01/12/2026": sempre due cifre, indipendente dalla lingua del server. */
const dataIt = (d: Date) => d.toISOString().slice(0, 10).split('-').reverse().join('/');

// ---- Elenco ----

export interface RigaElenco {
  numero: string;
  cliente: string;
  titolo: string;
  tipo: string;
  stato: StatoOfferta;
  responsabile: string;
  creatoIl: Date | null;
  scadenzaRisposta: Date | null;
  inviataIl: Date | null;
  fineValidita: Date | null;
  scaduta: boolean;
  esito: string;
  giorniConContingenza: number;
  /** Assenti se chi scarica non vede gli euro di quell'offerta. */
  prezzoCentesimi?: number | null;
  marginePercento?: number | null;
}

/** Elenco delle offerte; le colonne di prezzo e margine ci sono solo se chi scarica vede gli euro di almeno un'offerta. */
export function esportazioneElenco(righe: readonly RigaElenco[], note: string[]): Esportazione {
  const conEuro = righe.some((r) => 'prezzoCentesimi' in r);
  const colonne: Colonna[] = [
    { titolo: 'Numero', tipo: 'testo', larghezza: 15 },
    { titolo: 'Cliente', tipo: 'testo' },
    { titolo: 'Titolo', tipo: 'testo', larghezza: 40 },
    { titolo: 'Tipo', tipo: 'testo', larghezza: 20 },
    { titolo: 'Stato', tipo: 'testo', larghezza: 16 },
    { titolo: 'Responsabile', tipo: 'testo', larghezza: 22 },
    { titolo: 'Creata il', tipo: 'data', larghezza: 12 },
    { titolo: 'Scadenza risposta', tipo: 'data', larghezza: 12 },
    { titolo: 'Inviata il', tipo: 'data', larghezza: 12 },
    { titolo: 'Valida fino al', tipo: 'data', larghezza: 12 },
    { titolo: 'Esito', tipo: 'testo', larghezza: 30 },
    { titolo: 'Giorni', tipo: 'giorni', larghezza: 10 },
    ...(conEuro ? [{ titolo: 'Prezzo', tipo: 'euro', larghezza: 14 } as Colonna, { titolo: 'Margine %', tipo: 'numero', larghezza: 10 } as Colonna] : []),
  ];
  const foglio: Foglio = {
    nome: 'Offerte',
    colonne,
    righe: righe.map((r) => [
      r.numero,
      r.cliente,
      r.titolo,
      nomeTipo(r.tipo),
      nomeStato(r.stato) + (r.scaduta ? ' (scaduta)' : ''),
      r.responsabile,
      r.creatoIl,
      r.scadenzaRisposta,
      r.inviataIl,
      r.fineValidita,
      r.esito,
      r.giorniConContingenza,
      ...(conEuro ? [euro(r.prezzoCentesimi), r.marginePercento ?? null] : []),
    ]),
  };
  return { titolo: 'ToolPM — Offerte', base: 'offerte', note, fogli: [foglio] };
}

// ---- Stima di una revisione ----

/** Revisione come la dà vistaRevisione: gli importi ci sono solo per chi vede gli euro. */
export interface RevisionePerEsportazione {
  numero: number;
  stato: string;
  contingenzaPercento: number;
  dataRiferimento: Date | null;
  gruppi: { nome: string; voci: { ruoloId: string; giorni: number; descrizione: string | null }[] }[];
  totali: Partial<Omit<TotaliStima, 'perRuolo'>> & Pick<TotaliStima, 'giorni' | 'giorniConContingenza'> & { perRuolo: Partial<TotaliStima['perRuolo'][number]>[] };
  condizioni?: string | null;
  scontoPercento?: number;
  prezzoACorpoCentesimi?: number | null;
}

export interface OffertaPerEsportazione {
  numero: string;
  titolo: string;
  tipo: string;
  cliente: string;
  descrizione: string | null;
  validitaGiorni: number | null;
  inviataIl: Date | null;
}

const dueDecimali = (n: number) => Math.round(n * 100) / 100;

/** Stima in Excel: voci, totali per ruolo e (a chi vede gli euro) riepilogo di costo, prezzo e margine. */
export function esportazioneStima(o: OffertaPerEsportazione, rev: RevisionePerEsportazione, nomeRuolo: (id: string) => string): Esportazione {
  const euroVisibili = 'costoCentesimi' in rev.totali;
  const fattore = 1 + rev.contingenzaPercento / 100;
  const perRuolo = new Map(rev.totali.perRuolo.map((r) => [r.ruoloId!, r]));
  const voci: Foglio = {
    nome: 'Stima',
    colonne: [
      { titolo: 'Gruppo', tipo: 'testo', larghezza: 24 },
      { titolo: 'Ruolo', tipo: 'testo', larghezza: 30 },
      { titolo: 'Descrizione', tipo: 'testo', larghezza: 36 },
      { titolo: 'Giorni', tipo: 'giorni', larghezza: 10 },
      { titolo: 'Con contingenza', tipo: 'giorni', larghezza: 14 },
      ...(euroVisibili
        ? [
            { titolo: 'Costo/gg', tipo: 'euro', larghezza: 12 } as Colonna,
            { titolo: 'Costo', tipo: 'euro', larghezza: 14 } as Colonna,
            { titolo: 'Vendita/gg', tipo: 'euro', larghezza: 12 } as Colonna,
            { titolo: 'Prezzo da listino', tipo: 'euro', larghezza: 16 } as Colonna,
          ]
        : []),
    ],
    righe: rev.gruppi.flatMap((g) =>
      g.voci.map((v): Valore[] => {
        const conC = dueDecimali(v.giorni * fattore);
        const r = perRuolo.get(v.ruoloId);
        return [
          g.nome,
          nomeRuolo(v.ruoloId),
          v.descrizione ?? '',
          v.giorni,
          conC,
          ...(euroVisibili
            ? [
                euro(r?.costoCentesimiGiorno),
                r?.costoCentesimiGiorno == null ? null : euro(Math.round(conC * r.costoCentesimiGiorno)),
                euro(r?.venditaCentesimiGiorno),
                r?.venditaCentesimiGiorno == null ? null : euro(Math.round(conC * r.venditaCentesimiGiorno)),
              ]
            : []),
        ];
      }),
    ),
    totale: ['Totale', '', '', rev.totali.giorni, rev.totali.giorniConContingenza, ...(euroVisibili ? [null, euro(rev.totali.costoCentesimi), null, euro(rev.totali.prezzoListinoCentesimi)] : [])],
  };
  const ruoli: Foglio = {
    nome: 'Per ruolo',
    colonne: [
      { titolo: 'Ruolo', tipo: 'testo', larghezza: 30 },
      { titolo: 'Giorni', tipo: 'giorni', larghezza: 10 },
      { titolo: 'Con contingenza', tipo: 'giorni', larghezza: 14 },
      ...(euroVisibili
        ? [
            { titolo: 'Costo/gg', tipo: 'euro', larghezza: 12 } as Colonna,
            { titolo: 'Costo', tipo: 'euro', larghezza: 14 } as Colonna,
            { titolo: 'Vendita/gg', tipo: 'euro', larghezza: 12 } as Colonna,
            { titolo: 'Prezzo da listino', tipo: 'euro', larghezza: 16 } as Colonna,
          ]
        : []),
    ],
    righe: rev.totali.perRuolo.map((r) => [
      nomeRuolo(r.ruoloId!),
      r.giorni ?? 0,
      r.giorniConContingenza ?? 0,
      ...(euroVisibili ? [euro(r.costoCentesimiGiorno), euro(r.costoCentesimi), euro(r.venditaCentesimiGiorno), euro(r.prezzoListinoCentesimi)] : []),
    ]),
  };
  const fogli = [voci, ruoli];
  if (euroVisibili) {
    const t = rev.totali;
    fogli.push({
      nome: 'Prezzo e margine',
      colonne: [
        { titolo: 'Voce', tipo: 'testo', larghezza: 30 },
        { titolo: 'Valore', tipo: 'numero', larghezza: 16 },
      ],
      righe: [
        ['Costo stimato (€)', euro(t.costoCentesimi)],
        ['Prezzo da listino (€)', euro(t.prezzoListinoCentesimi)],
        ['Sconto (%)', rev.scontoPercento ?? 0],
        ['Prezzo calcolato (€)', euro(t.prezzoCalcolatoCentesimi)],
        ...(o.tipo === 'corpo' ? [['Prezzo a corpo (€)', euro(rev.prezzoACorpoCentesimi)] as Valore[]] : []),
        ["Prezzo dell'offerta (€)", euro(t.prezzoCentesimi)],
        ['Margine (€)', euro(t.margineCentesimi)],
        ['Margine (%)', t.marginePercento ?? null],
      ],
    });
  }
  return {
    titolo: `ToolPM — Stima dell'offerta ${o.numero}, revisione ${rev.numero}`,
    base: `stima-${o.numero}-rev${rev.numero}`,
    note: [
      `${o.titolo} · ${o.cliente} · ${nomeTipo(o.tipo)}`,
      `Revisione ${rev.numero} (${nomeStato(rev.stato).toLowerCase()}) · contingenza ${String(rev.contingenzaPercento).replace('.', ',')}%`,
      euroVisibili
        ? rev.dataRiferimento
          ? `Tariffe del ${dataIt(rev.dataRiferimento)}, fotografate all'invio in approvazione`
          : 'Tariffe valide alla data di estrazione'
        : 'Solo giorni: costi, prezzi e margini non sono visibili a chi ha scaricato il file',
    ],
    fogli,
  };
}

// ---- Documento d'offerta per il cliente ----

export interface Tabella {
  intestazione: string[];
  righe: string[][];
  /** Colonne allineate a destra (numeri). */
  destra: number[];
  totale?: string[];
}

export interface Sezione {
  titolo: string;
  paragrafi: string[];
  tabella?: Tabella;
  dopo?: string[];
}

export interface DocumentoOfferta {
  titolo: string;
  intestazione: string[];
  sezioni: Sezione[];
  piede: string;
}

const ggTesto = (g: number) => g.toLocaleString('it-IT', { maximumFractionDigits: 2 });

/** Migliaia con il punto anche sotto i 10.000 (Intl in italiano non lo mette per 4 cifre). */
export function importo(c: number): string {
  const [intero, dec] = (Math.abs(c) / 100).toFixed(2).split('.');
  return `${c < 0 ? '-' : ''}${intero.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${dec} €`;
}

/**
 * Documento d'offerta dalla revisione (approvata o inviata) vista da chi ha gli euro. Usa solo: numero, titolo,
 * cliente, descrizione, tipo, giorni per gruppo e per ruolo con la contingenza, tariffe di vendita scontate,
 * prezzo, condizioni e validità. Costi e margini non entrano mai.
 */
export function documentoOfferta(o: OffertaPerEsportazione, rev: RevisionePerEsportazione, nomeRuolo: (id: string) => string, oggi: Date): DocumentoOfferta {
  const t = rev.totali;
  const sconto = rev.scontoPercento ?? 0;
  const tariffa = (vendita: number | null | undefined) => (vendita == null ? null : Math.round(vendita * (1 - sconto / 100)));
  const prezzo = t.prezzoCentesimi ?? null;
  const data = o.inviataIl ?? oggi;

  const stima: Sezione = {
    titolo: "Stima dell'impegno",
    paragrafi: ['Giornate di lavoro stimate per ciascuna parte del lavoro.'],
    tabella: {
      intestazione: ['Parte del lavoro', 'Giornate'],
      righe: rev.gruppi.map((g, i) => [g.nome, ggTesto(t.perGruppo?.[i]?.giorniConContingenza ?? 0)]),
      destra: [1],
      totale: ['Totale', ggTesto(t.giorniConContingenza)],
    },
  };

  const ruoli = t.perRuolo.map((r) => ({ nome: nomeRuolo(r.ruoloId!), giorni: r.giorniConContingenza ?? 0, tariffa: tariffa(r.venditaCentesimiGiorno) }));
  let economiche: Sezione;
  if (o.tipo === 'corpo') {
    economiche = {
      titolo: 'Condizioni economiche',
      paragrafi: [`Per le attività descritte proponiamo un prezzo complessivo a corpo di ${prezzo == null ? '—' : importo(prezzo)}, IVA esclusa.`],
    };
  } else if (o.tipo === 'consuntivo') {
    economiche = {
      titolo: 'Condizioni economiche',
      paragrafi: ['Le attività sono fatturate a consuntivo, sulle giornate effettivamente svolte, alle tariffe giornaliere seguenti (IVA esclusa).'],
      tabella: {
        intestazione: ['Figura professionale', 'Tariffa giornaliera', 'Giornate stimate'],
        righe: ruoli.map((r) => [r.nome, r.tariffa == null ? '—' : importo(r.tariffa), ggTesto(r.giorni)]),
        destra: [1, 2],
      },
      dopo: [`Importo complessivo stimato: ${prezzo == null ? '—' : importo(prezzo)}, IVA esclusa.`],
    };
  } else {
    economiche = {
      titolo: 'Condizioni economiche',
      paragrafi: ['Pacchetto di giornate per figura professionale, da utilizzare su richiesta (IVA esclusa).'],
      tabella: {
        intestazione: ['Figura professionale', 'Giornate', 'Tariffa giornaliera'],
        righe: ruoli.map((r) => [r.nome, ggTesto(r.giorni), r.tariffa == null ? '—' : importo(r.tariffa)]),
        destra: [1, 2],
      },
      dopo: [`Prezzo del pacchetto: ${prezzo == null ? '—' : importo(prezzo)}, IVA esclusa.`],
    };
  }

  const sezioni: Sezione[] = [
    { titolo: 'Oggetto e perimetro', paragrafi: (o.descrizione?.trim() || o.titolo).split(/\n+/).map((p) => p.trim()).filter(Boolean) },
    stima,
    economiche,
  ];
  const condizioni = rev.condizioni;
  if (condizioni?.trim()) sezioni.push({ titolo: 'Condizioni', paragrafi: condizioni.split(/\n+/).map((p) => p.trim()).filter(Boolean) });
  if (o.validitaGiorni) sezioni.push({ titolo: 'Validità', paragrafi: [`La presente offerta è valida ${o.validitaGiorni} giorni dalla data di invio.`] });

  return {
    titolo: `Offerta ${o.numero}`,
    intestazione: [`Spett.le ${o.cliente}`, `Data: ${dataIt(data)}`, `Oggetto: ${o.titolo}`, `Revisione ${rev.numero}`],
    sezioni,
    piede: `${o.numero} · revisione ${rev.numero}`,
  };
}
