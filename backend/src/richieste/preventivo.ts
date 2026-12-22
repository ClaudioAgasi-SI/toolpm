import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { corpo, numero, presente, testo } from '../comuni/validazione.js';
import { calcolaStima, sottoMargineMinimo, type TariffeRuolo, type TotaliStima } from '../offerte/calcoli.js';
import { type DocumentoOfferta, importo, type Sezione } from '../offerte/esportazioni-offerte.js';
import type { GruppoStimaDoc, TariffaFotografata } from '../offerte/offerta.schema.js';
import { gruppiPerCalcolo, leggiGruppi, totaliSenzaEuro } from '../offerte/stima.js';

/**
 * Stima e preventivo delle change request (fase 7, blocco H3; scelta tecnica T2): la stima sta dentro la richiesta
 * e riusa gruppi, voci e calcoli delle offerte (`offerte/stima.ts`, `offerte/calcoli.ts`) con il prezzo a corpo:
 * prezzo da listino del cliente meno lo sconto, oppure il prezzo deciso. Puro: si testa da solo (preventivo.spec.ts).
 */

export interface StimaCr {
  gruppi: GruppoStimaDoc[];
  contingenzaPercento: number;
  scontoPercento: number;
  prezzoACorpoCentesimi: number | null;
  condizioni: string | null;
  /** Fotografati all'invio del preventivo (o all'invio in approvazione): un cambio di listino non li tocca. */
  totali: TotaliStima | null;
  tariffe: TariffaFotografata[] | null;
  dataRiferimento: Date | null;
  inviataIl: Date | null;
  /** Numero della versione del preventivo: cresce a ogni riapertura della stima. */
  numero: number;
}

export const stimaVuota = (): StimaCr => ({
  gruppi: [],
  contingenzaPercento: 0,
  scontoPercento: 0,
  prezzoACorpoCentesimi: null,
  condizioni: null,
  totali: null,
  tariffe: null,
  dataRiferimento: null,
  inviataIl: null,
  numero: 1,
});

/**
 * Modifiche alla stima dal corpo (`PUT /api/richieste/:id/stima`, come il salvataggio di una revisione d'offerta).
 * Gruppi e voci li cambia chi gestisce la richiesta (anche il TL); contingenza e condizioni il PM e il PMSenior;
 * sconto e prezzo a corpo solo chi vede gli euro. Un campo non permesso dà 403.
 */
export function leggiModificheStima(
  body: unknown,
  ruoliEsistenti: ReadonlySet<string>,
  permessi: { completa: boolean; vedeEuro: boolean },
): Partial<StimaCr> & { versione: number } {
  const c = corpo(body);
  const versione = numero(c.versione, 'versione', { obbligatorio: true, intero: true, min: 1 })!;
  const d: Partial<StimaCr> & { versione: number } = { versione };
  if (presente(c, 'gruppi')) d.gruppi = leggiGruppi(c.gruppi, ruoliEsistenti);
  const completi = ['contingenzaPercento', 'condizioni'];
  const euro = ['scontoPercento', 'prezzoACorpoCentesimi'];
  if (!permessi.completa && completi.some((k) => presente(c, k))) throw new ForbiddenException('Contingenza e condizioni le decidono il PM del progetto e i PMSenior');
  if (!(permessi.completa && permessi.vedeEuro) && euro.some((k) => presente(c, k))) throw new ForbiddenException('Sconto e prezzo li decide chi vede gli importi');
  if (presente(c, 'contingenzaPercento')) d.contingenzaPercento = numero(c.contingenzaPercento, 'contingenzaPercento', { min: 0, max: 100, obbligatorio: true })!;
  if (presente(c, 'condizioni')) d.condizioni = testo(c.condizioni, 'condizioni', { max: 20_000 }) ?? null;
  if (presente(c, 'scontoPercento')) d.scontoPercento = numero(c.scontoPercento, 'scontoPercento', { min: 0, max: 100, obbligatorio: true })!;
  if (presente(c, 'prezzoACorpoCentesimi')) {
    d.prezzoACorpoCentesimi = c.prezzoACorpoCentesimi === null ? null : numero(c.prezzoACorpoCentesimi, 'prezzoACorpoCentesimi', { min: 1, intero: true, obbligatorio: true })!;
  }
  return d;
}

/** Totali della stima con le tariffe date (oggi, o quelle fotografate): sempre a corpo. */
export function totaliStima(s: StimaCr, tariffe: ReadonlyMap<string, TariffeRuolo>, oreGiorno: number): TotaliStima {
  return calcolaStima({
    tipo: 'corpo',
    gruppi: gruppiPerCalcolo(s.gruppi),
    contingenzaPercento: s.contingenzaPercento,
    scontoPercento: s.scontoPercento,
    prezzoACorpoCentesimi: s.prezzoACorpoCentesimi,
    oreGiorno,
    tariffe,
  });
}

/** Le tariffe fotografate come mappa per `totaliStima` (costo orario ricavato dal costo giornaliero). */
export function tariffeFotografate(t: readonly TariffaFotografata[], oreGiorno: number): Map<string, TariffeRuolo> {
  return new Map(
    t.map((x) => [
      String(x.ruoloId),
      { costoCentesimiOra: x.costoCentesimiGiorno === null ? null : x.costoCentesimiGiorno / oreGiorno, venditaCentesimiGiorno: x.venditaCentesimiGiorno },
    ]),
  );
}

/**
 * Problemi che impediscono di mandare il preventivo: stima vuota, ruoli senza tariffa di costo, prezzo non
 * calcolabile (manca la vendita di un ruolo e non c'è un prezzo deciso). Nessuno = si può mandare.
 */
