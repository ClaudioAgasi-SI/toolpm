import { BadRequestException } from '@nestjs/common';
import { euro, type Modalita } from '../piani/piano.js';

/**
 * Regole pure del ricavo maturato (fase 6, blocco G4; analisi "Calcoli", decisioni 2, 4, 5, 6, 10).
 * - A corpo: M = P × a(D), con a(D) la percentuale di completamento del progetto alla data (storico avanzamenti).
 * - A consuntivo: M = Σ per ruolo giornate approvate × tariffa (dell'accordo, altrimenti listino alla data − sconto).
 * - Pacchetto: M = min(giornate consumate, acquistate) × valore / giornate acquistate; quelle oltre si segnalano.
 * - Canone: M = Σ per periodo importo × giorni trascorsi / giorni del periodo (le rate tolte non maturano).
 * - Da emettere = max(M − F, 0); anticipato = max(F − M, 0), con F il fatturato fino alla data.
 * Importi in centesimi, un arrotondamento per riga.
 */

type Id = { toString(): string } | string;
const GIORNO = 86_400_000;
const giornoUTC = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());

// ---- Mesi ----

/** Legge un mese AAAA-MM (400 altrimenti). */
export function leggiMese(x: unknown, nome = 'mese'): string {
  if (typeof x !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(x)) throw new BadRequestException(`${nome}: nel formato AAAA-MM`);
  return x;
}

export const primoDelMese = (mese: string) => new Date(Date.UTC(Number(mese.slice(0, 4)), Number(mese.slice(5, 7)) - 1, 1));
export const fineDelMese = (mese: string) => new Date(Date.UTC(Number(mese.slice(0, 4)), Number(mese.slice(5, 7)), 0));
/** Mese di una data (UTC) come AAAA-MM. */
export const meseDiData = (d: Date) => d.toISOString().slice(0, 7);
/** "202611" (mese dei Periodi) → "2026-11". */
export const daMesePeriodo = (m: string) => `${m.slice(0, 4)}-${m.slice(4, 6)}`;

