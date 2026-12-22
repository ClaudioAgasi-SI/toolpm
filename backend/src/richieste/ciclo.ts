import { BadRequestException, ConflictException } from '@nestjs/common';
import type mongoose from 'mongoose';
import { corpo, data, elencoObjectId, numero, presente, testo } from '../comuni/validazione.js';
import type { StatoRichiesta, TipoRichiesta } from './richiesta.js';

/**
 * Ciclo di vita delle richieste (fase 7, blocchi H2 e H3): passaggi di stato per tipo, chi li fa, motivi e dati
 * della presa in carico. Puro: si testa da solo (ciclo.spec.ts). Le CR passano da stima e preventivo:
 * in stima → (in approvazione, sotto il margine minimo) → preventivo inviato → approvata o rifiutata.
 */

export const AZIONI = [
  'avviaStima',
  'inviaPreventivo',
  'approvaStima',
  'respingiStima',
  'accettata',
  'rifiutata',
  'riapriStima',
  'prendiInCarico',
  'attesaCliente',
  'ripresa',
  'risolta',
  'riapri',
  'chiudi',
  'annulla',
] as const;
export type Azione = (typeof AZIONI)[number];

/**
 * Chi fa il passaggio: `gestisce` = TL, PM del progetto e PMSenior; `chiude` = PM del progetto e PMSenior;
 * `pmSenior` = solo PMSenior; `preventivo` = PM del progetto, PMSenior e commerciale del cliente.
 */
type Chi = 'gestisce' | 'chiude' | 'pmSenior' | 'preventivo';

export interface PermessiCiclo {
  gestisce: boolean;
  chiude: boolean;
  pmSenior?: boolean;
  preventivo?: boolean;
}

interface Passaggio {
  da: readonly StatoRichiesta[];
  a: StatoRichiesta;
  /** Tipi per cui vale; assente = tutti. */
  tipi?: readonly TipoRichiesta[];
  /** Di base `gestisce`. */
  chi?: Chi;
  motivo: 'obbligatorio' | 'facoltativo' | 'no';
}

const NON_FINALI: readonly StatoRichiesta[] = ['nuova', 'inStima', 'inApprovazione', 'preventivoInviato', 'approvata', 'inLavorazione', 'inAttesaCliente', 'risolta'];

export const PASSAGGI: Record<Azione, Passaggio> = {
  // Solo le CR passano dalla stima; RE, BF e AS si prendono in carico subito.
  avviaStima: { da: ['nuova'], a: 'inStima', tipi: ['cr'], motivo: 'no' },
  // Il PM manda il preventivo; sotto il margine minimo va prima a un PMSenior (decisione 5): lo stato di arrivo
  // lo decide il servizio (in approvazione oppure preventivo inviato).
  inviaPreventivo: { da: ['inStima'], a: 'preventivoInviato', tipi: ['cr'], chi: 'chiude', motivo: 'facoltativo' },
  approvaStima: { da: ['inApprovazione'], a: 'preventivoInviato', tipi: ['cr'], chi: 'pmSenior', motivo: 'obbligatorio' },
  respingiStima: { da: ['inApprovazione'], a: 'inStima', tipi: ['cr'], chi: 'pmSenior', motivo: 'obbligatorio' },
  // Esito del cliente.
  accettata: { da: ['preventivoInviato'], a: 'approvata', tipi: ['cr'], chi: 'preventivo', motivo: 'facoltativo' },
  rifiutata: { da: ['preventivoInviato'], a: 'rifiutata', tipi: ['cr'], chi: 'preventivo', motivo: 'obbligatorio' },
  // Il cliente chiede modifiche o ha rifiutato: si corregge la stima e si rimanda; la versione precedente resta.
  riapriStima: { da: ['preventivoInviato', 'rifiutata'], a: 'inStima', tipi: ['cr'], chi: 'chiude', motivo: 'obbligatorio' },
  prendiInCarico: { da: ['nuova', 'approvata'], a: 'inLavorazione', motivo: 'no' },
  attesaCliente: { da: ['inLavorazione'], a: 'inAttesaCliente', tipi: ['assistenza'], motivo: 'facoltativo' },
  ripresa: { da: ['inAttesaCliente'], a: 'inLavorazione', tipi: ['assistenza'], motivo: 'no' },
  risolta: { da: ['inLavorazione'], a: 'risolta', motivo: 'facoltativo' },
  // Il cliente segnala che non va: si riapre la stessa richiesta (analisi, "Regole comuni").
  riapri: { da: ['risolta'], a: 'inLavorazione', motivo: 'obbligatorio' },
  chiudi: { da: ['risolta'], a: 'chiusa', chi: 'chiude', motivo: 'facoltativo' },
  annulla: { da: NON_FINALI, a: 'annullata', motivo: 'obbligatorio' },
};