export function problemiPreventivo(t: TotaliStima, prezzoACorpoCentesimi: number | null, nomeRuolo: (id: string) => string): string[] {
  const problemi: string[] = [];
  if (t.giorni <= 0) problemi.push('La stima è vuota: servono giorni su almeno una voce.');
  if (t.ruoliSenzaCosto.length) problemi.push(`Manca la tariffa di costo per: ${t.ruoliSenzaCosto.map(nomeRuolo).join(', ')}.`);
  if (prezzoACorpoCentesimi == null && (t.prezzoCentesimi == null || t.prezzoCentesimi <= 0)) {
    problemi.push(
      t.ruoliSenzaVendita.length
        ? `Manca la tariffa di vendita per: ${t.ruoliSenzaVendita.map(nomeRuolo).join(', ')} (oppure indica il prezzo a corpo).`
        : 'Il prezzo non è calcolabile: indica il prezzo a corpo.',
    );
  }
  return problemi;
}

/** Il preventivo va prima a un PMSenior (decisione 5)? Solo sotto il margine minimo e se chi lo manda non è PMSenior. */
export const serveApprovazione = (t: TotaliStima, margineMinimo: number, pmSenior: boolean) => !pmSenior && sottoMargineMinimo(t, margineMinimo);

/** Come vede la stima il frontend: la stessa forma di una revisione d'offerta, per riusare la griglia di stima. */
export function vistaStima(
  richiesta: { _id: { toString(): string }; stato: string; versione: number },
  s: StimaCr,
  totali: TotaliStima,
  vedeEuro: boolean,
  margineMinimo: number,
) {
  const statoRevisione = richiesta.stato === 'inStima' ? 'bozza' : richiesta.stato === 'inApprovazione' ? 'inApprovazione' : richiesta.stato === 'rifiutata' ? 'superata' : 'inviata';
  const base = {
    _id: String(richiesta._id),
    offertaId: String(richiesta._id),
    numero: s.numero,
    stato: statoRevisione,
    gruppi: s.gruppi.map((g) => ({
      _id: String(g._id),
      nome: g.nome,
      voci: g.voci.map((v) => ({ _id: String(v._id), ruoloId: String(v.ruoloId), giorni: v.giorni, descrizione: v.descrizione ?? null })),
    })),
    contingenzaPercento: s.contingenzaPercento,
    condizioni: s.condizioni ?? null,
    dataRiferimento: s.dataRiferimento,
    preparataDa: null,
    approvazione: null,
    rifiuto: null,
    inviataIl: s.inviataIl,
    versione: richiesta.versione,
  };
  if (!vedeEuro) return { ...base, totali: totaliSenzaEuro(totali) };
  return {
    ...base,
    scontoPercento: s.scontoPercento,
    prezzoACorpoCentesimi: s.prezzoACorpoCentesimi,
    totali,
    sottoMargineMinimo: sottoMargineMinimo(totali, margineMinimo),
    margineMinimoPercento: margineMinimo,
  };
}

const gg = (g: number) => g.toLocaleString('it-IT', { maximumFractionDigits: 2 });
const dataIt = (d: Date) => d.toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });

/**
 * Preventivo in Word della CR (H3): oggetto, giornate per parte del lavoro, prezzo a corpo, condizioni e validità.
 * Costi e margini non ci sono mai. Usa i totali fotografati all'invio.
 */
export function documentoPreventivo(
  r: { numero: string; titolo: string; descrizione: string | null; progetto: string },
  cliente: string | null,
  s: StimaCr,
  t: TotaliStima,
  validitaGiorni: number | null,
  oggi: Date,
): DocumentoOfferta {
  if (t.prezzoCentesimi == null) throw new BadRequestException('Il preventivo non ha un prezzo');
  const sezioni: Sezione[] = [
    { titolo: 'Oggetto', paragrafi: (r.descrizione?.trim() || r.titolo).split(/\n+/).map((p) => p.trim()).filter(Boolean) },
    {
      titolo: "Stima dell'impegno",
      paragrafi: ['Giornate di lavoro stimate per ciascuna parte del lavoro.'],
      tabella: {
        intestazione: ['Parte del lavoro', 'Giornate'],
        righe: s.gruppi.map((g, i) => [g.nome, gg(t.perGruppo[i]?.giorniConContingenza ?? 0)]),
        destra: [1],
        totale: ['Totale', gg(t.giorniConContingenza)],
      },
    },
    {
      titolo: 'Condizioni economiche',
      paragrafi: [`Per le attività descritte proponiamo un prezzo complessivo a corpo di ${importo(t.prezzoCentesimi)}, IVA esclusa.`],
    },
  ];
  if (s.condizioni?.trim()) sezioni.push({ titolo: 'Condizioni', paragrafi: s.condizioni.split(/\n+/).map((p) => p.trim()).filter(Boolean) });
  if (validitaGiorni) sezioni.push({ titolo: 'Validità', paragrafi: [`Il presente preventivo è valido ${validitaGiorni} giorni dalla data di invio.`] });
  const versione = s.numero > 1 ? ` · versione ${s.numero}` : '';
  return {
    titolo: `Preventivo ${r.numero}`,
    intestazione: [...(cliente ? [`Spett.le ${cliente}`] : []), `Data: ${dataIt(s.inviataIl ?? oggi)}`, `Oggetto: ${r.titolo}`, `Progetto: ${r.progetto}${versione}`],
    sezioni,
    piede: `${r.numero}${versione}`,
  };
}
