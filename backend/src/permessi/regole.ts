/**
 * Regole dei permessi di ToolPM (fase 1, blocco B3), decise nell'analisi del 17/11/2026.
 *
 * Funzioni pure: ricevono chi agisce e i dati che servono (progetto, attività, progetti della risorsa)
 * e rispondono sì o no. Non leggono il database: i dati li procura chi le chiama (PermessiService,
 * servizi del modulo Comuni). Così le regole si provano una per una nei test.
 *
 * Due livelli:
 * - abilitazione generale dell'utente (TL, PM, PMSenior o nessuna), assegnata dall'amministratore;
 * - ruolo sul singolo progetto (approvatore TL o PM), indipendente dall'abilitazione.
 * Il PMSenior può tutto ciò che può il PM, su tutti i progetti, anche dove non è assegnato.
 * I diritti da approvatore valgono solo per chi ha un'abilitazione: se l'amministratore la toglie,
 * la persona resta nell'elenco degli approvatori ma non può più gestire il progetto.
 */
import type { Abilitazione, Ruolo } from '../auth/utente.schema.js';

/** Chi agisce: basta il sottoinsieme di UtenteAutenticato che serve alle regole. */
export interface Soggetto {
  id: string;
  risorsaId?: string;
  abilitazione: Abilitazione | null;
  ruoli: Ruolo[];
}

/** Profilo con cui una persona è assegnata a un progetto. Il PMSenior che crea un progetto vale come PM. */
export type ProfiloProgetto = 'TL' | 'PM' | 'PMSenior';

export interface ApprovatoreProgetto {
  risorsaId: string | { toString(): string };
  profilo: ProfiloProgetto;
}

/** Quanto serve di un progetto per decidere i permessi. */
export interface ProgettoPerPermessi {
  approvatori?: ApprovatoreProgetto[];
}

/** Quanto serve di un'attività per decidere i permessi. */
export interface AttivitaPerPermessi {
  risorseAssegnateIds?: (string | { toString(): string })[];
}

export type StatoProgetto = 'inValutazione' | 'inCorso' | 'chiuso';

/**
 * Permessi che non dipendono da un progetto o da una risorsa precisi: si decidono solo da
 * abilitazione e ruoli. Si usano con il decoratore @Permesso() sui controller e li riceve il
 * frontend (GET /api/auth/me) per mostrare solo le voci di menu consentite.
 */
export const PERMESSI_GLOBALI = [
  'gestireClienti',
  'gestireCentriDiCosto',
  'creareProgetto',
  'gestireRisorse',
  'gestireCaratteristicheTutteLeRisorse',
  'gestireRuoli',
  'gestireParametri',
  'gestireUtenti',
  // Consuntivazione (fase 2)
  'gestireTipologieCosto',
  'gestireTariffe',
  'consuntivare',
  'approvare',
  'gestirePeriodi',
  'consultareStorico',
  'vedereReport',
  // Offerte e preventivi (fase 5)
  'vedereOfferte',
  'creareOfferte',
  'vedereListino',
  'gestireListino',
  // Fatturazione e SAL (fase 6)
  'vedereFatturazione',
  // Richieste evolutive (fase 7)
  'vedereRichieste',
] as const;
export type PermessoGlobale = (typeof PERMESSI_GLOBALI)[number];

const id = (v: string | { toString(): string } | undefined | null) => (v == null ? undefined : String(v));

export const ePMSenior = (s: Soggetto) => s.abilitazione === 'PMSenior';
export const ePMoPMSenior = (s: Soggetto) => s.abilitazione === 'PM' || s.abilitazione === 'PMSenior';
/** Ruolo globale commerciale (fase 5): prepara offerte, non approva. */
export const eCommerciale = (s: Soggetto) => s.ruoli.includes('commerciale');

/** Profilo del soggetto sul progetto (null se non è approvatore o non ha più un'abilitazione). */
export function profiloSulProgetto(s: Soggetto, progetto: ProgettoPerPermessi): ProfiloProgetto | null {
  if (!s.abilitazione || !s.risorsaId) return null;
  const profili = (progetto.approvatori ?? []).filter((a) => id(a.risorsaId) === s.risorsaId).map((a) => a.profilo);
  if (profili.includes('PM') || profili.includes('PMSenior')) return 'PM';
  return profili.includes('TL') ? 'TL' : null;
}

