import type { Accordo, Modalita, Periodicita, Rata, VistaPiano } from './modelli';
import { dataCampo } from './modelli';

/**
 * Modulo della pagina del piano di fatturazione (fase 6, G2): gli accordi come si modificano in pagina (importi in
 * euro, date AAAA-MM-GG) e la conversione nei dati da salvare. Parte pura, con i test.
 */

export interface RataForm {
  /** Numero della rata già salvata (prevista); null per una nuova. */
  numero: number | null;
  descrizione: string;
  tipo: 'percentuale' | 'importo';
  percentuale: number | null;
  importoEuro: number | null;
  dataPrevista: string;
  condizione: 'data' | 'viaLibera' | 'milestone' | 'sal';
  milestoneId: string;
}

export interface AccordoForm {
  _id: string | null;
  modalita: Modalita;
  nome: string;
  valoreEuro: number | null;
  dal: string;
  al: string;
  tariffe: { ruoloId: string; euroGiorno: number | null }[];
  scontoPercento: number | null;
  attivitaIds: string[];
  giornateAcquistate: number | null;
  tettoGiornate: number | null;
  tettoEuro: number | null;
  canone: { importoEuro: number | null; periodicita: Periodicita; anticipato: boolean };
  note: string;
  /** Solo le rate previste a mano (a corpo e pacchetto); le altre si vedono e non si toccano. */
  rate: RataForm[];
}

const daCentesimi = (c: number | null | undefined) => (c === null || c === undefined ? null : c / 100);
const aCentesimi = (e: number | null | undefined) => (e === null || e === undefined || Number.isNaN(e) ? null : Math.round(e * 100));

export const CON_RATE_MANUALI: readonly Modalita[] = ['corpo', 'pacchetto'];

export function nuovoAccordo(modalita: Modalita): AccordoForm {
  const nomi: Record<Modalita, string> = { corpo: 'Sviluppo', consuntivo: 'Attività a consuntivo', pacchetto: 'Pacchetto di giornate', canone: 'Assistenza' };
  return {
    _id: null,
    modalita,
    nome: nomi[modalita],
    valoreEuro: null,
    dal: '',
    al: '',
    tariffe: [],
    scontoPercento: 0,
    attivitaIds: [],
    giornateAcquistate: null,
    tettoGiornate: null,
    tettoEuro: null,
    canone: { importoEuro: null, periodicita: 'mensile', anticipato: true },
    note: '',
    rate: [],
  };
}

export function nuovaRata(): RataForm {
  return { numero: null, descrizione: '', tipo: 'percentuale', percentuale: null, importoEuro: null, dataPrevista: '', condizione: 'data', milestoneId: '' };
}

function rataForm(r: Rata): RataForm {
  return {
    numero: r.numero,
    descrizione: r.descrizione ?? '',
    tipo: r.percentuale !== null ? 'percentuale' : 'importo',
    percentuale: r.percentuale,
    importoEuro: r.percentuale !== null ? null : daCentesimi(r.importoCentesimi),
    dataPrevista: dataCampo(r.dataPrevista),
    condizione: r.condizione === 'milestone' || r.condizione === 'viaLibera' || r.condizione === 'sal' ? r.condizione : 'data',
    milestoneId: r.milestoneId ?? '',
  };
}

/** Gli accordi del piano salvato, come si modificano in pagina. */
export function formDaVista(v: VistaPiano): AccordoForm[] {
  return (v.piano?.accordi ?? []).map((a: Accordo) => ({
    _id: a._id,
    modalita: a.modalita,
    nome: a.nome,
    valoreEuro: daCentesimi(a.valoreCentesimi),
    dal: dataCampo(a.dal),
    al: dataCampo(a.al),
    tariffe: a.tariffe.map((t) => ({ ruoloId: t.ruoloId, euroGiorno: daCentesimi(t.centesimiGiorno) })),
    scontoPercento: a.scontoPercento,
    attivitaIds: [...a.attivitaIds],
    giornateAcquistate: a.giornateAcquistate,
    tettoGiornate: a.tettoGiornate,
    tettoEuro: daCentesimi(a.tettoCentesimi),
    canone: { importoEuro: daCentesimi(a.canone?.importoCentesimi), periodicita: a.canone?.periodicita ?? 'mensile', anticipato: a.canone?.anticipato ?? true },
    note: a.note ?? '',
    rate: CON_RATE_MANUALI.includes(a.modalita)
      ? v.rate.filter((r) => r.accordoId === a._id && r.stato === 'prevista').map(rataForm)
      : [],
  }));
}

const vuotoNull = (s: string) => (s.trim() ? s.trim() : null);

/** I dati da salvare (PUT del piano): importi in centesimi, solo i campi della modalità. */
export function corpoDaForm(versione: number, accordi: readonly AccordoForm[]) {
  return {
    versione,
    accordi: accordi.map((a) => ({
      ...(a._id ? { _id: a._id } : {}),
      modalita: a.modalita,
      nome: a.nome.trim(),
      valoreCentesimi: aCentesimi(a.valoreEuro),
      dal: a.dal || null,
      al: a.al || null,
      scontoPercento: a.modalita === 'consuntivo' ? (a.scontoPercento ?? 0) : 0,
      attivitaIds: a.attivitaIds,
      note: vuotoNull(a.note),
      ...(a.modalita === 'consuntivo' || a.modalita === 'pacchetto'
        ? { tariffe: a.tariffe.filter((t) => t.ruoloId && t.euroGiorno !== null).map((t) => ({ ruoloId: t.ruoloId, centesimiGiorno: aCentesimi(t.euroGiorno) })) }
        : { tariffe: [] }),
      ...(a.modalita === 'pacchetto' ? { giornateAcquistate: a.giornateAcquistate } : {}),
      ...(a.modalita === 'consuntivo' ? { tettoGiornate: a.tettoGiornate, tettoCentesimi: aCentesimi(a.tettoEuro) } : {}),
      ...(a.modalita === 'canone'
        ? { canone: { importoCentesimi: aCentesimi(a.canone.importoEuro), periodicita: a.canone.periodicita, anticipato: a.canone.anticipato } }
        : {}),
      ...(CON_RATE_MANUALI.includes(a.modalita)
        ? {
            rate: a.rate.map((r) => ({
              ...(r.numero !== null ? { numero: r.numero } : {}),
              descrizione: vuotoNull(r.descrizione),
              ...(r.tipo === 'percentuale' ? { percentuale: r.percentuale } : { importoCentesimi: aCentesimi(r.importoEuro) }),
              condizione: r.condizione,
              dataPrevista: r.dataPrevista || null,
              ...(r.condizione === 'milestone' ? { milestoneId: r.milestoneId || null } : {}),
            })),
          }
        : {}),
    })),
  };
}

/** Importo in centesimi di una rata in pagina (la percentuale sul valore dell'accordo), per i totali mostrati. */
export function importoRataForm(valoreEuro: number | null, r: Pick<RataForm, 'tipo' | 'percentuale' | 'importoEuro'>): number {
  if (r.tipo === 'importo') return aCentesimi(r.importoEuro) ?? 0;
  return Math.round(((aCentesimi(valoreEuro) ?? 0) * (r.percentuale ?? 0)) / 100);
}
