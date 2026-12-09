/**
 * Regole pure del passaggio dall'offerta vinta al progetto (fase 5, blocco F4; analisi, "Dall'offerta vinta al
 * progetto"). Nessun accesso al database; testate in progetto-da-offerta.spec.ts.
 *
 * - Codice del progetto proposto: codice del cliente + anno e progressivo dell'offerta (PORT-2026-0001).
 * - Nessuna attività: i gruppi della stima raccolgono le figure da impiegare, non le attività del progetto, che
 *   definisce il PM dopo l'analisi (deciso il 09/12/2026; prima: un'attività per gruppo). Da approfondire: attività
 *   indicate già in offerta, anche secondo il tipo (a corpo, a consuntivo, pacchetto).
 * - Stime manageriali: giorni con contingenza e costo stimato dell'ultima revisione inviata. Il prezzo resta
 *   sull'offerta; la stima definitiva resta vuota.
 */
import type { TotaliStima } from './calcoli.js';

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

/** Stime manageriali del progetto dai totali della revisione inviata. */
export function stimeManageriali(totali: Pick<TotaliStima, 'giorniConContingenza' | 'costoCentesimi'>) {
  return {
    managerialeGiorni: totali.giorniConContingenza,
    ...(totali.costoCentesimi == null ? {} : { managerialeCentesimi: totali.costoCentesimi }),
  };
}

function pulisci(t: string, max: number) {
  return t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '')
    .slice(0, max);
}