/** TL o PM approvatore del progetto, oppure PMSenior. */
function gestoreDelProgetto(s: Soggetto, progetto: ProgettoPerPermessi) {
  return ePMSenior(s) || profiloSulProgetto(s, progetto) !== null;
}

/** Valore di ogni permesso globale per il soggetto. */
export function permessoGlobale(s: Soggetto, permesso: PermessoGlobale): boolean {
  switch (permesso) {
    case 'gestireClienti':
    case 'gestireCentriDiCosto':
      return ePMSenior(s);
    case 'creareProgetto':
      return s.abilitazione !== null;
    case 'gestireRisorse':
    case 'gestireCaratteristicheTutteLeRisorse':
      return ePMoPMSenior(s);
    case 'gestireParametri':
    case 'gestireTipologieCosto':
    case 'gestireTariffe':
    case 'gestirePeriodi':
      return s.ruoli.includes('controller');
    case 'vedereReport':
      // Report (fase 4): chi ha un'abilitazione o il controller; quali progetti lo decide il progetto.
      return s.abilitazione !== null || s.ruoli.includes('controller');
    case 'consultareStorico':
      // Storico delle modifiche (fase 3, blocco D5): controller e PMSenior.
      return s.ruoli.includes('controller') || ePMSenior(s);
    case 'approvare':
      // Pagina Approvazioni (fase 3): chi ha un'abilitazione; quali righe vede lo decide il progetto.
      return s.abilitazione !== null;
    case 'consuntivare':
      // Consuntiva solo chi è collegato a una risorsa, e solo per sé stesso (decisione 7 della fase 2).
      return Boolean(s.risorsaId);
    case 'gestireRuoli':
    case 'gestireUtenti':
      return s.ruoli.includes('admin');
    case 'vedereOfferte':
      // Offerte (fase 5): commerciali, chi ha un'abilitazione (il TL vede solo dove è stimatore) e il controller.
      return eCommerciale(s) || s.abilitazione !== null || s.ruoli.includes('controller');
    case 'creareOfferte':
      return eCommerciale(s) || ePMoPMSenior(s);
    case 'vedereListino':
      return eCommerciale(s) || ePMoPMSenior(s) || s.ruoli.includes('controller');
    case 'gestireListino':
      return ePMSenior(s) || s.ruoli.includes('controller');
    case 'vedereFatturazione':
      // Fatturazione (fase 6): chi ha un'abilitazione (il TL solo giornate e date), controller e commerciali;
      // quali progetti lo decide il progetto.
      return s.abilitazione !== null || s.ruoli.includes('controller') || eCommerciale(s);
    case 'vedereRichieste':
      // Richieste evolutive (fase 7, decisione 4): chi lavora sui progetti (anche le risorse, che registrano
      // richieste), controller e commerciali; quali richieste lo decide il progetto.
      return Boolean(s.risorsaId) || s.abilitazione !== null || s.ruoli.includes('controller') || eCommerciale(s);
  }
}

export function permessiGlobali(s: Soggetto): Record<PermessoGlobale, boolean> {
  return Object.fromEntries(PERMESSI_GLOBALI.map((p) => [p, permessoGlobale(s, p)])) as Record<PermessoGlobale, boolean>;
}

/** Dati del progetto (titolo, descrizione, cliente, date, stime in giorni ed euro, opzioni). */
export const puoModificareProgetto = gestoreDelProgetto;

/** Percentuale di completamento del progetto: solo TL e PM approvatori e PMSenior, non le risorse semplici. */
export const puoModificarePercentualeProgetto = gestoreDelProgetto;

/** Creare, modificare ed eliminare le attività del progetto e assegnarne le risorse. */
export const puoGestireAttivita = gestoreDelProgetto;

/**
 * Passaggio di stato. In avanti (In valutazione → In corso → Chiuso): TL e PM del progetto, PMSenior.
 * Riapertura di un progetto Chiuso: solo PM del progetto o PMSenior.
 * Qui si decide solo chi può; se il passaggio è ammesso (date, almeno un PM) lo controlla il modulo Comuni.
 */
export function puoCambiareStatoProgetto(s: Soggetto, progetto: ProgettoPerPermessi, da: StatoProgetto): boolean {
  if (ePMSenior(s)) return true;
  const profilo = profiloSulProgetto(s, progetto);
  return da === 'chiuso' ? profilo === 'PM' : profilo !== null;
}

