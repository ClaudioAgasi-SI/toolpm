/**
 * Regole pure del ciclo di vita di un'offerta (fase 5, blocco F3): azioni possibili, controlli per l'invio in
 * approvazione, fotografia delle tariffe, scadenza della validità, controllo dell'esito. Nessun accesso al
 * database; testate in ciclo.spec.ts.
 *
 *   Bozza ─invia─► In approvazione ─approva─► Approvata ─al cliente─► Inviata ─► Vinta / Persa
 *     ▲                 │ respinge (motivo)                              │
 *     └─────────────────┘◄──────────── nuova revisione ──────────────────┘
 *   Da ogni stato aperto: Ritirata. Vinta ─crea─► progetto In valutazione (una volta sola, F4).
 */
import mongoose from 'mongoose';
import { BadRequestException } from '@nestjs/common';
import { modificaOfferta, type OffertaPerPermessi, puoApprovareRevisione, type Soggetto } from '../permessi/regole.js';
import type { TotaliStima } from './calcoli.js';
import type { FonteVendita } from './listino/risoluzione-listino.js';
import type { StatoOfferta, StatoRevisione, TariffaFotografata } from './offerta.schema.js';

export const AZIONI = ['inviaInApprovazione', 'approva', 'respingi', 'segnaInviata', 'nuovaRevisione', 'vinta', 'persa', 'ritira', 'creaProgetto'] as const;
export type Azione = (typeof AZIONI)[number];

export const STATI_APERTI: readonly StatoOfferta[] = ['bozza', 'inApprovazione', 'approvata', 'inviata'];

export interface OffertaPerCiclo extends OffertaPerPermessi {
  stato: StatoOfferta;
  progettoId?: unknown;
}
export interface RevisionePerCiclo {
  stato: StatoRevisione;
  preparataDa?: string | null;
}

/**
 * Azioni che il soggetto può fare adesso sull'offerta, nell'ordine in cui le mostra la barra di stato.
 * Responsabile e PMSenior (modificaOfferta) guidano l'offerta; approva o respinge un PMSenior, anche se ha
 * preparato lui la revisione.
 */
export function azioniPossibili(s: Soggetto, o: OffertaPerCiclo, rev: RevisionePerCiclo | null): Azione[] {
  const guida = modificaOfferta(s, o);
  const azioni: Azione[] = [];
  if (o.stato === 'bozza' && rev?.stato === 'bozza' && guida) azioni.push('inviaInApprovazione');
  if (o.stato === 'inApprovazione' && rev?.stato === 'inApprovazione' && puoApprovareRevisione(s, rev)) azioni.push('approva', 'respingi');
  if (o.stato === 'approvata' && rev?.stato === 'approvata' && guida) azioni.push('segnaInviata');
  if (o.stato === 'inviata' && guida) azioni.push('nuovaRevisione', 'vinta', 'persa');
  if (STATI_APERTI.includes(o.stato) && guida) azioni.push('ritira');
  // F4: l'offerta vinta crea il progetto, una volta sola.
  if (o.stato === 'vinta' && !o.progettoId && guida) azioni.push('creaProgetto');
  return azioni;
}

/** Chi non può approvare vede che la revisione aspetta un PMSenior (null se non serve dirlo). */
export function notaApprovazione(s: Soggetto, o: OffertaPerCiclo, rev: RevisionePerCiclo | null): string | null {
  if (o.stato !== 'inApprovazione' || rev?.stato !== 'inApprovazione') return null;
  return s.abilitazione === 'PMSenior' ? null : 'In attesa dell\'approvazione di un PMSenior.';
}

/**
 * Controlli per l'invio in approvazione (tabella del ciclo di vita dell'analisi): stima non vuota, ogni ruolo
 * con tariffa di costo e, a consuntivo o a pacchetto, di vendita; prezzo presente (a corpo quello deciso).
 * Restituisce i problemi da mostrare; nessuno = si può inviare.
 */
