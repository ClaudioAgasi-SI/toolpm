import { BadRequestException } from '@nestjs/common';
import mongoose from 'mongoose';
import { corpo, data, numero, objectId, presente, scelta, testo } from '../comuni/validazione.js';

/**
 * Regole pure delle richieste (fase 7, blocco H1): tipi, numerazione per tipo (decisione 1), lettura e controllo dei
 * dati in ingresso, filtri degli elenchi. Nessun accesso al database: si testano da sole (richiesta.spec.ts).
 */

export const TIPI = ['cr', 'evolutiva', 'bugFixing', 'assistenza'] as const;
export type TipoRichiesta = (typeof TIPI)[number];

/** Prefisso del numero per tipo: CR-2027-0001, RE-…, BF-…, AS-…. */
export const PREFISSI: Record<TipoRichiesta, string> = { cr: 'CR', evolutiva: 'RE', bugFixing: 'BF', assistenza: 'AS' };

/** Segmento dell'indirizzo delle quattro sezioni (/richieste/cr, /re, /bf, /as) → tipo. */
export const PERCORSI: Record<string, TipoRichiesta> = { cr: 'cr', re: 'evolutiva', bf: 'bugFixing', as: 'assistenza' };

export const STATI = [
  'nuova',
  'inStima',
  'inApprovazione',
  'preventivoInviato',
  'approvata',
  'rifiutata',
  'inLavorazione',
  'inAttesaCliente',
  'risolta',
  'chiusa',
  'annullata',
] as const;
export type StatoRichiesta = (typeof STATI)[number];

/** Stati finali: la richiesta non è più "aperta". */
export const STATI_FINALI: readonly StatoRichiesta[] = ['chiusa', 'annullata', 'rifiutata'];
export const STATI_APERTI: readonly StatoRichiesta[] = STATI.filter((s) => !STATI_FINALI.includes(s));

export const PRIORITA = ['bloccante', 'alta', 'media', 'bassa'] as const;
export type Priorita = (typeof PRIORITA)[number];

/** Origini scelte da chi registra; "esterna" è riservata alla futura integrazione con un sistema di ticketing. */
export const ORIGINI = ['mail', 'telefono', 'riunione', 'interna', 'esterna'] as const;
export const ORIGINI_MANUALI = ['mail', 'telefono', 'riunione', 'interna'] as const;
export type Origine = (typeof ORIGINI)[number];

export const MAX_LINK = 20;

/** Tipo dal parametro della query o del corpo: accetta sia il tipo (`bugFixing`) sia il percorso (`bf`). */
export function leggiTipo(valore: unknown, obbligatorio = false): TipoRichiesta | undefined {
  if (typeof valore === 'string' && valore in PERCORSI) return PERCORSI[valore];
  return scelta(valore, 'tipo', TIPI, obbligatorio);
}

/** "BF-2027-0003". */
export const numeroRichiesta = (tipo: TipoRichiesta, anno: number, progressivo: number) =>
  `${PREFISSI[tipo]}-${anno}-${String(progressivo).padStart(4, '0')}`;

/** Chiave del contatore nella collection "contatori": uno per tipo e anno. */
export const chiaveContatore = (tipo: TipoRichiesta, anno: number) => `richieste-${PREFISSI[tipo]}-${anno}`;

export interface LinkRichiesta {
  url: string;
  descrizione: string | null;
}

export interface DatiRichiesta {
  titolo?: string;
  descrizione?: string | null;
  priorita?: Priorita;
  richiedente?: { nome: string | null; contatto: string | null } | null;
  origine?: Origine;
  ricevutaIl?: Date;
  desiderataIl?: Date | null;
  link?: LinkRichiesta[];
}

function leggiLink(valore: unknown): LinkRichiesta[] {
  if (valore === null || valore === undefined) return [];
  if (!Array.isArray(valore)) throw new BadRequestException('link: deve essere un elenco');
  if (valore.length > MAX_LINK) throw new BadRequestException(`link: al massimo ${MAX_LINK}`);
  return valore.map((v, i) => {
    const c = corpo(v);
    const url = testo(c.url, `link ${i + 1}: indirizzo`, { obbligatorio: true, max: 1000 })!;
    // Solo indirizzi web o di file condivisi: niente javascript: e simili nei link della pagina (decisione 15).
    if (!/^(https?|file):\/\//i.test(url) && !url.startsWith('\\\\')) {
      throw new BadRequestException(`link ${i + 1}: indirizzo web (http, https), file:// o cartella di rete (\\\\server\\…)`);
    }
    return { url, descrizione: testo(c.descrizione, `link ${i + 1}: descrizione`, { max: 200 }) ?? null };
  });
}

/**
 * Dati di una richiesta dal corpo. Con `parziale` legge solo i campi presenti (modifica); altrimenti titolo,
 * priorità e origine sono obbligatori e la data di ricezione è di base oggi. Le date non possono essere future
 * (ricezione) né precedere la ricezione (data desiderata).
 */
