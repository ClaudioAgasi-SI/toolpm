/**
 * Regole pure del passaggio dall'offerta vinta al progetto (fase 5, blocco F4; analisi, "Dall'offerta vinta al
 * progetto"). Nessun accesso al database; testate in progetto-da-offerta.spec.ts.
 *
 * - Codice del progetto proposto: codice del cliente + anno e progressivo dell'offerta (PORT-2026-0001).
 * - Un'attività per gruppo di stima, con la stima in giorni del gruppo (con contingenza); codice dal nome.
 * - Stime manageriali: giorni con contingenza e costo stimato dell'ultima revisione inviata. Il prezzo resta
 *   sull'offerta; la stima definitiva resta vuota.
 */
import { BadRequestException } from '@nestjs/common';
import { codice as leggiCodice, testo } from '../comuni/validazione.js';
import type { TotaliStima } from './calcoli.js';
import type { GruppoStimaDoc } from './offerta.schema.js';

export interface AttivitaProposta {
  codice: string;
  descrizione: string;
  stimaGiorni: number;
}

/** "PORT" + "OFF-2026-0001" → "PORT-2026-0001"; senza cliente "OFF-2026-0001". */
export function codiceProposto(codiceCliente: string | null | undefined, numeroOfferta: string): string {
  const coda = numeroOfferta.replace(/^OFF-/, '');
  const base = codiceCliente ? `${pulisci(codiceCliente, 20)}-${coda}` : numeroOfferta;
  return base.slice(0, 40);
}

/** Codice libero accanto a quelli già usati: "X", poi "X-2", "X-3"… */
export function codiceLibero(proposto: string, usati: ReadonlySet<string>): string {
  if (!usati.has(proposto)) return proposto;
  for (let i = 2; ; i++) {
    const c = `${proposto.slice(0, 40 - String(i).length - 1)}-${i}`;
    if (!usati.has(c)) return c;
  }
}

/**
 * Attività proposte: una per gruppo, nell'ordine della stima. Codice dal nome del gruppo (lettere e cifre in
 * maiuscolo, senza accenti, al massimo 20 caratteri; "A1", "A2"… se il nome non ne ha o si ripete).
 */
export function attivitaProposte(gruppi: readonly Pick<GruppoStimaDoc, 'nome'>[], totali: Pick<TotaliStima, 'perGruppo'>): AttivitaProposta[] {
  const usati = new Set<string>();
  return gruppi.map((g, i) => {
    let c = pulisci(g.nome, 20).toUpperCase();
    if (!c || usati.has(c)) c = `A${i + 1}`;
    while (usati.has(c)) c = `${c}-${i + 1}`;
    usati.add(c);
    return { codice: c, descrizione: g.nome, stimaGiorni: totali.perGruppo[i]?.giorniConContingenza ?? 0 };
  });
}

/** Stime manageriali del progetto dai totali della revisione inviata. */
export function stimeManageriali(totali: Pick<TotaliStima, 'giorniConContingenza' | 'costoCentesimi'>) {
  return {
    managerialeGiorni: totali.giorniConContingenza,
    ...(totali.costoCentesimi == null ? {} : { managerialeCentesimi: totali.costoCentesimi }),
  };
}

/**
 * Attività corrette in anteprima: stesse attività (una per gruppo, stesso ordine) con codice e descrizione
 * eventualmente cambiati; codici validi e diversi tra loro. Le stime restano quelle dell'offerta.
 */
export function leggiAttivita(valore: unknown, proposte: readonly AttivitaProposta[]): AttivitaProposta[] {
  if (valore === undefined) return [...proposte];
  if (!Array.isArray(valore) || valore.length !== proposte.length) {
    throw new BadRequestException(`attivita: servono ${proposte.length} attività, una per gruppo della stima`);
  }
  const usati = new Set<string>();
  return valore.map((v: unknown, i) => {
    const a = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
    const c = leggiCodice(a.codice, `attivita[${i}].codice`);
    if (usati.has(c.toLowerCase())) throw new BadRequestException(`attivita[${i}].codice: ${c} è già usato da un'altra attività`);
    usati.add(c.toLowerCase());
    return { codice: c, descrizione: testo(a.descrizione, `attivita[${i}].descrizione`, { obbligatorio: true, max: 500 })!, stimaGiorni: proposte[i].stimaGiorni };
  });
}

function pulisci(t: string, max: number) {
  return t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '')
    .slice(0, max);
}