/**
 * Approvatori del progetto (chi è TL e chi è PM): PM del progetto e PMSenior (decisione del 19/11/2026);
 * il TL no, perché potrebbe togliere il PM o nominarne uno. Il creatore viene aggiunto in automatico (B4).
 */
export function puoGestireApprovatori(s: Soggetto, progetto: ProgettoPerPermessi): boolean {
  return ePMSenior(s) || profiloSulProgetto(s, progetto) === 'PM';
}

/** Percentuale di completamento dell'attività: risorse assegnate, TL e PM del progetto, PMSenior. */
export function puoModificarePercentualeAttivita(
  s: Soggetto,
  progetto: ProgettoPerPermessi,
  attivita: AttivitaPerPermessi,
): boolean {
  if (gestoreDelProgetto(s, progetto)) return true;
  return !!s.risorsaId && (attivita.risorseAssegnateIds ?? []).some((r) => id(r) === s.risorsaId);
}

/** Dati anagrafici della persona, ruolo professionale, orario contrattuale: PM e PMSenior. */
export const puoGestireRisorse = (s: Soggetto) => ePMoPMSenior(s);

/**
 * Caratteristiche della risorsa (skill, certificazioni, allocazioni del Pianificatore…):
 * PM e PMSenior su tutte; TL solo sulle risorse che lavorano su un progetto di cui è approvatore.
 * "Lavorano" nella fase 1 = allocate nel Pianificatore; dalla fase 2 anche con ore consuntivate.
 *
 * @param progettiDelSoggetto id dei progetti di cui il soggetto è approvatore (TL o PM)
 * @param progettiDellaRisorsa id dei progetti su cui la risorsa lavora
 */
export function puoModificareCaratteristicheRisorsa(
  s: Soggetto,
  progettiDelSoggetto: Iterable<string>,
  progettiDellaRisorsa: Iterable<string>,
): boolean {
  if (ePMoPMSenior(s)) return true;
  if (s.abilitazione !== 'TL') return false;
  const miei = new Set(progettiDelSoggetto);
  for (const p of progettiDellaRisorsa) if (miei.has(p)) return true;
  return false;
}

/** Caratteristiche di una risorsa prima e dopo una modifica dal Pianificatore. */
export interface CaratteristicheRisorsa {
  skillTecnici?: unknown[];
  skillAmbiti?: unknown[];
  skillFunzionali?: unknown[];
  certificazioni?: unknown[];
  planned?: { progettoId?: unknown }[];
}

/** Campi delle allocazioni che non si salvano (ricavati dal progetto): non contano nei confronti. */
const CAMPI_RICAVATI = new Set(['cliente', 'progetto', 'progettoTitolo', 'clienteRagioneSociale']);

/** Id come testo (stringa, ObjectId o altro oggetto con toString). */
const comeTesto = (v: unknown) => (v == null ? undefined : typeof v === 'string' ? v : (v as { toString(): string }).toString());

/** Forma canonica (chiavi ordinate, id come testo) per confrontare due valori. */
function canonico(v: unknown): string {
  return JSON.stringify(v, (k, x: unknown) => {
    if (k === 'progettoId') return comeTesto(x);
    if (x && typeof x === 'object' && !Array.isArray(x)) {
      return Object.fromEntries(
        Object.entries(x as Record<string, unknown>)
          .filter(([k, val]) => val !== undefined && !CAMPI_RICAVATI.has(k))
          .sort(([a], [b]) => a.localeCompare(b)),
      );
    }
    return x;
  });
}

/**
 * Modifica delle caratteristiche di una risorsa dal Pianificatore (decisioni del 19/11/2026).
 * - PM e PMSenior: tutto, su tutte le risorse.
 * - TL: alloca qualsiasi risorsa sui progetti di cui è approvatore e ne modifica o toglie quelle
 *   allocazioni; le allocazioni su altri progetti (e i mesi liberi) restano come sono. Skill e
 *   certificazioni solo se la risorsa lavora su un suo progetto: allocata prima o dopo la modifica, oppure
 *   con ore consuntivate su un suo progetto.
 * - Gli altri: nulla.
 * Restituisce null se la modifica è consentita, altrimenti l'azione negata (per il messaggio 403).
 *
 * @param progettiDelSoggetto id dei progetti di cui il soggetto è approvatore (TL o PM)
 * @param progettiConsuntivati id dei progetti su cui la risorsa ha ore consuntivate (fase 2, blocco C4)
 * @param propria la risorsa modificata è quella del soggetto: chiunque cura le proprie skill e certificazioni
 *   (decisione del 20/11/2026), ma non le proprie allocazioni se non ne ha già il diritto
 */
