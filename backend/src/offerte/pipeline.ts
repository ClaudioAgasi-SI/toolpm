/**
 * Regole pure dell'elenco filtrato e della pipeline delle offerte (fase 5, blocco F5). Nessun accesso al
 * database; testate in pipeline.spec.ts.
 *
 * - Filtri: stato (anche più d'uno, o "aperte" / "chiuse"), cliente, responsabile, tipo, periodo sulla data
 *   dell'offerta (creazione), testo su numero e titolo.
 * - Pipeline sulle offerte filtrate: valore aperto per stato (bozza, in approvazione, approvata, inviata),
 *   offerte in scadenza (risposta da dare o validità che finisce nei prossimi giorni) e tasso di successo
 *   per numero e per valore (vinte su vinte + perse; le ritirate si contano a parte).
 * - Il valore è il prezzo dell'ultima revisione; un'offerta di cui chi legge non vede gli euro conta nei
 *   numeri ma non nei valori, e il riepilogo lo dice (valoriCompleti false).
 */
import { BadRequestException } from '@nestjs/common';
import mongoose from 'mongoose';
import { STATI_OFFERTA, type StatoOfferta, TIPI_OFFERTA } from './offerta.schema.js';

export const STATI_APERTI_PIPELINE: readonly StatoOfferta[] = ['bozza', 'inApprovazione', 'approvata', 'inviata'];
export const STATI_CHIUSI_PIPELINE: readonly StatoOfferta[] = ['vinta', 'persa', 'ritirata'];
/** Giorni di preavviso per le scadenze. */
export const GIORNI_PREAVVISO = 14;

export interface FiltriOfferte {
  stati?: StatoOfferta[];
  clienteId?: mongoose.Types.ObjectId;
  responsabileId?: mongoose.Types.ObjectId;
  tipo?: (typeof TIPI_OFFERTA)[number];
  da?: Date;
  a?: Date;
  testo?: string;
}

const giorno = (v: unknown, campo: string) => {
  if (v === undefined || v === null || v === '') return undefined;
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(`${v}T00:00:00Z`))) throw new BadRequestException(`${campo}: data AAAA-MM-GG`);
  return new Date(`${v}T00:00:00Z`);
};
const id = (v: unknown, campo: string) => {
  if (v === undefined || v === null || v === '') return undefined;
  if (typeof v !== 'string' || !mongoose.isValidObjectId(v)) throw new BadRequestException(`${campo}: identificativo non valido`);
  return new mongoose.Types.ObjectId(v);
};

/** Filtri dalla query string. `stato` accetta più valori separati da virgola, "aperte" e "chiuse". */
export function leggiFiltri(q: Record<string, unknown>): FiltriOfferte {
  const f: FiltriOfferte = {};
  if (typeof q.stato === 'string' && q.stato.trim()) {
    const stati = new Set<StatoOfferta>();
    for (const s of q.stato.split(',').map((x) => x.trim()).filter(Boolean)) {
      if (s === 'aperte') STATI_APERTI_PIPELINE.forEach((x) => stati.add(x));
      else if (s === 'chiuse') STATI_CHIUSI_PIPELINE.forEach((x) => stati.add(x));
      else if ((STATI_OFFERTA as readonly string[]).includes(s)) stati.add(s as StatoOfferta);
      else throw new BadRequestException(`stato: ${s} non esiste (${STATI_OFFERTA.join(', ')}, aperte, chiuse)`);
    }
    f.stati = [...stati];
  }
  f.clienteId = id(q.cliente, 'cliente');
  f.responsabileId = id(q.responsabile, 'responsabile');
  if (q.tipo !== undefined && q.tipo !== '') {
    if (!(TIPI_OFFERTA as readonly unknown[]).includes(q.tipo)) throw new BadRequestException(`tipo: uno tra ${TIPI_OFFERTA.join(', ')}`);
    f.tipo = q.tipo as FiltriOfferte['tipo'];
  }
  f.da = giorno(q.da, 'da');
  f.a = giorno(q.a, 'a');
  if (f.da && f.a && f.a < f.da) throw new BadRequestException('periodo: "a" non prima di "da"');
  if (typeof q.testo === 'string' && q.testo.trim()) f.testo = q.testo.trim().slice(0, 100);
  for (const k of Object.keys(f) as (keyof FiltriOfferte)[]) if (f[k] === undefined) delete f[k];
  return f;
}

