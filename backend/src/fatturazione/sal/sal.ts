import { BadRequestException } from '@nestjs/common';
import mongoose from 'mongoose';
import { booleano, corpo, data, numero, objectId, scelta, testo } from '../../comuni/validazione.js';
import { type DocumentoOfferta, importo } from '../../offerte/esportazioni-offerte.js';

/**
 * Regole pure del SAL per il cliente (fase 6, blocco G5; RF-08, decisioni 12–15).
 * Il SAL è indipendente dal piano di fatturazione: avanzamento per attività (proposto dalle percentuali, correggibile),
 * avanzamento complessivo, milestone di progetto raggiunte e prossime alla data del SAL, importi facoltativi.
 * Ciclo: bozza → inviato → approvato | contestato (→ nuovo SAL che lo sostituisce). Le rate con condizione "SAL
 * approvato" scelte nel SAL diventano da fatturare quando il cliente lo approva (legame facoltativo, decisione 14).
 */

type Id = mongoose.Types.ObjectId;

export const STATI_SAL = ['bozza', 'inviato', 'approvato', 'contestato'] as const;
export type StatoSal = (typeof STATI_SAL)[number];
export const NOMI_STATO_SAL: Record<StatoSal, string> = { bozza: 'Bozza', inviato: 'Inviato', approvato: 'Approvato', contestato: 'Contestato' };

const giornoUTC = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
const dataIt = (d: Date) => d.toLocaleDateString('it-IT', { timeZone: 'UTC' });

// ---- Contenuto ----

export interface VoceAvanzamento {
  attivitaId: Id;
  percentuale: number;
}

export interface DatiSal {
  data: Date;
  avanzamento: VoceAvanzamento[];
  percentualeComplessiva: number | null;
  mostraImporti: boolean;
  note: string | null;
  /** Rate con condizione "SAL approvato" che questo SAL sblocca. */
  rate: Id[];
}

/** Legge il contenuto di una bozza: attività del progetto (una volta sola), percentuali 0–100, rate da sbloccare. */
export function leggiDatiSal(body: unknown, attivitaDelProgetto: ReadonlySet<string>): DatiSal {
  const c = corpo(body);
  if (!Array.isArray(c.avanzamento)) throw new BadRequestException('avanzamento: indica le attività con la percentuale');
  const viste = new Set<string>();
  const avanzamento = c.avanzamento.map((v, i) => {
    const x = corpo(v);
    const attivitaId = objectId(x.attivitaId, `avanzamento[${i}].attivitaId`, true)!;
    if (!attivitaDelProgetto.has(String(attivitaId))) throw new BadRequestException(`avanzamento[${i}].attivitaId: non è un'attività del progetto`);
    if (viste.has(String(attivitaId))) throw new BadRequestException(`avanzamento[${i}].attivitaId: attività ripetuta`);
    viste.add(String(attivitaId));
    return { attivitaId, percentuale: numero(x.percentuale, `avanzamento[${i}].percentuale`, { obbligatorio: true, min: 0, max: 100 })! };
  });
  const rate = Array.isArray(c.rate) ? c.rate.map((r, i) => objectId(r, `rate[${i}]`, true)!) : [];
  if (new Set(rate.map(String)).size !== rate.length) throw new BadRequestException('rate: la stessa rata compare due volte');
  return {
    data: data(c.data, 'data', true)!,
    avanzamento,
    percentualeComplessiva: numero(c.percentualeComplessiva, 'percentualeComplessiva', { min: 0, max: 100 }) ?? null,
    mostraImporti: booleano(c.mostraImporti, 'mostraImporti') ?? false,
    note: testo(c.note, 'note', { max: 2000 }) ?? null,
    rate,
  };
}

/** Data di invio: di default oggi, mai futura né precedente alla data del SAL. */
export function leggiInvio(body: unknown, dataSal: Date, oggi: Date): Date {
  const il = data(corpo(body).data, 'data') ?? giornoUTC(oggi);
  if (giornoUTC(il) > giornoUTC(oggi)) throw new BadRequestException('data: l\'invio non può avere una data futura');
  if (giornoUTC(il) < giornoUTC(dataSal)) throw new BadRequestException('data: l\'invio non può precedere la data del SAL');
  return il;
}

export interface Esito {
  stato: 'approvato' | 'contestato';
  data: Date;
  riferimento: string | null;
  motivo: string | null;
}

/** Esito del cliente: approvato (con un riferimento facoltativo) o contestato (con il motivo); data mai futura né prima dell'invio. */
export function leggiEsito(body: unknown, inviatoIl: Date, oggi: Date): Esito {
  const c = corpo(body);
  const stato = scelta(c.esito, 'esito', ['approvato', 'contestato'] as const, true)!;
  const d = data(c.data, 'data') ?? giornoUTC(oggi);
  if (giornoUTC(d) > giornoUTC(oggi)) throw new BadRequestException('data: l\'esito non può avere una data futura');
  if (giornoUTC(d) < giornoUTC(inviatoIl)) throw new BadRequestException('data: l\'esito non può precedere l\'invio');
  const riferimento = testo(c.riferimento, 'riferimento', { max: 200 }) ?? null;
  const motivo = testo(c.motivo, 'motivo', { obbligatorio: stato === 'contestato', max: 2000 }) ?? null;
  return { stato, data: d, riferimento: stato === 'approvato' ? riferimento : null, motivo: stato === 'contestato' ? motivo : null };
}