export function motivoNegatoModificaRisorsa(
  s: Soggetto,
  progettiDelSoggetto: Iterable<string>,
  prima: CaratteristicheRisorsa,
  dopo: CaratteristicheRisorsa,
  progettiConsuntivati: Iterable<string> = [],
  propria = false,
): string | null {
  if (ePMoPMSenior(s)) return null;
  if (s.abilitazione !== 'TL') {
    if (!propria) return 'modificare le caratteristiche di questa risorsa';
    const tutte = (c: CaratteristicheRisorsa) => canonico((c.planned ?? []).map(canonico).sort());
    if (tutte(prima) !== tutte(dopo)) return 'modificare le tue allocazioni (le gestiscono PM, PMSenior e i TL dei progetti)';
    return null;
  }
  const miei = new Set(progettiDelSoggetto);
  const mia = (a: { progettoId?: unknown }) => a.progettoId != null && miei.has(comeTesto(a.progettoId)!);
  const altrui = (c: CaratteristicheRisorsa) => (c.planned ?? []).filter((a) => !mia(a)).map(canonico).sort();
  if (canonico(altrui(prima)) !== canonico(altrui(dopo))) {
    return 'modificare le allocazioni su progetti di cui non sei approvatore (o i mesi liberi)';
  }
  const altre = (c: CaratteristicheRisorsa) => canonico([c.skillTecnici, c.skillAmbiti, c.skillFunzionali, c.certificazioni].map((v) => v ?? []));
  const lavoraConMe =
    propria || (prima.planned ?? []).some(mia) || (dopo.planned ?? []).some(mia) || [...progettiConsuntivati].some((id) => miei.has(id));
  if (altre(prima) !== altre(dopo) && !lavoraConMe) return 'modificare skill e certificazioni di una risorsa che non lavora sui tuoi progetti';
  return null;
}

/**
 * Filtro MongoDB per i progetti che il soggetto può gestire (elenco "I miei progetti", scelte nei menu):
 * tutti per il PMSenior, quelli in cui è approvatore per TL e PM, nessuno per gli altri.
 * Restituisce null quando non c'è niente da cercare.
 */
export function filtroProgettiGestibili(s: Soggetto): Record<string, unknown> | null {
  if (ePMSenior(s)) return {};
  if (!s.abilitazione || !s.risorsaId) return null;
  return { 'approvatori.risorsaId': s.risorsaId };
}

/** Azioni sulle righe di consuntivo inviate (fase 3). */
export type AzioneApprovazione = 'viaLibera' | 'approva' | 'respingi';

/** Stato di una riga di consuntivo, come nello schema della Consuntivazione. */
export type StatoRigaPerPermessi = 'bozza' | 'inviata' | 'approvataTL' | 'approvata' | 'respinta' | 'chiusa';

/** Stati da cui parte ogni azione, per profilo sul progetto (schema "Stati di una riga" dell'analisi). */
const TRANSIZIONI: Record<'TL' | 'PM', Partial<Record<AzioneApprovazione, StatoRigaPerPermessi[]>>> = {
  TL: { viaLibera: ['inviata'], respingi: ['inviata'] },
  PM: { approva: ['inviata', 'approvataTL'], respingi: ['inviata', 'approvataTL', 'approvata'] },
};

/** Profilo con cui il soggetto approva sul progetto: il PMSenior sempre come PM. */
export function profiloDiApprovazione(s: Soggetto, progetto: ProgettoPerPermessi): 'TL' | 'PM' | null {
  if (!s.abilitazione || !s.risorsaId) return null;
  if (ePMSenior(s)) return 'PM';
  const profilo = profiloSulProgetto(s, progetto);
  return profilo === 'PMSenior' ? 'PM' : profilo;
}