export function leggiRichiesta(body: unknown, oggi: Date, parziale = false): DatiRichiesta {
  const c = corpo(body);
  const d: DatiRichiesta = {};
  const tocca = (campo: string) => !parziale || presente(c, campo);
  if (tocca('titolo')) d.titolo = testo(c.titolo, 'titolo', { obbligatorio: true, max: 200 });
  if (tocca('descrizione')) d.descrizione = testo(c.descrizione, 'descrizione', { max: 10_000 }) ?? null;
  if (tocca('priorita')) d.priorita = scelta(c.priorita, 'priorita', PRIORITA, true);
  if (tocca('origine')) d.origine = scelta(c.origine, 'origine', ORIGINI_MANUALI, true);
  if (tocca('richiedente')) {
    if (c.richiedente === null || c.richiedente === undefined) d.richiedente = null;
    else {
      const r = corpo(c.richiedente);
      const nome = testo(r.nome, 'richiedente: nome', { max: 120 }) ?? null;
      const contatto = testo(r.contatto, 'richiedente: contatto', { max: 200 }) ?? null;
      d.richiedente = nome || contatto ? { nome, contatto } : null;
    }
  }
  if (tocca('ricevutaIl')) {
    const oggiUtc = new Date(Date.UTC(oggi.getFullYear(), oggi.getMonth(), oggi.getDate()));
    d.ricevutaIl = data(c.ricevutaIl, 'ricevutaIl', parziale) ?? oggiUtc;
    if (d.ricevutaIl > oggiUtc) throw new BadRequestException('ricevutaIl: non può essere futura');
  }
  if (tocca('desiderataIl')) d.desiderataIl = data(c.desiderataIl, 'desiderataIl') ?? null;
  if (d.ricevutaIl && d.desiderataIl && d.desiderataIl < d.ricevutaIl) {
    throw new BadRequestException('desiderataIl: non può precedere la data di ricezione');
  }
  if (tocca('link')) d.link = leggiLink(c.link);
  return d;
}

/** Uno o più tipi separati da virgole (`bf,as` oppure `bugFixing,assistenza`): l'elenco unico (decisione 2). */
export function leggiTipi(valore: unknown): TipoRichiesta[] | undefined {
  if (valore === undefined || valore === null || valore === '') return undefined;
  if (typeof valore !== 'string') throw new BadRequestException('tipo: elenco separato da virgole');
  return [...new Set(valore.split(',').map((v) => leggiTipo(v.trim(), true)!))];
}

export interface FiltriRichieste {
  tipi?: TipoRichiesta[];
  stati?: StatoRichiesta[];
  progettoId?: mongoose.Types.ObjectId;
  clienteId?: mongoose.Types.ObjectId;
  priorita?: Priorita[];
  miePerAssegnazione?: boolean;
  testo?: string;
  da?: Date;
  a?: Date;
  pagina: number;
  perPagina: number;
}

const elenco = <T extends string>(valore: unknown, campo: string, ammessi: readonly T[]): T[] | undefined => {
  if (valore === undefined || valore === null || valore === '') return undefined;
  if (typeof valore !== 'string') throw new BadRequestException(`${campo}: elenco separato da virgole`);
  return valore.split(',').map((v) => scelta(v.trim(), campo, ammessi, true)!);
};

/**
 * Filtri dell'elenco unico (`GET /api/richieste?tipo=bf,as&stato=&progetto=&cliente=&priorita=&assegnate=mie&testo=&da=&a=&pagina=&perPagina=`).
 * `stato` = elenco di stati, oppure `aperte` o `chiuse` (finali: chiusa, annullata, rifiutata).
 */
export function leggiFiltri(q: Record<string, unknown>): FiltriRichieste {
  const f: FiltriRichieste = {
    pagina: numero(q.pagina === undefined ? undefined : Number(q.pagina), 'pagina', { min: 1, intero: true }) ?? 1,
    perPagina: numero(q.perPagina === undefined ? undefined : Number(q.perPagina), 'perPagina', { min: 1, max: 200, intero: true }) ?? 50,
  };
  f.tipi = leggiTipi(q.tipo);
  if (q.stato === 'aperte') f.stati = [...STATI_APERTI];
  else if (q.stato === 'chiuse') f.stati = [...STATI_FINALI];
  else f.stati = elenco(q.stato, 'stato', STATI);
  f.progettoId = objectId(q.progetto, 'progetto');
  f.clienteId = objectId(q.cliente, 'cliente');
  f.priorita = elenco(q.priorita, 'priorita', PRIORITA);
  if (q.assegnate !== undefined && q.assegnate !== '') {
    if (q.assegnate !== 'mie') throw new BadRequestException('assegnate: solo "mie"');
    f.miePerAssegnazione = true;
  }
  f.testo = testo(q.testo, 'testo', { max: 100 });
  f.da = data(q.da, 'da');
  f.a = data(q.a, 'a');
  if (f.da && f.a && f.a < f.da) throw new BadRequestException('a: non può precedere da');
  return f;
}

const escapeRegex = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Filtro Mongo dei campi dell'elenco (la visibilità la aggiunge il servizio). Il periodo è sulla data di ricezione. */
export function queryFiltri(f: FiltriRichieste, risorsaId?: string | null): Record<string, unknown> {
  const q: Record<string, unknown> = {};
  if (f.tipi) q.tipo = f.tipi.length === 1 ? f.tipi[0] : { $in: f.tipi };
  if (f.stati) q.stato = { $in: f.stati };
  if (f.progettoId) q.progettoId = f.progettoId;
  if (f.clienteId) q.clienteId = f.clienteId;
  if (f.priorita) q.priorita = { $in: f.priorita };
  if (f.miePerAssegnazione) q.assegnatariIds = risorsaId && mongoose.isValidObjectId(risorsaId) ? new mongoose.Types.ObjectId(risorsaId) : null;
  if (f.testo) {
    const r = new RegExp(escapeRegex(f.testo), 'i');
    q.$or = [{ numero: r }, { titolo: r }, { 'richiedente.nome': r }, { riferimentoEsterno: r }];
  }
  if (f.da || f.a) q.ricevutaIl = { ...(f.da ? { $gte: f.da } : {}), ...(f.a ? { $lte: f.a } : {}) };
  return q;
}

/** Ordine delle priorità, dalla più urgente: per ordinare gli elenchi. */
export const ORDINE_PRIORITA: Record<Priorita, number> = { bloccante: 0, alta: 1, media: 2, bassa: 3 };
