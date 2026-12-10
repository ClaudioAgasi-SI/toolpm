import { BadRequestException } from '@nestjs/common';
import type mongoose from 'mongoose';
import { corpo, data, elencoObjectId, presente, testo } from '../../comuni/validazione.js';

/**
 * Regole pure delle milestone di progetto (fase 6, blocco G1; decisioni 13 e 15 dell'analisi).
 * Le milestone di progetto (sviluppi, rilasci, consegne) sono separate dalle rate di fatturazione: finiscono nel SAL
 * e, solo se una rata è legata a loro (G3), la rendono da fatturare quando sono raggiunte.
 */

export const STATI_MILESTONE = ['pianificata', 'raggiunta', 'annullata'] as const;
export type StatoMilestone = (typeof STATI_MILESTONE)[number];

export interface DatiMilestone {
  nome: string;
  descrizione: string | null;
  attivitaIds: mongoose.Types.ObjectId[];
  dataPrevista: Date;
}

export interface MilestoneDoc extends DatiMilestone {
  _id: mongoose.Types.ObjectId;
  progettoId: mongoose.Types.ObjectId;
  numero: number;
  dataEffettiva: Date | null;
  stato: StatoMilestone;
  annullamento?: { da: string; il: Date; motivo?: string | null } | null;
  versione: number;
}

/**
 * Legge i dati di una milestone dal corpo della richiesta. Con `parziale` (modifica) ogni campo è facoltativo
 * e si restituiscono solo quelli presenti; nella creazione nome e data prevista sono obbligatori.
 */
export function leggiMilestone(body: unknown, parziale = false): Partial<DatiMilestone> {
  const c = corpo(body);
  const d: Partial<DatiMilestone> = {};
  if (!parziale || presente(c, 'nome')) d.nome = testo(c.nome, 'nome', { obbligatorio: true, max: 120 })!;
  if (!parziale || presente(c, 'descrizione')) d.descrizione = testo(c.descrizione, 'descrizione', { max: 2000 }) ?? null;
  if (!parziale || presente(c, 'attivitaIds')) d.attivitaIds = c.attivitaIds == null ? [] : elencoObjectId(c.attivitaIds, 'attivitaIds');
  if (!parziale || presente(c, 'dataPrevista')) d.dataPrevista = data(c.dataPrevista, 'dataPrevista', true)!;
  return d;
}

/** Inizio del giorno (UTC) di una data: le date delle milestone sono giorni, senza ora. */
export const giorno = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

/** In ritardo: ancora pianificata e con la data prevista già passata (oggi non conta come ritardo). */
export function inRitardo(m: Pick<MilestoneDoc, 'stato' | 'dataPrevista'>, oggi: Date): boolean {
  return m.stato === 'pianificata' && giorno(m.dataPrevista).getTime() < giorno(oggi).getTime();
}

/** Giorni di ritardo (pianificata, data passata) o di anticipo/ritardo della consegna (raggiunta); null altrimenti. */
export function scostamentoGiorni(m: Pick<MilestoneDoc, 'stato' | 'dataPrevista' | 'dataEffettiva'>, oggi: Date): number | null {
  const giorni = (a: Date, b: Date) => Math.round((giorno(a).getTime() - giorno(b).getTime()) / 86_400_000);
  if (m.stato === 'raggiunta' && m.dataEffettiva) return giorni(m.dataEffettiva, m.dataPrevista);
  if (inRitardo(m, oggi)) return giorni(oggi, m.dataPrevista);
  return null;
}

/** La data effettiva della consegna: di solito oggi, mai nel futuro. */
export function leggiDataEffettiva(body: unknown, oggi: Date): Date {
  const c = corpo(body);
  const d = data(c.dataEffettiva, 'dataEffettiva') ?? giorno(oggi);
  if (giorno(d).getTime() > giorno(oggi).getTime()) throw new BadRequestException('dataEffettiva: una milestone non si segna raggiunta nel futuro');
  return d;
}

/** Azioni possibili su una milestone nel suo stato (per chi la gestisce). */
export function azioniMilestone(stato: StatoMilestone): ('modifica' | 'raggiunta' | 'annulla' | 'ripristina')[] {
  return stato === 'pianificata' ? ['modifica', 'raggiunta', 'annulla'] : ['ripristina'];
}

/** Ordine di presentazione: per data prevista, poi per numero. */
export function ordinaMilestone<T extends Pick<MilestoneDoc, 'dataPrevista' | 'numero'>>(elenco: T[]): T[] {
  return [...elenco].sort((a, b) => a.dataPrevista.getTime() - b.dataPrevista.getTime() || a.numero - b.numero);
}