/**
 * Può il soggetto fare l'azione sulla riga? Restituisce il motivo del no, oppure null.
 * - Nessuno agisce sulle proprie ore (decisione 3 della fase 3).
 * - TL: via libera o rifiuto delle righe inviate; PM (e PMSenior su tutti i progetti): approvazione
 *   delle righe inviate o con via libera, rifiuto anche delle approvate. Chi è TL e PM approva come PM.
 * - Righe chiuse: il mese va prima riaperto dal controller.
 */
export function motivoNegatoApprovazione(
  s: Soggetto,
  progetto: ProgettoPerPermessi,
  riga: { risorsaId: string | { toString(): string }; stato: StatoRigaPerPermessi },
  azione: AzioneApprovazione,
): string | null {
  if (s.risorsaId && id(riga.risorsaId) === s.risorsaId) return 'Non si approvano né si respingono le proprie ore';
  const profilo = profiloDiApprovazione(s, progetto);
  if (!profilo) return 'Non sei approvatore del progetto';
  if (riga.stato === 'chiusa') return 'La riga è in un mese chiuso';
  const ammessi = TRANSIZIONI[profilo][azione];
  if (!ammessi) {
    return azione === 'viaLibera' ? 'Il via libera è del TL: come PM approvi direttamente' : 'Solo il PM del progetto approva in modo definitivo';
  }
  if (!ammessi.includes(riga.stato)) return `Azione non ammessa su una riga ${DESCRIZIONE_STATO[riga.stato]}`;
  return null;
}

const DESCRIZIONE_STATO: Record<StatoRigaPerPermessi, string> = {
  bozza: 'in bozza',
  inviata: 'inviata',
  approvataTL: 'con il via libera del TL',
  approvata: 'già approvata',
  respinta: 'respinta',
  chiusa: 'chiusa',
};

/**
 * Report di un progetto (fase 4, decisione 4): scheda, indicatori, report dei costi e pianificato.
 * Lo vedono gli approvatori del progetto (TL e PM), i PMSenior e il controller.
 */
export function puoVedereReportProgetto(s: Soggetto, progetto: ProgettoPerPermessi): boolean {
  return s.ruoli.includes('controller') || ePMSenior(s) || profiloDiApprovazione(s, progetto) !== null;
}

/** Euro (costi, tariffe, stime in euro) di un progetto: PM del progetto, PMSenior e controller; mai il TL. */
export function vedeEuroProgetto(s: Soggetto, progetto: ProgettoPerPermessi): boolean {
  return s.ruoli.includes('controller') || ePMSenior(s) || profiloDiApprovazione(s, progetto) === 'PM';
}

// ---- Offerte e preventivi (fase 5, decisioni 5, 6 e 7 dell'analisi) ----

/** Dati dell'offerta che servono alle regole. */
export interface OffertaPerPermessi {
  responsabile: { utenteId: string | { toString(): string } };
  stimatori?: readonly (string | { toString(): string })[];
  /** Risorse PM (approvatori con profilo PM) del progetto nato dall'offerta vinta, se c'è (fase 5, F4). */
  pmProgetto?: readonly (string | { toString(): string })[];
}

/** Ruolo del soggetto sull'offerta: responsabile, stimatore o nessuno. */
export function ruoloSullOfferta(s: Soggetto, o: OffertaPerPermessi): 'responsabile' | 'stimatore' | null {
  if (id(o.responsabile.utenteId) === s.id) return 'responsabile';
  return (o.stimatori ?? []).some((x) => id(x) === s.id) ? 'stimatore' : null;
}

/**
 * PM del progetto nato dall'offerta: la legge per intero (euro compresi) per conoscere il perimetro del
 * progetto, ma non la modifica (deciso il 09/12/2026).
 */
export function ePmDelProgettoOfferta(s: Soggetto, o: OffertaPerPermessi): boolean {
  return !!s.risorsaId && (o.pmProgetto ?? []).some((x) => id(x) === s.risorsaId);
}

/**
 * Vede l'offerta: controller, PMSenior e commerciali tutte; PM e TL quelle dove sono responsabili o stimatori;
 * i PM del progetto nato dall'offerta.
 */
export function vedeOfferta(s: Soggetto, o: OffertaPerPermessi): boolean {
  return s.ruoli.includes('controller') || ePMSenior(s) || eCommerciale(s) || ruoloSullOfferta(s, o) !== null || ePmDelProgettoOfferta(s, o);
}