/** Condizione MongoDB dei filtri (la visibilità si aggiunge a parte). Il periodo è sulla data di creazione. */
export function queryFiltri(f: FiltriOfferte): Record<string, unknown> {
  const q: Record<string, unknown> = {};
  if (f.stati?.length) q.stato = { $in: f.stati };
  if (f.clienteId) q.clienteId = f.clienteId;
  if (f.responsabileId) q['responsabile.utenteId'] = f.responsabileId;
  if (f.tipo) q.tipo = f.tipo;
  if (f.da || f.a) q.creatoIl = { ...(f.da ? { $gte: f.da } : {}), ...(f.a ? { $lt: new Date(f.a.getTime() + 86_400_000) } : {}) };
  if (f.testo) {
    const re = new RegExp(f.testo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    q.$and = [{ $or: [{ numero: re }, { titolo: re }] }];
  }
  return q;
}

/** Riga dell'elenco come la usa la pipeline. `prezzoCentesimi` manca se chi legge non vede gli euro. */
export interface RigaPipeline {
  _id: string;
  numero: string;
  titolo: string;
  stato: StatoOfferta;
  scadenzaRisposta: Date | null;
  fineValidita: Date | null;
  giorniConContingenza: number;
  prezzoCentesimi?: number | null;
}

export interface ScadenzaPipeline {
  _id: string;
  numero: string;
  titolo: string;
  stato: StatoOfferta;
  tipo: 'risposta' | 'validita';
  data: Date;
  /** Giorni che mancano (negativo = già passata). */
  traGiorni: number;
}

export interface RiepilogoPipeline {
  perStato: { stato: StatoOfferta; numero: number; giorni: number; valoreCentesimi: number }[];
  aperte: { numero: number; valoreCentesimi: number };
  inScadenza: ScadenzaPipeline[];
  successo: {
    vinte: number;
    perse: number;
    ritirate: number;
    valoreVinteCentesimi: number;
    valorePerseCentesimi: number;
    /** Vinte / (vinte + perse), una cifra decimale; null senza offerte chiuse vinte o perse. */
    tassoNumeroPercento: number | null;
    tassoValorePercento: number | null;
  };
  /** Falso se tra le offerte contate ce n'è qualcuna di cui chi legge non vede il valore. */
  valoriCompleti: boolean;
}

const percento = (parte: number, tutto: number) => (tutto > 0 ? Math.round((parte / tutto) * 1000) / 10 : null);
const traGiorni = (d: Date, oggi: Date) => Math.round((d.getTime() - oggi.getTime()) / 86_400_000);

/**
 * Riepilogo della pipeline. In scadenza: le offerte non ancora inviate con la risposta da dare entro
 * GIORNI_PREAVVISO (o già scaduta), e le inviate con la validità che finisce entro GIORNI_PREAVVISO (o già finita).
 */
export function riepilogoPipeline(righe: readonly RigaPipeline[], oggi: Date): RiepilogoPipeline {
  let valoriCompleti = true;
  const valore = (r: RigaPipeline) => {
    if (!('prezzoCentesimi' in r)) {
      valoriCompleti = false;
      return 0;
    }
    return r.prezzoCentesimi ?? 0;
  };
  const perStato = STATI_APERTI_PIPELINE.map((stato) => {
    const qui = righe.filter((r) => r.stato === stato);
    return {
      stato,
      numero: qui.length,
      giorni: Math.round(qui.reduce((t, r) => t + r.giorniConContingenza, 0) * 100) / 100,
      valoreCentesimi: qui.reduce((t, r) => t + valore(r), 0),
    };
  });
  const limite = oggi.getTime() + GIORNI_PREAVVISO * 86_400_000;
  const inScadenza: ScadenzaPipeline[] = [];
  for (const r of righe) {
    if (['bozza', 'inApprovazione', 'approvata'].includes(r.stato) && r.scadenzaRisposta && r.scadenzaRisposta.getTime() <= limite) {
      inScadenza.push({ _id: r._id, numero: r.numero, titolo: r.titolo, stato: r.stato, tipo: 'risposta', data: r.scadenzaRisposta, traGiorni: traGiorni(r.scadenzaRisposta, oggi) });
    }
    if (r.stato === 'inviata' && r.fineValidita && r.fineValidita.getTime() <= limite) {
      inScadenza.push({ _id: r._id, numero: r.numero, titolo: r.titolo, stato: r.stato, tipo: 'validita', data: r.fineValidita, traGiorni: traGiorni(r.fineValidita, oggi) });
    }
  }
  inScadenza.sort((x, y) => x.data.getTime() - y.data.getTime());
  const vinte = righe.filter((r) => r.stato === 'vinta');
  const perse = righe.filter((r) => r.stato === 'persa');
  const valoreVinte = vinte.reduce((t, r) => t + valore(r), 0);
  const valorePerse = perse.reduce((t, r) => t + valore(r), 0);
  return {
    perStato,
    aperte: { numero: perStato.reduce((t, s) => t + s.numero, 0), valoreCentesimi: perStato.reduce((t, s) => t + s.valoreCentesimi, 0) },
    inScadenza,
    successo: {
      vinte: vinte.length,
      perse: perse.length,
      ritirate: righe.filter((r) => r.stato === 'ritirata').length,
      valoreVinteCentesimi: valoreVinte,
      valorePerseCentesimi: valorePerse,
      tassoNumeroPercento: percento(vinte.length, vinte.length + perse.length),
      tassoValorePercento: valoriCompleti ? percento(valoreVinte, valoreVinte + valorePerse) : null,
    },
    valoriCompleti,
  };
}

/**
 * Pipeline per chi non vede gli importi di nessuna offerta (es. un TL): solo numeri e giorni, senza alcun campo
 * di valore, come le altre risposte delle offerte.
 */
export function pipelineSenzaValori(r: RiepilogoPipeline) {
  return {
    perStato: r.perStato.map(({ stato, numero, giorni }) => ({ stato, numero, giorni })),
    aperte: { numero: r.aperte.numero },
    inScadenza: r.inScadenza,
    successo: { vinte: r.successo.vinte, perse: r.successo.perse, ritirate: r.successo.ritirate, tassoNumeroPercento: r.successo.tassoNumeroPercento },
    valoriCompleti: false,
  };
}