// ---- Milestone alla data del SAL ----

export interface MilestonePerSal {
  _id: Id;
  numero: number;
  nome: string;
  dataPrevista: Date;
  dataEffettiva?: Date | null;
  stato: 'pianificata' | 'raggiunta' | 'annullata';
}

export interface MilestoneSal {
  milestoneId: Id;
  numero: number;
  nome: string;
  dataPrevista: Date;
  dataEffettiva: Date | null;
  /** Alla data del SAL: raggiunta (entro quella data) o prossima; "inRitardo" se prossima con la data prevista passata. */
  statoAlSal: 'raggiunta' | 'prossima';
  inRitardo: boolean;
}

/** Milestone del progetto come stanno alla data del SAL (le annullate non compaiono): prima le raggiunte, poi le prossime. */
export function milestoneAllaData(milestone: readonly MilestonePerSal[], dataSal: Date): MilestoneSal[] {
  const fine = giornoUTC(dataSal).getTime();
  return milestone
    .filter((m) => m.stato !== 'annullata')
    .map((m) => {
      const raggiunta = m.stato === 'raggiunta' && !!m.dataEffettiva && giornoUTC(m.dataEffettiva).getTime() <= fine;
      return {
        milestoneId: m._id,
        numero: m.numero,
        nome: m.nome,
        dataPrevista: m.dataPrevista,
        dataEffettiva: raggiunta ? m.dataEffettiva! : null,
        statoAlSal: raggiunta ? ('raggiunta' as const) : ('prossima' as const),
        inRitardo: !raggiunta && giornoUTC(m.dataPrevista).getTime() < fine,
      };
    })
    .sort((a, b) => (a.statoAlSal === b.statoAlSal ? 0 : a.statoAlSal === 'raggiunta' ? -1 : 1) || a.dataPrevista.getTime() - b.dataPrevista.getTime() || a.numero - b.numero);
}

// ---- Documento Word ----

export interface SalPerDocumento {
  numero: number;
  data: Date;
  stato: StatoSal;
  percentualeComplessiva: number | null;
  avanzamento: { codice: string; descrizione: string; percentuale: number }[];
  milestone: MilestoneSal[];
  /** Importi solo se scelti nel SAL e visibili a chi scarica. */
  importi: { maturatoCentesimi: number; fatturatoCentesimi: number } | null;
  note: string | null;
  sostituisce: number | null;
}

/** Il SAL per il cliente come documento: avanzamento, milestone, eventuali importi. Mai costi né margini. */
export function documentoSal(s: SalPerDocumento, progetto: { codice: string; titolo: string }, cliente: string | null): DocumentoOfferta {
  const sezioni: DocumentoOfferta['sezioni'] = [
    {
      titolo: 'Avanzamento',
      paragrafi: s.percentualeComplessiva !== null ? [`Avanzamento complessivo del progetto: ${s.percentualeComplessiva}%.`] : [],
      tabella: s.avanzamento.length
        ? { intestazione: ['Attività', 'Descrizione', 'Avanzamento'], righe: s.avanzamento.map((a) => [a.codice, a.descrizione, `${a.percentuale}%`]), destra: [2] }
        : undefined,
    },
  ];
  const raggiunte = s.milestone.filter((m) => m.statoAlSal === 'raggiunta');
  const prossime = s.milestone.filter((m) => m.statoAlSal === 'prossima');
  sezioni.push({
    titolo: 'Milestone raggiunte',
    paragrafi: raggiunte.length ? [] : ['Nessuna milestone raggiunta alla data del SAL.'],
    tabella: raggiunte.length
      ? { intestazione: ['Milestone', 'Prevista', 'Raggiunta'], righe: raggiunte.map((m) => [`M${m.numero} ${m.nome}`, dataIt(m.dataPrevista), dataIt(m.dataEffettiva!)]), destra: [] }
      : undefined,
  });
  sezioni.push({
    titolo: 'Prossime milestone',
    paragrafi: prossime.length ? [] : ['Nessuna milestone ancora da raggiungere.'],
    tabella: prossime.length
      ? { intestazione: ['Milestone', 'Prevista', ''], righe: prossime.map((m) => [`M${m.numero} ${m.nome}`, dataIt(m.dataPrevista), m.inRitardo ? 'In ritardo' : '']), destra: [] }
      : undefined,
  });
  if (s.importi) {
    sezioni.push({
      titolo: 'Importi',
      paragrafi: [`Valore maturato alla data del SAL: ${importo(s.importi.maturatoCentesimi)}.`, `Già fatturato: ${importo(s.importi.fatturatoCentesimi)}.`],
    });
  }
  if (s.note) sezioni.push({ titolo: 'Note', paragrafi: s.note.split(/\n+/) });
  return {
    titolo: `Stato avanzamento lavori n. ${s.numero}`,
    intestazione: [
      `Progetto: ${progetto.codice} — ${progetto.titolo}`,
      ...(cliente ? [`Cliente: ${cliente}`] : []),
      `Data: ${dataIt(s.data)}`,
      ...(s.sostituisce ? [`Sostituisce il SAL n. ${s.sostituisce}`] : []),
    ],
    sezioni,
    piede: `${progetto.codice} · SAL n. ${s.numero} del ${dataIt(s.data)}${s.stato === 'bozza' ? ' · BOZZA' : ''}`,
  };
}