/**
 * Costi, prezzi e margini dell'offerta: il responsabile se è PM, PMSenior o commerciale, i PMSenior, il controller
 * e i PM del progetto nato dall'offerta. Mai gli stimatori (TL) né un commerciale su un'offerta altrui.
 */
export function vedeEuroOfferta(s: Soggetto, o: OffertaPerPermessi): boolean {
  if (s.ruoli.includes('controller') || ePMSenior(s) || ePmDelProgettoOfferta(s, o)) return true;
  return ruoloSullOfferta(s, o) === 'responsabile' && (eCommerciale(s) || ePMoPMSenior(s));
}

/** Testata, prezzo, sconto, contingenza, invio, nuova revisione: il responsabile e i PMSenior. */
export function modificaOfferta(s: Soggetto, o: OffertaPerPermessi): boolean {
  if (ePMSenior(s)) return true;
  return ruoloSullOfferta(s, o) === 'responsabile' && (eCommerciale(s) || ePMoPMSenior(s));
}

/** Gruppi e voci della stima (giorni): chi modifica l'offerta e gli stimatori invitati. */
export function stimaOfferta(s: Soggetto, o: OffertaPerPermessi): boolean {
  return modificaOfferta(s, o) || ruoloSullOfferta(s, o) === 'stimatore';
}

/** Chi può essere responsabile di un'offerta: commerciali, PM e PMSenior (fase 5, blocco F2). */
export function puoEssereResponsabileOfferta(s: Soggetto): boolean {
  return eCommerciale(s) || ePMoPMSenior(s);
}

/**
 * Approva o respinge una revisione: un PMSenior, anche se l'ha preparata lui (decisione 7, cambiata il
 * 30/11/2026: prima serviva un PMSenior diverso dall'autore). La firma dell'approvazione resta nello storico.
 */
export function puoApprovareRevisione(s: Soggetto, revisione: { preparataDa?: string | null }): boolean {
  void revisione;
  return ePMSenior(s);
}


// ---- Fatturazione e SAL (fase 6, decisioni 3, 9 e 15 dell'analisi) ----

/** Dati del progetto che servono alle regole della fatturazione. */
export interface ProgettoPerFatturazione extends ProgettoPerPermessi {
  clienteId?: string | { toString(): string } | null;
}

/** Il commerciale segue i clienti di cui è responsabile di almeno un'offerta (decisione 9). */
function commercialeDelCliente(s: Soggetto, p: ProgettoPerFatturazione, clientiDelCommerciale?: ReadonlySet<string>) {
  return eCommerciale(s) && p.clienteId != null && Boolean(clientiDelCommerciale?.has(String(p.clienteId)));
}

/** PM del progetto (approvatore con profilo PM) o PMSenior. */
const pmDelProgettoOSenior = (s: Soggetto, p: ProgettoPerPermessi) => profiloDiApprovazione(s, p) === 'PM';

/**
 * Vede la fatturazione del progetto (milestone, piano, rate, SAL): approvatori del progetto (TL e PM),
 * PMSenior, controller e commerciali del cliente. Gli importi sono a parte: vedeEuroFatturazione.
 */
export function vedeFatturazioneProgetto(s: Soggetto, p: ProgettoPerFatturazione, clientiDelCommerciale?: ReadonlySet<string>): boolean {
  return s.ruoli.includes('controller') || profiloDiApprovazione(s, p) !== null || commercialeDelCliente(s, p, clientiDelCommerciale);
}

/** Importi della fatturazione: PM del progetto, PMSenior, controller e commerciali del cliente; mai il TL. */
export function vedeEuroFatturazione(s: Soggetto, p: ProgettoPerFatturazione, clientiDelCommerciale?: ReadonlySet<string>): boolean {
  return s.ruoli.includes('controller') || pmDelProgettoOSenior(s, p) || commercialeDelCliente(s, p, clientiDelCommerciale);
}

/** Prepara e conferma il piano di fatturazione, dà il via libera alle rate, gestisce i SAL: PM del progetto e PMSenior. */
export function gestisceFatturazione(s: Soggetto, p: ProgettoPerPermessi): boolean {
  return pmDelProgettoOSenior(s, p);
}

/** Pianifica e segna le milestone di progetto (decisione 15): PM del progetto e PMSenior. */
export function gestisceMilestone(s: Soggetto, p: ProgettoPerPermessi): boolean {
  return pmDelProgettoOSenior(s, p);
}