export function controlliInvio(
  tipo: 'corpo' | 'consuntivo' | 'pacchetto',
  totali: TotaliStima,
  prezzoACorpoCentesimi: number | null | undefined,
  nomeRuolo: (id: string) => string,
): string[] {
  const problemi: string[] = [];
  if (totali.giorni <= 0) problemi.push('La stima è vuota: servono giorni su almeno una voce.');
  if (totali.ruoliSenzaCosto.length) problemi.push(`Manca la tariffa di costo per: ${totali.ruoliSenzaCosto.map(nomeRuolo).join(', ')}.`);
  if (tipo !== 'corpo' && totali.ruoliSenzaVendita.length) problemi.push(`Manca la tariffa di vendita per: ${totali.ruoliSenzaVendita.map(nomeRuolo).join(', ')}.`);
  if (tipo === 'corpo' && (prezzoACorpoCentesimi == null || prezzoACorpoCentesimi <= 0)) problemi.push('Manca il prezzo a corpo.');
  else if (tipo !== 'corpo' && !totali.ruoliSenzaVendita.length && (totali.prezzoCentesimi == null || totali.prezzoCentesimi <= 0)) problemi.push('Il prezzo non è calcolabile.');
  return problemi;
}

/** Tariffe da fotografare sulla revisione all'invio in approvazione, una per ruolo della stima. */
export function fotografiaTariffe(totali: TotaliStima, fonti: ReadonlyMap<string, { fonteVendita: FonteVendita | null }>): TariffaFotografata[] {
  return totali.perRuolo.map((r) => ({
    ruoloId: new mongoose.Types.ObjectId(r.ruoloId),
    costoCentesimiGiorno: r.costoCentesimiGiorno,
    venditaCentesimiGiorno: r.venditaCentesimiGiorno,
    fonteVendita: fonti.get(r.ruoloId)?.fonteVendita ?? null,
  }));
}

/** Ultimo giorno di validità di un'offerta inviata (inviataIl + validità − 1), null se non si sa. */
export function fineValidita(o: { inviataIl?: Date | null; validitaGiorni?: number | null }): Date | null {
  if (!o.inviataIl || !o.validitaGiorni) return null;
  return new Date(o.inviataIl.getTime() + (o.validitaGiorni - 1) * 86_400_000);
}

/** Inviata e oltre la validità senza esito: l'elenco la segnala, ma resta inviata finché qualcuno non decide. */
export function scaduta(o: { stato: StatoOfferta; inviataIl?: Date | null; validitaGiorni?: number | null }, oggi: Date): boolean {
  const fine = fineValidita(o);
  return o.stato === 'inviata' && fine !== null && fine.getTime() < oggi.getTime();
}

export interface EsitoLetto {
  stato: 'vinta' | 'persa' | 'ritirata';
  motivo: string | null;
  nota: string | null;
}

/** Esito dal corpo della richiesta: persa vuole un motivo dell'elenco dei parametri. */
export function leggiEsito(c: Record<string, unknown>, statoOfferta: StatoOfferta, motiviPerdita: readonly string[]): EsitoLetto {
  const stato = c.stato;
  if (stato !== 'vinta' && stato !== 'persa' && stato !== 'ritirata') throw new BadRequestException('stato: vinta, persa o ritirata');
  if ((stato === 'vinta' || stato === 'persa') && statoOfferta !== 'inviata') throw new BadRequestException(`Un'offerta si segna ${stato} solo dopo l'invio al cliente`);
  if (stato === 'ritirata' && !STATI_APERTI.includes(statoOfferta)) throw new BadRequestException('Si ritira solo un\'offerta ancora aperta');
  const nota = typeof c.nota === 'string' && c.nota.trim() ? c.nota.trim().slice(0, 2000) : null;
  let motivo: string | null = null;
  if (stato === 'persa') {
    motivo = typeof c.motivo === 'string' ? c.motivo : '';
    if (!motiviPerdita.includes(motivo)) throw new BadRequestException(`motivo: uno tra ${motiviPerdita.join(', ')}`);
  }
  return { stato, motivo, nota };
}