export function nomeDelMese(mese: string): string {
  return primoDelMese(mese).toLocaleDateString('it-IT', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/**
 * Data del calcolo per un mese: la fine del mese, o oggi se il mese è in corso (i mesi aperti si calcolano al
 * momento). Un mese futuro non si calcola.
 */
export function dataDelCalcolo(mese: string, oggi: Date): Date {
  const corrente = meseDiData(oggi);
  if (mese > corrente) throw new BadRequestException('mese: il ricavo maturato non si calcola per un mese futuro');
  return mese === corrente ? new Date(giornoUTC(oggi)) : fineDelMese(mese);
}

// ---- Avanzamento (decisione 2) ----

export interface CambioAvanzamento {
  il: Date;
  valorePrecedente: number;
  valoreNuovo: number;
}

/**
 * Percentuale di completamento alla fine del giorno `d`: l'ultimo cambio fino a quel giorno; se tutti i cambi sono
 * successivi, il valore che c'era prima del primo; senza cambi, il valore attuale. Con la data dell'ultimo cambio.
 */
export function avanzamentoAllaData(corrente: number, cambi: readonly CambioAvanzamento[], d: Date): { percentuale: number; il: Date | null } {
  const fine = giornoUTC(d) + GIORNO;
  const ordinati = [...cambi].sort((a, b) => a.il.getTime() - b.il.getTime());
  let ultimo: CambioAvanzamento | null = null;
  for (const c of ordinati) if (c.il.getTime() < fine) ultimo = c;
  if (ultimo) return { percentuale: ultimo.valoreNuovo, il: ultimo.il };
  if (ordinati.length) return { percentuale: ordinati[0].valorePrecedente, il: null };
  return { percentuale: corrente, il: null };
}

export const maturatoCorpo = (valoreCentesimi: number, percentuale: number) => Math.round((valoreCentesimi * percentuale) / 100);

// ---- Consuntivo (decisioni 4 e 5) ----

/** Tariffa giornaliera di un ruolo: quella dell'accordo; altrimenti il listino alla data del lavoro meno lo sconto. */
export function tariffaDelRuolo(
  accordo: { tariffe: readonly { ruoloId: Id; centesimiGiorno: number }[]; scontoPercento: number | null },
  ruoloId: Id | null,
  listinoCentesimiGiorno: number | null,
): number | null {
  if (ruoloId == null) return null;
  const t = accordo.tariffe.find((x) => String(x.ruoloId) === String(ruoloId));
  if (t) return t.centesimiGiorno;
  if (listinoCentesimiGiorno == null) return null;
  return Math.round(listinoCentesimiGiorno * (1 - (accordo.scontoPercento ?? 0) / 100));
}

/** Ore approvate già attribuite a un ruolo e valorizzate con la tariffa del giorno del lavoro. */
export interface OraValorizzata {
  ruoloId: string | null;
  attivitaId: string | null;
  minuti: number;
  tariffaCentesimiGiorno: number | null;
}

export interface DettaglioRuolo {
  ruoloId: string | null;
  giornate: number;
  centesimiGiorno: number | null;
  /** null se il ruolo non ha tariffa: le giornate non sono valorizzate (si segnala). */
  importoCentesimi: number | null;
}

/** Giornate dalle ore: minuti / 60 / ore del giorno, a quattro decimali. */
export const giornateDaMinuti = (minuti: number, oreGiorno: number) => Math.round((minuti / 60 / oreGiorno) * 10_000) / 10_000;

/** Dettaglio per ruolo (e tariffa, se è cambiata nel periodo): giornate, tariffa, importo arrotondato per riga. */
export function dettaglioConsuntivo(ore: readonly OraValorizzata[], oreGiorno: number): DettaglioRuolo[] {
  const gruppi = new Map<string, { ruoloId: string | null; tariffa: number | null; minuti: number }>();
  for (const o of ore) {
    const k = `${o.ruoloId ?? '-'}|${o.tariffaCentesimiGiorno ?? '-'}`;
    const g = gruppi.get(k) ?? { ruoloId: o.ruoloId, tariffa: o.tariffaCentesimiGiorno, minuti: 0 };
    g.minuti += o.minuti;
    gruppi.set(k, g);
  }
  return [...gruppi.values()]
    .map((g) => ({
      ruoloId: g.ruoloId,
      giornate: giornateDaMinuti(g.minuti, oreGiorno),
      centesimiGiorno: g.tariffa,
      importoCentesimi: g.tariffa == null ? null : Math.round((g.minuti / 60 / oreGiorno) * g.tariffa),
    }))
    .sort((a, b) => String(a.ruoloId ?? '~').localeCompare(String(b.ruoloId ?? '~')) || (a.centesimiGiorno ?? 0) - (b.centesimiGiorno ?? 0));
}

export const totaleDettaglio = (d: readonly DettaglioRuolo[]) => d.reduce((t, r) => t + (r.importoCentesimi ?? 0), 0);
export const giornateDettaglio = (d: readonly DettaglioRuolo[]) => Math.round(d.reduce((t, r) => t + r.giornate, 0) * 10_000) / 10_000;

// ---- Pacchetto (decisione 6) ----

export interface ConsumoPacchetto {
  importoCentesimi: number;
  consumate: number;
  acquistate: number;
  residue: number;
  oltre: number;
  consumoPercento: number;
}

export function maturatoPacchetto(valoreCentesimi: number, acquistate: number, consumate: number): ConsumoPacchetto {
  const usate = Math.min(consumate, acquistate);
  return {
    importoCentesimi: acquistate > 0 ? Math.round((valoreCentesimi * usate) / acquistate) : 0,
    consumate,
    acquistate,
    residue: Math.max(Math.round((acquistate - consumate) * 10_000) / 10_000, 0),
    oltre: Math.max(Math.round((consumate - acquistate) * 10_000) / 10_000, 0),
    consumoPercento: acquistate > 0 ? Math.round((consumate / acquistate) * 1000) / 10 : 0,
  };
}

// ---- Canone ----

/** Pro rata temporis: per ogni periodo i giorni trascorsi fino a `d` compreso sui giorni del periodo. */
export function maturatoCanone(periodi: readonly { dal: Date; al: Date; importoCentesimi: number }[], d: Date): number {
  const fino = giornoUTC(d);
  let totale = 0;
  for (const p of periodi) {
    const dal = giornoUTC(p.dal);
    const al = giornoUTC(p.al);
    if (fino < dal) continue;
    const giorni = (al - dal) / GIORNO + 1;
    const trascorsi = Math.min((fino - dal) / GIORNO + 1, giorni);
    totale += trascorsi === giorni ? p.importoCentesimi : Math.round((p.importoCentesimi * trascorsi) / giorni);
  }
  return totale;
}

// ---- Confronto con il fatturato ----

export interface RataPerFatturato {
  stato: string;
  fattura?: { data: Date; importoCentesimi: number } | null;
}

/** Fatturato fino alla data compresa: rate fatturate con la data della fattura non successiva. */
export function fatturatoAl(rate: readonly RataPerFatturato[], d: Date): number {
  const fino = giornoUTC(d);
  return rate.reduce((t, r) => t + (r.stato === 'fatturata' && r.fattura && giornoUTC(r.fattura.data) <= fino ? r.fattura.importoCentesimi : 0), 0);
}

export function confronto(maturato: number, fatturato: number) {
  return { daEmettereCentesimi: Math.max(maturato - fatturato, 0), anticipatoCentesimi: Math.max(fatturato - maturato, 0) };
}

// ---- Avvisi ----

export interface DatiAvvisi {
  modalita: Modalita;
  /** Corpo: data dell'ultimo cambio di avanzamento (null se mai cambiato) e giorni oltre i quali è "fermo". */
  avanzamentoIl?: Date | null;
  avanzamentoVecchioGiorni?: number;
  /** Consuntivo: ruoli con giornate senza tariffa (nomi), tetti. */
  ruoliSenzaTariffa?: string[];
  giornate?: number;
  tettoGiornate?: number | null;
  maturatoCentesimi?: number;
  tettoCentesimi?: number | null;
  /** Pacchetto. */
  pacchetto?: ConsumoPacchetto;
  sogliaPacchettoPercento?: number;
  /** Più accordi a ore senza attività: le stesse ore contano per tutti. */
  oreCondivise?: boolean;
}

const it = (n: number) => n.toLocaleString('it-IT', { maximumFractionDigits: 2 });
const dataIt = (d: Date) => d.toLocaleDateString('it-IT', { timeZone: 'UTC' });

/** Segnalazioni di un accordo alla data `d` (testi per la pagina e per il file). */
export function avvisi(x: DatiAvvisi, d: Date): string[] {
  const out: string[] = [];
  if (x.modalita === 'corpo' && x.avanzamentoVecchioGiorni) {
    if (!x.avanzamentoIl) out.push('Avanzamento del progetto mai aggiornato');
    else if ((giornoUTC(d) - giornoUTC(x.avanzamentoIl)) / GIORNO > x.avanzamentoVecchioGiorni) out.push(`Avanzamento fermo dal ${dataIt(x.avanzamentoIl)}`);
  }
  for (const r of x.ruoliSenzaTariffa ?? []) out.push(`${r}: giornate senza tariffa di vendita, non valorizzate`);
  if (x.tettoGiornate && (x.giornate ?? 0) > x.tettoGiornate) out.push(`Superato il tetto di ${it(x.tettoGiornate)} giornate (${it(x.giornate ?? 0)})`);
  if (x.tettoCentesimi && (x.maturatoCentesimi ?? 0) > x.tettoCentesimi) {
    out.push(`Superato il tetto di ${euro(x.tettoCentesimi)} (${euro(x.maturatoCentesimi ?? 0)})`);
  }
  if (x.pacchetto) {
    const p = x.pacchetto;
    if (p.oltre > 0) out.push(`${it(p.oltre)} giornate oltre il pacchetto: non si fatturano da sole (aggiungi un pacchetto o un accordo a consuntivo)`);
    else if (x.sogliaPacchettoPercento && p.consumoPercento >= x.sogliaPacchettoPercento) out.push(`Pacchetto consumato al ${it(p.consumoPercento)}%`);
  }
  if (x.oreCondivise) out.push('Le ore del progetto contano per più accordi: indica le attività di ciascuno');
  return out;
}