/** Segna le fatture emesse e le storna (decisione 3, 09/12/2026): controller, PMSenior e PM del progetto. */
export function segnaFatturato(s: Soggetto, p: ProgettoPerPermessi): boolean {
  return s.ruoli.includes('controller') || pmDelProgettoOSenior(s, p);
}

/** Annulla una rata con motivo: PM del progetto, PMSenior e controller. */
export function annullaRata(s: Soggetto, p: ProgettoPerPermessi): boolean {
  return s.ruoli.includes('controller') || pmDelProgettoOSenior(s, p);
}

/** Corregge un piano già confermato: chi lo gestisce e il controller. */
export function correggePianoConfermato(s: Soggetto, p: ProgettoPerPermessi): boolean {
  return s.ruoli.includes('controller') || pmDelProgettoOSenior(s, p);
}

// ---- Richieste evolutive (fase 7, analisi definitiva del 21/12/2026) ----

/**
 * Risorsa del progetto: assegnata ad almeno un'attività del progetto. L'insieme delle risorse
 * (risorsaId) lo procura chi chiama, dalle attività del progetto.
 */
function risorsaDelProgetto(s: Soggetto, risorseDelProgetto?: ReadonlySet<string>) {
  return Boolean(s.risorsaId && risorseDelProgetto?.has(s.risorsaId));
}

/**
 * Vede tutte le richieste del progetto: approvatori (TL e PM), PMSenior, controller e commerciali del cliente.
 * La risorsa del progetto vede solo le richieste che ha registrato o su cui è assegnata (lo filtra il servizio).
 */
export function vedeRichiesteProgetto(s: Soggetto, p: ProgettoPerFatturazione, clientiDelCommerciale?: ReadonlySet<string>): boolean {
  return vedeFatturazioneProgetto(s, p, clientiDelCommerciale);
}

/** Registra una richiesta sul progetto (decisione 4): PM, PMSenior, TL, commerciale del cliente e risorse del progetto. */
export function registraRichiesta(
  s: Soggetto,
  p: ProgettoPerFatturazione,
  clientiDelCommerciale?: ReadonlySet<string>,
  risorseDelProgetto?: ReadonlySet<string>,
): boolean {
  return profiloDiApprovazione(s, p) !== null || commercialeDelCliente(s, p, clientiDelCommerciale) || risorsaDelProgetto(s, risorseDelProgetto);
}

/** Prende in carico, assegna, stima le giornate e cambia stato (tranne Chiusa): TL e PM del progetto, PMSenior. */
export function gestisceRichiesta(s: Soggetto, p: ProgettoPerPermessi): boolean {
  return profiloDiApprovazione(s, p) !== null;
}

/** Chiude la richiesta (decisione 11) e ne sceglie il modo di fatturazione: PM del progetto e PMSenior. */
export function chiudeRichiesta(s: Soggetto, p: ProgettoPerPermessi): boolean {
  return pmDelProgettoOSenior(s, p);
}

/** Importi delle richieste (costi, prezzi, margini): come la fatturazione, mai il TL. */
export function vedeEuroRichiesta(s: Soggetto, p: ProgettoPerFatturazione, clientiDelCommerciale?: ReadonlySet<string>): boolean {
  return vedeEuroFatturazione(s, p, clientiDelCommerciale);
}

/** Manda il preventivo di una CR e ne registra l'esito: PM del progetto, PMSenior e commerciale del cliente. */
export function gestiscePreventivo(s: Soggetto, p: ProgettoPerFatturazione, clientiDelCommerciale?: ReadonlySet<string>): boolean {
  return pmDelProgettoOSenior(s, p) || commercialeDelCliente(s, p, clientiDelCommerciale);
}

/** Approva internamente una stima sotto il margine minimo (decisione 5): solo il PMSenior. */
export function approvaStimaSottoMargine(s: Soggetto): boolean {
  return ePMSenior(s);
}

/** Modo di fatturazione e accordi della richiesta: PM del progetto e PMSenior. */
export function gestisceFatturazioneRichiesta(s: Soggetto, p: ProgettoPerPermessi): boolean {
  return pmDelProgettoOSenior(s, p);
}

/** Tabella SLA del progetto: PM del progetto e PMSenior. */
export function gestisceSla(s: Soggetto, p: ProgettoPerPermessi): boolean {
  return pmDelProgettoOSenior(s, p);
}
