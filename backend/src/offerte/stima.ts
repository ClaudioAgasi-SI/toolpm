/**
 * Regole pure della stima di una revisione (fase 5, blocco F2): lettura e controllo di gruppi e voci,
 * vista della revisione con o senza euro. Nessun accesso al database; testate in stima.spec.ts.
 */
import { BadRequestException } from '@nestjs/common';
import mongoose from 'mongoose';
import { sottoMargineMinimo, type TotaliStima } from './calcoli.js';
import type { Firma, GruppoStimaDoc } from './offerta.schema.js';

export const MAX_GRUPPI = 50;
export const MAX_VOCI_PER_GRUPPO = 100;
export const MAX_GIORNI_VOCE = 10_000;

/**
 * Gruppi e voci dal corpo della richiesta. Un gruppo ha un nome; una voce un ruolo esistente, giorni ≥ 0 in
 * mezze giornate e una descrizione facoltativa. Gli _id validi si conservano (per il confronto tra
 * revisioni), gli altri si generano.
 */
export function leggiGruppi(valore: unknown, ruoliEsistenti: ReadonlySet<string>): GruppoStimaDoc[] {
  if (!Array.isArray(valore)) throw new BadRequestException('gruppi: deve essere un elenco');
  if (valore.length > MAX_GRUPPI) throw new BadRequestException(`gruppi: al massimo ${MAX_GRUPPI}`);
  return valore.map((g: unknown, i) => {
    const dove = `gruppi[${i}]`;
    if (!g || typeof g !== 'object') throw new BadRequestException(`${dove}: deve essere un oggetto`);
    const gr = g as Record<string, unknown>;
    const nome = typeof gr.nome === 'string' ? gr.nome.trim() : '';
    if (!nome) throw new BadRequestException(`${dove}.nome: obbligatorio`);
    if (nome.length > 120) throw new BadRequestException(`${dove}.nome: al massimo 120 caratteri`);
    if (!Array.isArray(gr.voci)) throw new BadRequestException(`${dove}.voci: deve essere un elenco`);
    if (gr.voci.length > MAX_VOCI_PER_GRUPPO) throw new BadRequestException(`${dove}.voci: al massimo ${MAX_VOCI_PER_GRUPPO}`);
    return {
      _id: idOppureNuovo(gr._id),
      nome,
      voci: gr.voci.map((v: unknown, j) => {
        const qui = `${dove}.voci[${j}]`;
        if (!v || typeof v !== 'object') throw new BadRequestException(`${qui}: deve essere un oggetto`);
        const vo = v as Record<string, unknown>;
        const ruolo = typeof vo.ruoloId === 'string' ? vo.ruoloId : '';
        if (!mongoose.isValidObjectId(ruolo) || !ruoliEsistenti.has(ruolo)) throw new BadRequestException(`${qui}.ruoloId: ruolo inesistente`);
        const giorni = vo.giorni;
        if (typeof giorni !== 'number' || !Number.isFinite(giorni) || giorni < 0 || giorni > MAX_GIORNI_VOCE) {
          throw new BadRequestException(`${qui}.giorni: numero tra 0 e ${MAX_GIORNI_VOCE}`);
        }
        if (Math.round(giorni * 2) !== giorni * 2) throw new BadRequestException(`${qui}.giorni: si stimano giornate intere o mezze giornate`);
        const descrizione = typeof vo.descrizione === 'string' && vo.descrizione.trim() ? vo.descrizione.trim() : null;
        if (descrizione && descrizione.length > 500) throw new BadRequestException(`${qui}.descrizione: al massimo 500 caratteri`);
        return { _id: idOppureNuovo(vo._id), ruoloId: new mongoose.Types.ObjectId(ruolo), giorni, descrizione };
      }),
    };
  });
}

/** Ruoli usati dalle voci, senza ripetizioni. */
export function ruoliDeiGruppi(gruppi: readonly { voci: readonly { ruoloId: { toString(): string } }[] }[]): string[] {
  return [...new Set(gruppi.flatMap((g) => g.voci.map((v) => String(v.ruoloId))))];
}

/** Gruppi nella forma attesa da calcolaStima. */
export function gruppiPerCalcolo(gruppi: readonly GruppoStimaDoc[]) {
  return gruppi.map((g) => ({ nome: g.nome, voci: g.voci.map((v) => ({ ruoloId: String(v.ruoloId), giorni: v.giorni })) }));
}

/** Totali in soli giorni, per chi non vede gli euro (TL stimatori e chi non è responsabile). */
export function totaliSenzaEuro(t: TotaliStima) {
  return {
    perRuolo: t.perRuolo.map((r) => ({ ruoloId: r.ruoloId, giorni: r.giorni, giorniConContingenza: r.giorniConContingenza })),
    perGruppo: t.perGruppo,
    giorni: t.giorni,
    giorniConContingenza: t.giorniConContingenza,
  };
}

export interface RevisionePerVista {
  _id: { toString(): string };
  offertaId: { toString(): string };
  numero: number;
  stato: string;
  gruppi: GruppoStimaDoc[];
  contingenzaPercento: number;
  scontoPercento: number;
  prezzoACorpoCentesimi: number | null;
  condizioni: string | null;
  dataRiferimento: Date | null;
  preparataDa: string | null;
  approvazione?: Firma | null;
  rifiuto?: Firma | null;
  inviataIl?: Date | null;
  versione: number;
}

/**
 * Revisione come la riceve il frontend. Gli euro (sconto, prezzo a corpo, importi dei totali, ruoli senza
 * tariffa, avviso del margine) arrivano solo a chi li vede: per gli altri i campi non ci sono proprio.
 */
export function vistaRevisione(rev: RevisionePerVista, totali: TotaliStima, vedeEuro: boolean, margineMinimoPercento: number) {
  const base = {
    _id: String(rev._id),
    offertaId: String(rev.offertaId),
    numero: rev.numero,
    stato: rev.stato,
    gruppi: rev.gruppi.map((g) => ({
      _id: String(g._id),
      nome: g.nome,
      voci: g.voci.map((v) => ({ _id: String(v._id), ruoloId: String(v.ruoloId), giorni: v.giorni, descrizione: v.descrizione ?? null })),
    })),
    contingenzaPercento: rev.contingenzaPercento,
    condizioni: rev.condizioni ?? null,
    dataRiferimento: rev.dataRiferimento,
    preparataDa: rev.preparataDa ?? null,
    approvazione: rev.approvazione ?? null,
    rifiuto: rev.rifiuto ?? null,
    inviataIl: rev.inviataIl ?? null,
    versione: rev.versione,
  };
  if (!vedeEuro) return { ...base, totali: totaliSenzaEuro(totali) };
  return {
    ...base,
    scontoPercento: rev.scontoPercento,
    prezzoACorpoCentesimi: rev.prezzoACorpoCentesimi ?? null,
    totali,
    sottoMargineMinimo: sottoMargineMinimo(totali, margineMinimoPercento),
    margineMinimoPercento,
  };
}

function idOppureNuovo(v: unknown) {
  return typeof v === 'string' && mongoose.isValidObjectId(v) ? new mongoose.Types.ObjectId(v) : new mongoose.Types.ObjectId();
}