/** Nome del passaggio, per i messaggi e lo Storico. */
export const NOMI_AZIONE: Record<Azione, string> = {
  avviaStima: 'Avvia la stima',
  inviaPreventivo: 'Invia il preventivo',
  approvaStima: 'Approva il preventivo',
  respingiStima: 'Respingi il preventivo',
  accettata: 'Approvata dal cliente',
  rifiutata: 'Rifiutata dal cliente',
  riapriStima: 'Riapri la stima',
  prendiInCarico: 'Prendi in carico',
  attesaCliente: 'In attesa del cliente',
  ripresa: 'Riprendi',
  risolta: 'Segna risolta',
  riapri: 'Riapri',
  chiudi: 'Chiudi',
  annulla: 'Annulla',
};

/** La CR approvata si prende in carico solo dopo l'approvazione del cliente; le altre dalla registrazione. */
function ammessa(azione: Azione, tipo: TipoRichiesta, stato: StatoRichiesta): boolean {
  const p = PASSAGGI[azione];
  if (p.tipi && !p.tipi.includes(tipo)) return false;
  if (azione === 'prendiInCarico') return tipo === 'cr' ? stato === 'approvata' : stato === 'nuova';
  return p.da.includes(stato);
}

/** Passaggi che chi legge può fare ora, nell'ordine in cui li mostra la pagina. */
export function azioniPossibili(tipo: TipoRichiesta, stato: StatoRichiesta, permessi: PermessiCiclo): Azione[] {
  return AZIONI.filter((a) => ammessa(a, tipo, stato) && Boolean(permessi[PASSAGGI[a].chi ?? 'gestisce']));
}

/** Tutti i permessi: per sapere se un passaggio è possibile dallo stato, prima di guardare chi lo chiede. */
export const TUTTI_I_PERMESSI: PermessiCiclo = { gestisce: true, chiude: true, pmSenior: true, preventivo: true };

/** Controlla il passaggio (409 se non è ammesso dallo stato attuale) e legge il motivo. */
export function controllaPassaggio(azione: Azione, tipo: TipoRichiesta, stato: StatoRichiesta, body: unknown): { a: StatoRichiesta; motivo: string | null } {
  if (!ammessa(azione, tipo, stato)) {
    throw new ConflictException(`${NOMI_AZIONE[azione]}: non possibile da questo stato (${stato})`);
  }
  const p = PASSAGGI[azione];
  const c = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  const motivo = p.motivo === 'no' ? null : (testo(c.motivo, 'motivo', { obbligatorio: p.motivo === 'obbligatorio', max: 1000 }) ?? null);
  return { a: p.a, motivo };
}

export function leggiAzione(valore: string): Azione {
  if (!(AZIONI as readonly string[]).includes(valore)) throw new BadRequestException(`azione: valori ammessi ${AZIONI.join(', ')}`);
  return valore as Azione;
}

export interface DatiLavorazione {
  assegnatariIds?: mongoose.Types.ObjectId[];
  stimaGiorni?: number | null;
  previstaIl?: Date | null;
}

/**
 * Dati della lavorazione: risorse assegnate (almeno una alla presa in carico), stima in giornate (a mezze giornate)
 * e data prevista di consegna. Con `parziale` legge solo i campi presenti.
 */
export function leggiLavorazione(body: unknown, parziale: boolean): DatiLavorazione {
  const c = corpo(body);
  const d: DatiLavorazione = {};
  if (!parziale || presente(c, 'assegnatariIds')) {
    d.assegnatariIds = elencoObjectId(c.assegnatariIds ?? [], 'assegnatariIds');
    if (!d.assegnatariIds.length) throw new BadRequestException('assegnatariIds: almeno una risorsa');
    if (d.assegnatariIds.length > 50) throw new BadRequestException('assegnatariIds: al massimo 50 risorse');
  }
  if (!parziale || presente(c, 'stimaGiorni')) {
    const g = numero(c.stimaGiorni, 'stimaGiorni', { min: 0.5, max: 10_000 });
    if (g !== undefined && !Number.isInteger(g * 2)) throw new BadRequestException('stimaGiorni: a mezze giornate');
    d.stimaGiorni = g ?? null;
  }
  if (!parziale || presente(c, 'previstaIl')) d.previstaIl = data(c.previstaIl, 'previstaIl') ?? null;
  return d;
}

/** Risolta da più di `giorni`: si propone la chiusura nell'elenco (decisione 11, non automatica). */
export function daChiudere(stato: StatoRichiesta, risoltaIl: Date | null | undefined, oggi: Date, giorni: number): boolean {
  if (stato !== 'risolta' || !risoltaIl) return false;
  return oggi.getTime() - risoltaIl.getTime() >= giorni * 86_400_000;
}
