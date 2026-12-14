import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import mongoose, { type Connection, type Model } from 'mongoose';
import { Utente } from '../auth/utente.schema.js';
import { CentroCosto, Cliente, Ruolo } from '../comuni/schemi/anagrafiche.schema.js';
import { Progetto } from '../comuni/schemi/progetto.schema.js';
import { Risorsa } from '../comuni/schemi/risorsa.schema.js';
import { codice as leggiCodice, corpo, data, idRotta, numero, objectId, presente, testo } from '../comuni/validazione.js';
import { AuditService, differenze } from '../infrastruttura/audit.service.js';
import { ParametriService } from '../infrastruttura/parametri.service.js';
import { PianiService } from '../fatturazione/piani/piani.service.js';
import {
  eCommerciale,
  ePmDelProgettoOfferta,
  ePMSenior,
  modificaOfferta,
  puoEssereResponsabileOfferta,
  type Soggetto,
  stimaOfferta,
  vedeEuroOfferta,
  vedeOfferta,
} from '../permessi/regole.js';
import { calcolaStima, chiaveContatore, numeroOfferta, sottoMargineMinimo, type TotaliStima } from './calcoli.js';
import { type Azione, azioniPossibili, controlliInvio, fineValidita, fotografiaTariffe, leggiEsito, notaApprovazione, scaduta } from './ciclo.js';
import { ListinoService } from './listino/listino.service.js';
import { Offerta, RevisioneOfferta, type StatoOfferta as StatoOffertaTipo, TIPI_OFFERTA } from './offerta.schema.js';
import { codiceLibero, codiceProposto, stimeManageriali } from './progetto-da-offerta.js';
import { gruppiPerCalcolo, leggiGruppi, ruoliDeiGruppi, vistaRevisione } from './stima.js';
import { documentoOfferta, esportazioneElenco, esportazioneStima, nomeStato, nomeTipo, type RevisionePerEsportazione } from './esportazioni-offerte.js';
import { leggiFiltri, pipelineSenzaValori, queryFiltri, riepilogoPipeline } from './pipeline.js';
import { fileWord } from './word.js';
import { file, type Formato } from '../consuntivazione/report/esporta.js';

type OffertaDoc = Offerta & {
  _id: mongoose.Types.ObjectId;
  creatoIl?: Date;
  creatoDa?: string;
  modificatoIl?: Date;
  /** Risorse PM del progetto nato dall'offerta (aggiunte alla lettura, non salvate). */
  pmProgetto?: string[];
};
type RevisioneDoc = RevisioneOfferta & { _id: mongoose.Types.ObjectId };

interface ParametroOfferte {
  margineMinimoPercento: number;
  validitaGiorni: number;
  motiviPerdita: string[];
}
const PARAMETRO_PREDEFINITO: ParametroOfferte = { margineMinimoPercento: 25, validitaGiorni: 60, motiviPerdita: [] };
const STATI_CHIUSI = ['vinta', 'persa', 'ritirata'];

/**
 * Offerte e stima (fase 5, blocco F2).
 * - Creazione: numero OFF-AAAA-NNNN dal contatore dell'anno, offerta e revisione 1 in bozza nella stessa transazione.
 * - Testata: responsabile e PMSenior; cliente e tipo cambiano solo in bozza; il responsabile lo cambia un PMSenior.
 * - Stima: la revisione corrente in bozza si salva con la versione letta (409 se superata). Gli stimatori
 *   cambiano solo gruppi e voci. I totali si ricalcolano nel backend a ogni salvataggio e a ogni lettura
 *   della bozza, con le tariffe valide oggi (dall'invio in approvazione, F3, restano fotografate).
 * - Riservatezza: gli euro escono solo verso chi li vede (vedeEuroOfferta); per gli altri i campi non ci sono.
 */
@Injectable()
export class OfferteService {
  constructor(
    @InjectModel(Offerta.name) private readonly offerte: Model<Offerta>,
    @InjectModel(RevisioneOfferta.name) private readonly revisioni: Model<RevisioneOfferta>,
    @InjectModel(Utente.name) private readonly utenti: Model<Utente>,
    @InjectModel(Cliente.name) private readonly clienti: Model<Cliente>,
    @InjectModel(CentroCosto.name) private readonly centri: Model<CentroCosto>,
    @InjectModel(Ruolo.name) private readonly ruoli: Model<Ruolo>,
    @InjectModel(Progetto.name) private readonly progetti: Model<Progetto>,
    @InjectModel(Risorsa.name) private readonly risorse: Model<Risorsa>,
    @InjectConnection() private readonly connection: Connection,
    private readonly listino: ListinoService,
    private readonly audit: AuditService,
    private readonly parametri: ParametriService,
    private readonly piani: PianiService,
  ) {}

  /** Persone attive da proporre come responsabile o stimatore. */
  async persone() {
    const elenco = await this.utenti.find({ attivo: true }, { email: 1, nome: 1, abilitazione: 1, ruoli: 1 }).sort({ nome: 1, email: 1 }).lean().exec();
    return elenco.map((u) => ({
      id: String(u._id),
      email: u.email,
      nome: u.nome ?? null,
      abilitazione: u.abilitazione ?? null,
      puoEssereResponsabile: puoEssereResponsabileOfferta(soggettoDi(u)),
    }));
  }

  /**
   * Elenco semplice (F2; filtri e pipeline completi in F5): commerciali, PMSenior e controller vedono tutte le
   * offerte, gli altri quelle di cui sono responsabili o stimatori. Giorni dell'ultima revisione per tutti,
   * prezzo e margine solo a chi vede gli euro di quell'offerta.
   */
  /**
   * Elenco con i filtri (F5: stato anche multiplo o "aperte"/"chiuse", cliente, responsabile, tipo, periodo sulla
   * data di creazione, testo). Commerciali, PMSenior e controller vedono tutte le offerte; gli altri quelle di cui
   * sono responsabili o stimatori e quelle dei progetti di cui sono PM. Giorni dell'ultima revisione per tutti,
   * prezzo e margine solo a chi vede gli euro di quell'offerta.
   */
  async elenco(s: Soggetto, query: Record<string, unknown>, limite = 500) {
    const q: Record<string, unknown> = queryFiltri(leggiFiltri(query));
    // Progetti nati da offerte di cui il soggetto è PM: ne vede le offerte (deciso il 09/12/2026).
    const mieiProgetti = await this.progettiDiCuiEPm(s);
    if (!(s.ruoli.includes('controller') || ePMSenior(s) || eCommerciale(s))) {
      const io = new mongoose.Types.ObjectId(s.id);
      q.$or = [{ 'responsabile.utenteId': io }, { stimatori: io }, ...(mieiProgetti.length ? [{ progettoId: { $in: mieiProgetti } }] : [])];
    }
    const offerte = await this.offerte.find(q).sort({ numero: -1 }).limit(limite).lean<OffertaDoc[]>().exec();
    const correnti = offerte.map((o) => ({ offertaId: o._id, numero: o.revisioneCorrente }));
    const revisioni = correnti.length
      ? await this.revisioni.find({ $or: correnti }, { offertaId: 1, totali: 1, stato: 1 }).lean<RevisioneDoc[]>().exec()
      : [];
    const perOfferta = new Map(revisioni.map((r) => [String(r.offertaId), r]));
    const miei = new Set(mieiProgetti.map(String));
    return offerte.map((o) => {
      const t = perOfferta.get(String(o._id))?.totali;
      const euro = vedeEuroOfferta(s, { responsabile: o.responsabile, stimatori: o.stimatori, pmProgetto: o.progettoId && miei.has(String(o.progettoId)) && s.risorsaId ? [s.risorsaId] : [] });
      return {
        ...vistaOfferta(o),
        giorniConContingenza: t?.giorniConContingenza ?? 0,
        ...(euro ? { prezzoCentesimi: t?.prezzoCentesimi ?? null, marginePercento: t?.marginePercento ?? null } : {}),
      };
    });
  }

  /** Pipeline sulle offerte filtrate (F5): valore aperto per stato, scadenze, tasso di successo. */
  async pipeline(s: Soggetto, query: Record<string, unknown>) {
    const righe = await this.elenco(s, query, 10_000);
    const r = riepilogoPipeline(
      righe.map((r) => ({
        _id: r._id,
        numero: r.numero,
        titolo: r.titolo,
        stato: r.stato,
        scadenzaRisposta: r.scadenzaRisposta,
        fineValidita: r.fineValidita,
        giorniConContingenza: r.giorniConContingenza,
        ...('prezzoCentesimi' in r ? { prezzoCentesimi: r.prezzoCentesimi } : {}),
      })),
      oggiUtc(),
    );
    // Chi non vede gli importi di nessuna offerta riceve solo numeri e giorni.
    return righe.some((x) => 'prezzoCentesimi' in x) ? r : pipelineSenzaValori(r);
  }

  /** Elenco filtrato in Excel o CSV (F5), con gli stessi permessi dell'elenco. */
  async esportaElenco(s: Soggetto, query: Record<string, unknown>, formato: Formato) {
    const righe = await this.elenco(s, query, 10_000);
    const [clienti, utenti] = await Promise.all([
      this.clienti.find({ _id: { $in: [...new Set(righe.map((r) => r.clienteId))] } }, { ragioneSociale: 1 }).lean().exec(),
      this.utenti.find({ _id: { $in: [...new Set(righe.map((r) => r.responsabile.utenteId))] } }, { nome: 1, email: 1 }).lean().exec(),
    ]);
    const nc = new Map(clienti.map((c) => [String(c._id), c.ragioneSociale]));
    const nu = new Map(utenti.map((u) => [String(u._id), u.nome || u.email]));
    const esito = (e: { stato: string; motivo?: string | null; nota?: string | null } | null) =>
      e ? [e.motivo, e.nota].filter(Boolean).join(' · ') : '';
    const f = leggiFiltri(query);
    const note = [
      [
        f.stati?.length ? `stato: ${f.stati.map(nomeStato).join(', ')}` : '',
        f.tipo ? `tipo: ${nomeTipo(f.tipo)}` : '',
        f.da || f.a ? `create dal ${f.da ? f.da.toISOString().slice(0, 10) : '…'} al ${f.a ? f.a.toISOString().slice(0, 10) : '…'}` : '',
        f.testo ? `testo: "${f.testo}"` : '',
        f.clienteId ? `cliente: ${nc.get(String(f.clienteId)) ?? ''}` : '',
        f.responsabileId ? `responsabile: ${nu.get(String(f.responsabileId)) ?? ''}` : '',
      ]
        .filter(Boolean)
        .join(' · ') || 'Tutte le offerte visibili',
    ];
    const e = esportazioneElenco(
      righe.map((r) => ({
        numero: r.numero,
        cliente: nc.get(r.clienteId) ?? '',
        titolo: r.titolo,
        tipo: r.tipo,
        stato: r.stato,
        responsabile: nu.get(r.responsabile.utenteId) ?? '',
        creatoIl: r.creatoIl,
        scadenzaRisposta: r.scadenzaRisposta,
        inviataIl: r.inviataIl,
        fineValidita: r.fineValidita,
        scaduta: r.scaduta,
        esito: esito(r.esito),
        giorniConContingenza: r.giorniConContingenza,
        ...('prezzoCentesimi' in r ? { prezzoCentesimi: r.prezzoCentesimi, marginePercento: r.marginePercento } : {}),
      })),
      note,
    );
    return file(e, formato);
  }

  /**
   * Una revisione in Excel (stima: chi la vede; importi solo a chi vede gli euro) o il documento d'offerta in
   * Word (solo a chi vede gli euro, da una revisione approvata, inviata o superata; mai costi né margini).
   */
  async esportaRevisione(s: Soggetto, id: string, n: string, formato: unknown) {
    if (formato !== 'xlsx' && formato !== 'docx') throw new BadRequestException('formato: xlsx (stima) oppure docx (documento d\'offerta)');
    const o = await this.trovaVisibile(s, id);
    const rev = await this.trovaRevisione(o, n);
    const vista = await this.vista(s, o, rev);
    const [cliente, ruoli] = await Promise.all([
      this.clienti.findById(o.clienteId, { ragioneSociale: 1 }).lean().exec(),
      this.ruoli.find({ _id: { $in: ruoliDeiGruppi(rev.gruppi) } }, { codice: 1, descrizione: 1 }).lean().exec(),
    ]);
    const nr = new Map(ruoli.map((r) => [String(r._id), r.descrizione || r.codice]));
    const nomeRuolo = (x: string) => nr.get(x) ?? '?';
    const perEsportazione = { numero: o.numero, titolo: o.titolo, tipo: o.tipo, cliente: cliente?.ragioneSociale ?? '', descrizione: o.descrizione ?? null, validitaGiorni: o.validitaGiorni ?? null, inviataIl: rev.inviataIl ?? null };
    const revisione = { ...vista, dataRiferimento: rev.dataRiferimento ?? null } as unknown as RevisionePerEsportazione;
    if (formato === 'xlsx') return file(esportazioneStima(perEsportazione, revisione, nomeRuolo), 'xlsx');
    if (!vedeEuroOfferta(s, o)) throw new ForbiddenException('Il documento d\'offerta contiene i prezzi: lo scarica chi vede gli importi dell\'offerta');
    if (!['approvata', 'inviata', 'superata'].includes(rev.stato)) throw new ConflictException(`Il documento d'offerta si prepara da una revisione approvata o inviata (questa è ${nomeStato(rev.stato).toLowerCase()})`);
    return fileWord(documentoOfferta(perEsportazione, revisione, nomeRuolo, oggiUtc()), `${o.numero}-rev${rev.numero}.docx`);
  }

  async crea(s: Soggetto, body: unknown) {
    const c = corpo(body);
    const param = await this.parametroOfferte();
    const responsabileId = presente(c, 'responsabileId') && c.responsabileId !== s.id ? objectId(c.responsabileId, 'responsabileId', true)! : new mongoose.Types.ObjectId(s.id);
    if (String(responsabileId) !== s.id && !ePMSenior(s)) throw new ForbiddenException('Solo un PMSenior assegna l\'offerta a un altro responsabile');
    const dati = {
      ...(await this.datiTestata(c, { nuova: true })),
      responsabile: { utenteId: await this.controllaResponsabile(responsabileId) },
      stato: 'bozza' as const,
      revisioneCorrente: 1,
      versione: 1,
      inviataIl: null,
      esito: null,
      progettoId: null,
    };
    dati.stimatori = await this.controllaStimatori(dati.stimatori ?? [], responsabileId);
    if (dati.validitaGiorni == null) dati.validitaGiorni = param.validitaGiorni;
    const anno = new Date().getUTCFullYear();
    return this.connection.transaction(async (session) => {
      const contatore = await this.connection.collection<{ _id: string; valore: number }>('contatori').findOneAndUpdate(
        { _id: chiaveContatore(anno) },
        { $inc: { valore: 1 } },
        { upsert: true, returnDocument: 'after', session },
      );
      const [offerta] = await this.offerte.create([{ ...dati, numero: numeroOfferta(anno, contatore!.valore) }], { session });
      const totali = calcolaStima({ tipo: offerta.tipo, gruppi: [], contingenzaPercento: 0, scontoPercento: 0, oreGiorno: 8, tariffe: new Map() });
      await this.revisioni.create([{ offertaId: offerta._id, numero: 1, stato: 'bozza', gruppi: [], contingenzaPercento: 0, scontoPercento: 0, totali, versione: 1 }], { session });
      await this.audit.registra({ collezione: 'offerte', documentoId: offerta._id, operazione: 'creazione', dopo: { numero: offerta.numero, titolo: offerta.titolo, tipo: offerta.tipo } }, session);
      return vistaOfferta(offerta.toObject() as OffertaDoc);
    });
  }

  /** Testata, revisione corrente e permessi di chi legge. */
  async dettaglio(s: Soggetto, id: string) {
    const o = await this.trovaVisibile(s, id);
    const [corrente, elenco] = await Promise.all([
      this.revisioni.findOne({ offertaId: o._id, numero: o.revisioneCorrente }).lean<RevisioneDoc>().exec(),
      this.revisioni.find({ offertaId: o._id }, { numero: 1, stato: 1, inviataIl: 1, totali: 1 }).sort({ numero: 1 }).lean<RevisioneDoc[]>().exec(),
    ]);
    const euro = vedeEuroOfferta(s, o);
    const progetto = o.progettoId ? await this.progetti.findById(o.progettoId, { codice: 1, titolo: 1 }).lean().exec() : null;
    return {
      offerta: vistaOfferta(o),
      progetto: progetto ? { _id: String(progetto._id), codice: progetto.codice, titolo: progetto.titolo } : null,
      revisione: corrente ? await this.vista(s, o, corrente) : null,
      revisioni: elenco.map((r) => ({
        numero: r.numero,
        stato: r.stato,
        inviataIl: r.inviataIl ?? null,
        giorniConContingenza: r.totali?.giorniConContingenza ?? 0,
        ...(euro ? { prezzoCentesimi: r.totali?.prezzoCentesimi ?? null, marginePercento: r.totali?.marginePercento ?? null } : {}),
      })),
      permessi: { modifica: modificaOfferta(s, o), stima: stimaOfferta(s, o), vedeEuro: euro, cambiaResponsabile: ePMSenior(s), pmProgetto: ePmDelProgettoOfferta(s, o) && !modificaOfferta(s, o) },
      azioni: azioniPossibili(s, o, corrente),
      notaAzioni: notaApprovazione(s, o, corrente),
      motiviPerdita: (await this.parametroOfferte()).motiviPerdita,
    };
  }

  async revisione(s: Soggetto, id: string, n: string) {
    const o = await this.trovaVisibile(s, id);
    return this.vista(s, o, await this.trovaRevisione(o, n));
  }

  async modificaTestata(s: Soggetto, id: string, body: unknown) {
    const o = await this.trovaVisibile(s, id);
    if (!modificaOfferta(s, o)) throw new ForbiddenException('Modificano l\'offerta il responsabile e i PMSenior');
    if (STATI_CHIUSI.includes(o.stato)) throw new ConflictException(`L'offerta è ${o.stato}: non si modifica più`);
    const c = corpo(body);
    const versione = numero(c.versione, 'versione', { intero: true, obbligatorio: true })!;
    const $set: Record<string, unknown> = await this.datiTestata(c, { nuova: false });
    if (o.stato !== 'bozza' && (('clienteId' in $set && String($set.clienteId) !== String(o.clienteId)) || ('tipo' in $set && $set.tipo !== o.tipo))) {
      throw new ConflictException('Cliente e tipo si cambiano solo finché l\'offerta è in bozza');
    }
    let responsabileId = o.responsabile.utenteId;
    if (presente(c, 'responsabileId') && String(c.responsabileId) !== String(o.responsabile.utenteId)) {
      if (!ePMSenior(s)) throw new ForbiddenException('Il responsabile lo cambia un PMSenior');
      responsabileId = await this.controllaResponsabile(objectId(c.responsabileId, 'responsabileId', true)!);
      $set.responsabile = { utenteId: responsabileId };
    }
    if ('stimatori' in $set) $set.stimatori = await this.controllaStimatori($set.stimatori as mongoose.Types.ObjectId[], responsabileId);
    else if ($set.responsabile) $set.stimatori = o.stimatori.filter((x) => String(x) !== String(responsabileId));
    return this.connection.transaction(async (session) => {
      const dopo = await this.offerte
        .findOneAndUpdate({ _id: o._id, versione }, { $set, $inc: { versione: 1 } }, { returnDocument: 'after', session })
        .lean<OffertaDoc>()
        .exec();
      if (!dopo) throw conflitto();
      const diff = differenze(o, $set);
      if (diff) await this.audit.registra({ collezione: 'offerte', documentoId: o._id, operazione: 'modifica', ...diff }, session);
      return vistaOfferta(dopo);
    });
  }

  /**
   * Salva la bozza della revisione corrente. Responsabile e PMSenior cambiano tutto; gli stimatori solo i
   * gruppi (con le loro voci) e ricevono 403 se mandano altro.
   */
  async salvaRevisione(s: Soggetto, id: string, n: string, body: unknown) {
    const o = await this.trovaVisibile(s, id);
    if (!stimaOfferta(s, o)) throw new ForbiddenException('Stimano il responsabile, i PMSenior e gli stimatori invitati');
    const rev = await this.trovaRevisione(o, n);
    if (rev.numero !== o.revisioneCorrente || rev.stato !== 'bozza') throw new ConflictException(`La revisione ${rev.numero} è ${rev.stato}: si modifica solo la revisione corrente in bozza`);
    const c = corpo(body);
    const versione = numero(c.versione, 'versione', { intero: true, obbligatorio: true })!;
    const completo = modificaOfferta(s, o);
    const campiEconomici = ['contingenzaPercento', 'scontoPercento', 'prezzoACorpoCentesimi', 'condizioni'].filter((k) => presente(c, k));
    if (!completo && campiEconomici.length) throw new ForbiddenException(`Gli stimatori modificano solo gruppi e voci (${campiEconomici.join(', ')})`);

    const $set: Record<string, unknown> = {};
    if (presente(c, 'gruppi')) {
      const ruoli = new Set((await this.ruoli.find({}, { _id: 1 }).lean().exec()).map((r) => String(r._id)));
      $set.gruppi = leggiGruppi(c.gruppi, ruoli);
    }
    if (presente(c, 'contingenzaPercento')) $set.contingenzaPercento = numero(c.contingenzaPercento, 'contingenzaPercento', { min: 0, max: 100, obbligatorio: true });
    if (presente(c, 'scontoPercento')) $set.scontoPercento = numero(c.scontoPercento, 'scontoPercento', { min: 0, max: 100, obbligatorio: true });
    if (presente(c, 'prezzoACorpoCentesimi')) {
      const p = numero(c.prezzoACorpoCentesimi, 'prezzoACorpoCentesimi', { min: 0, max: 100_000_000_000, intero: true }) ?? null;
      if (p !== null && o.tipo !== 'corpo') throw new BadRequestException('prezzoACorpoCentesimi: solo per le offerte a corpo');
      $set.prezzoACorpoCentesimi = p;
    }
    if (presente(c, 'condizioni')) $set.condizioni = testo(c.condizioni, 'condizioni', { max: 20_000 }) ?? null;

    const nuova: RevisioneDoc = Object.assign({}, rev, $set);
    const totali = await this.calcolaTotali(o, nuova);
    $set.totali = totali;
    return this.connection.transaction(async (session) => {
      const dopo = await this.revisioni
        .findOneAndUpdate({ _id: rev._id, versione, stato: 'bozza' }, { $set, $inc: { versione: 1 } }, { returnDocument: 'after', session })
        .lean<RevisioneDoc>()
        .exec();
      if (!dopo) throw conflitto();
      const diff = differenze(riassunto(rev), riassunto(dopo));
      if (diff) await this.audit.registra({ collezione: 'offerte_revisioni', documentoId: rev._id, operazione: 'modifica', ...diff }, session);
      return this.vistaConTotali(s, o, dopo, totali);
    });
  }

  // ---- Ciclo di vita (F3) ----

  /**
   * Bozza → In approvazione (responsabile o PMSenior): controlli (stima, tariffe, prezzo), poi fotografia di
   * tariffe e totali alla data di oggi e firma di chi l'ha preparata. `versione` = quella della stima che si vede.
   */
  async inviaInApprovazione(s: Soggetto, id: string, n: string, body: unknown) {
    const o = await this.trovaVisibile(s, id);
    const rev = await this.revisioneDaGuidare(s, o, n, 'inviaInApprovazione');
    const versione = numero(corpo(body).versione, 'versione', { intero: true, obbligatorio: true })!;
    const { totali, tariffe, data: oggi } = await this.calcolaConTariffe(o, rev);
    const nomi = new Map((await this.ruoli.find({ _id: { $in: ruoliDeiGruppi(rev.gruppi) } }, { codice: 1 }).lean().exec()).map((r) => [String(r._id), r.codice]));
    const problemi = controlliInvio(o.tipo, totali, rev.prezzoACorpoCentesimi, (r) => nomi.get(r) ?? r);
    if (problemi.length) throw new BadRequestException({ message: problemi.join(' '), problemi });
    await this.connection.transaction(async (session) => {
      const fatta = await this.revisioni
        .updateOne(
          { _id: rev._id, stato: 'bozza', versione },
          { $set: { stato: 'inApprovazione', totali, tariffe: fotografiaTariffe(totali, tariffe), dataRiferimento: oggi, preparataDa: s.id, rifiuto: null, approvazione: null }, $inc: { versione: 1 } },
          { session },
        )
        .exec();
      if (!fatta.modifiedCount) throw conflitto();
      await this.passaggio(o, 'bozza', 'inApprovazione', {}, session, { revisione: rev.numero, prezzoCentesimi: totali.prezzoCentesimi, marginePercento: totali.marginePercento });
    });
    return this.dettaglio(s, id);
  }

  /**
   * In approvazione → Approvata (nota obbligatoria sotto il margine minimo) oppure → Bozza con il motivo del
   * rifiuto (le tariffe si ricalcolano di nuovo da oggi). Un PMSenior, anche se ha preparato lui la revisione.
   */
  async esitoApprovazione(s: Soggetto, id: string, n: string, body: unknown) {
    const o = await this.trovaVisibile(s, id);
    const c = corpo(body);
    const approva = c.decisione === 'approva';
    if (!approva && c.decisione !== 'respingi') throw new BadRequestException('decisione: approva o respingi');
    const rev = await this.revisioneDaGuidare(s, o, n, approva ? 'approva' : 'respingi');
    const versione = numero(c.versione, 'versione', { intero: true, obbligatorio: true })!;
    const firma = { da: s.id, il: new Date() };
    let $set: Record<string, unknown>;
    if (approva) {
      const nota = testo(c.nota, 'nota', { max: 2000 }) ?? null;
      const param = await this.parametroOfferte();
      if (rev.totali && sottoMargineMinimo(rev.totali, param.margineMinimoPercento) && !nota) {
        throw new BadRequestException(`nota: obbligatoria, il margine (${rev.totali.marginePercento}%) è sotto il minimo del ${param.margineMinimoPercento}%`);
      }
      $set = { stato: 'approvata', approvazione: { ...firma, nota } };
    } else {
      const motivo = testo(c.motivo, 'motivo', { obbligatorio: true, max: 2000 })!;
      $set = { stato: 'bozza', rifiuto: { ...firma, motivo }, tariffe: null, dataRiferimento: null, preparataDa: null };
    }
    await this.connection.transaction(async (session) => {
      const fatta = await this.revisioni.updateOne({ _id: rev._id, stato: 'inApprovazione', versione }, { $set, $inc: { versione: 1 } }, { session }).exec();
      if (!fatta.modifiedCount) throw conflitto();
      await this.passaggio(o, 'inApprovazione', approva ? 'approvata' : 'bozza', {}, session, {
        revisione: rev.numero,
        ...(approva ? { nota: ($set.approvazione as { nota: string | null }).nota } : { motivo: ($set.rifiuto as { motivo: string }).motivo }),
      });
    });
    return this.dettaglio(s, id);
  }

  /** Approvata → Inviata al cliente con la data d'invio (oggi se manca): da qui parte la validità e la revisione è congelata. */
  async segnaInviata(s: Soggetto, id: string, body: unknown) {
    const o = await this.trovaVisibile(s, id);
    const rev = await this.revisioneDaGuidare(s, o, String(o.revisioneCorrente), 'segnaInviata');
    const il = data(corpo(body).data, 'data') ?? oggiUtc();
    if (il.getTime() > oggiUtc().getTime()) throw new BadRequestException('data: non può essere nel futuro');
    await this.connection.transaction(async (session) => {
      const fatta = await this.revisioni.updateOne({ _id: rev._id, stato: 'approvata' }, { $set: { stato: 'inviata', inviataIl: il }, $inc: { versione: 1 } }, { session }).exec();
      if (!fatta.modifiedCount) throw conflitto();
      await this.passaggio(o, 'approvata', 'inviata', { inviataIl: il }, session, { revisione: rev.numero, inviataIl: il.toISOString().slice(0, 10) });
    });
    return this.dettaglio(s, id);
  }

  /** Inviata → Bozza con una nuova revisione, copia dell'ultima (stessi id di gruppi e voci); la precedente diventa superata. */
  async nuovaRevisione(s: Soggetto, id: string) {
    const o = await this.trovaVisibile(s, id);
    const rev = await this.revisioneDaGuidare(s, o, String(o.revisioneCorrente), 'nuovaRevisione');
    const copia = {
      offertaId: o._id,
      numero: rev.numero + 1,
      stato: 'bozza' as const,
      gruppi: rev.gruppi,
      contingenzaPercento: rev.contingenzaPercento,
      scontoPercento: rev.scontoPercento,
      prezzoACorpoCentesimi: rev.prezzoACorpoCentesimi ?? null,
      condizioni: rev.condizioni ?? null,
      versione: 1,
    };
    const totali = await this.calcolaTotali(o, copia as RevisioneDoc);
    await this.connection.transaction(async (session) => {
      const fatta = await this.revisioni.updateOne({ _id: rev._id, stato: 'inviata' }, { $set: { stato: 'superata' } }, { session }).exec();
      if (!fatta.modifiedCount) throw conflitto();
      await this.revisioni.create([{ ...copia, totali }], { session });
      await this.passaggio(o, 'inviata', 'bozza', { revisioneCorrente: copia.numero, inviataIl: null }, session, { revisione: copia.numero, copiaDi: rev.numero });
    });
    return this.dettaglio(s, id);
  }

  /** Esito: vinta o persa (con motivo) dopo l'invio, oppure ritirata da ogni stato aperto. Responsabile e PMSenior. */
  async esito(s: Soggetto, id: string, body: unknown) {
    const o = await this.trovaVisibile(s, id);
    if (!modificaOfferta(s, o)) throw new ForbiddenException('L\'esito lo segnano il responsabile e i PMSenior');
    const c = corpo(body);
    const param = await this.parametroOfferte();
    const e = leggiEsito(c, o.stato, param.motiviPerdita);
    const il = data(c.data, 'data') ?? oggiUtc();
    await this.connection.transaction(async (session) => {
      await this.passaggio(o, o.stato, e.stato, { esito: { ...e, data: il, da: s.id } }, session, { motivo: e.motivo, nota: e.nota, data: il.toISOString().slice(0, 10) });
    });
    return this.dettaglio(s, id);
  }

  // ---- Dall'offerta vinta al progetto (F4) ----

  /**
   * Anteprima del progetto da creare: codice proposto (libero), titolo, descrizione e cliente dell'offerta,
   * centro di costo previsto, PM proposto (il responsabile, se è PM o PMSenior con una risorsa) e stime
   * manageriali dall'ultima revisione inviata. Elenco dei PM tra cui scegliere. Nessuna attività: le definisce il
   * PM (deciso il 09/12/2026).
   */
  async anteprimaProgetto(s: Soggetto, id: string) {
    const { o, rev } = await this.offertaPerProgetto(s, id);
    const [cliente, pmPossibili] = await Promise.all([this.clienti.findById(o.clienteId, { codice: 1, ragioneSociale: 1 }).lean().exec(), this.pmPossibili()]);
    const base = codiceProposto(cliente?.codice, o.numero);
    const usati = new Set((await this.progetti.find({ codice: new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) }, { codice: 1 }).lean().exec()).map((p) => p.codice));
    const responsabile = await this.utenti.findById(o.responsabile.utenteId, { risorsaId: 1 }).lean().exec();
    const pmProposto = pmPossibili.find((p) => p.risorsaId === String(responsabile?.risorsaId ?? ''))?.risorsaId ?? null;
    return {
      offerta: { _id: String(o._id), numero: o.numero, titolo: o.titolo, revisione: rev.numero },
      proposta: {
        codice: codiceLibero(base, usati),
        titolo: o.titolo,
        descrizione: o.descrizione ?? null,
        clienteId: String(o.clienteId),
        cliente: cliente?.ragioneSociale ?? null,
        centroCostoId: o.centroCostoId ? String(o.centroCostoId) : null,
        pmRisorsaId: pmProposto,
        stime: stimeManageriali(rev.totali!),
      },
      pmPossibili,
    };
  }

  /**
   * Crea il progetto In valutazione, senza attività, con le correzioni dell'anteprima, in una transazione: prima
   * collega il progetto all'offerta (solo se non lo è già: un secondo tentativo riceve 409), poi crea il progetto.
   */
  async creaProgetto(s: Soggetto, id: string, body: unknown) {
    const anteprima = await this.anteprimaProgetto(s, id);
    const { o, rev } = await this.offertaPerProgetto(s, id);
    const p = anteprima.proposta;
    const c = corpo(body);
    const codice = presente(c, 'codice') ? leggiCodice(c.codice) : p.codice;
    const titolo = presente(c, 'titolo') ? testo(c.titolo, 'titolo', { obbligatorio: true, max: 200 })! : p.titolo;
    const descrizione = presente(c, 'descrizione') ? (testo(c.descrizione, 'descrizione', { max: 2000 }) ?? null) : p.descrizione;
    const centroCostoId = objectId(presente(c, 'centroCostoId') ? c.centroCostoId : p.centroCostoId, 'centroCostoId', true)!;
    if (!(await this.centri.exists({ _id: centroCostoId, attivo: true }))) throw new BadRequestException('centroCostoId: centro di costo inesistente o non attivo');
    const pm = String(presente(c, 'pmRisorsaId') ? c.pmRisorsaId : (p.pmRisorsaId ?? ''));
    if (!anteprima.pmPossibili.some((x) => x.risorsaId === pm)) throw new BadRequestException('pmRisorsaId: scegli il PM del progetto tra i PM e i PMSenior con una risorsa');
    if (presente(c, 'attivita')) throw new BadRequestException('attivita: il progetto dall\'offerta nasce senza attività; le definisce il PM');
    if (await this.progetti.exists({ codice })) throw new ConflictException(`Esiste già un progetto con codice ${codice}`);

    const progettoId = new mongoose.Types.ObjectId();
    const dati = {
      _id: progettoId,
      codice,
      titolo,
      ...(descrizione ? { descrizione } : {}),
      clienteId: new mongoose.Types.ObjectId(p.clienteId),
      centroCostoId,
      stato: 'inValutazione' as const,
      percentualeCompletamento: 0,
      soloSuAttivita: false,
      approvatori: [{ risorsaId: new mongoose.Types.ObjectId(pm), profilo: 'PM' as const }],
      stime: p.stime,
      offertaId: new mongoose.Types.ObjectId(anteprima.offerta._id),
    };
    try {
      await this.connection.transaction(async (session) => {
        const collegata = await this.offerte
          .updateOne({ _id: dati.offertaId, stato: 'vinta', progettoId: null }, { $set: { progettoId }, $inc: { versione: 1 } }, { session })
          .exec();
        if (!collegata.modifiedCount) throw new ConflictException('Il progetto di questa offerta è già stato creato');
        await this.progetti.create([dati], { session });
        await this.audit.registra({ collezione: 'progetti', documentoId: progettoId, operazione: 'creazione', dopo: { ...dati, daOfferta: anteprima.offerta.numero } }, session);
        await this.audit.registra({ collezione: 'offerte', documentoId: dati.offertaId, operazione: 'progetto', dopo: { progettoId, codice } }, session);
        // Fase 6 (G2, RF-02): con il progetto nasce la bozza del piano di fatturazione, dal tipo dell'offerta.
        await this.piani.creaDaOfferta(
          progettoId,
          dati.offertaId,
          {
            numero: o.numero,
            tipo: o.tipo,
            scontoPercento: rev.scontoPercento,
            prezzoCentesimi: rev.totali!.prezzoCentesimi,
            giorniConContingenza: rev.totali!.giorniConContingenza,
            tariffe: (rev.tariffe ?? []).map((t) => ({ ruoloId: t.ruoloId, venditaCentesimiGiorno: t.venditaCentesimiGiorno })),
          },
          session,
        );
      });
    } catch (e) {
      if ((e as { code?: number }).code === 11000) throw new ConflictException(`Esiste già un progetto con codice ${codice}`);
      throw e;
    }
    return { progetto: { _id: String(progettoId), codice, titolo }, dettaglio: await this.dettaglio(s, id) };
  }

  /** Offerta vinta, senza progetto, guidata dal soggetto; con la revisione inviata da cui prendere i dati. */
  private async offertaPerProgetto(s: Soggetto, id: string) {
    const o = await this.trovaVisibile(s, id);
    if (!modificaOfferta(s, o)) throw new ForbiddenException('Il progetto dall\'offerta lo creano il responsabile e i PMSenior');
    if (o.progettoId) throw new ConflictException('Il progetto di questa offerta è già stato creato');
    if (o.stato !== 'vinta') throw new ConflictException(`Il progetto si crea da un'offerta vinta (questa è ${o.stato})`);
    const rev = await this.trovaRevisione(o, String(o.revisioneCorrente));
    if (rev.stato !== 'inviata' || !rev.totali) throw new ConflictException(`La revisione ${rev.numero} non è quella inviata al cliente`);
    return { o, rev };
  }

  /** PM possibili per il progetto: utenti attivi PM o PMSenior con una risorsa collegata, con il nome della risorsa. */
  private async pmPossibili() {
    const utenti = await this.utenti.find({ attivo: true, abilitazione: { $in: ['PM', 'PMSenior'] }, risorsaId: { $ne: null } }, { risorsaId: 1, abilitazione: 1 }).lean().exec();
    const risorse = await this.risorse.find({ _id: { $in: utenti.map((u) => u.risorsaId) } }, { nome: 1, cognome: 1 }).lean().exec();
    const nomi = new Map(risorse.map((r) => [String(r._id), `${r.cognome} ${r.nome}`.trim()]));
    return utenti
      .filter((u) => nomi.has(String(u.risorsaId)))
      .map((u) => ({ risorsaId: String(u.risorsaId), nome: nomi.get(String(u.risorsaId))!, abilitazione: u.abilitazione }))
      .sort((a, b) => a.nome.localeCompare(b.nome));
  }

  // ---- Parte interna ----

  /** Revisione corrente se l'azione è tra quelle possibili per il soggetto; altrimenti 403 o 409 spiegati. */
  private async revisioneDaGuidare(s: Soggetto, o: OffertaDoc, n: string, azione: Azione) {
    const rev = await this.trovaRevisione(o, n);
    if (rev.numero !== o.revisioneCorrente) throw new ConflictException(`La revisione ${rev.numero} non è più la corrente`);
    if (azioniPossibili(s, o, rev).includes(azione)) return rev;
    if (azione === 'approva' || azione === 'respingi') {
      if (!ePMSenior(s)) throw new ForbiddenException('Approva o respinge un PMSenior');
    } else if (!modificaOfferta(s, o)) {
      throw new ForbiddenException('Questa azione la fanno il responsabile e i PMSenior');
    }
    throw new ConflictException(`L'offerta è ${o.stato} (revisione ${rev.stato}): questa azione ora non si può fare`);
  }

  /** Cambio di stato dell'offerta (409 se nel frattempo è cambiato), con la voce nello storico. */
  private async passaggio(
    o: OffertaDoc,
    da: StatoOffertaTipo,
    a: StatoOffertaTipo,
    altri: Record<string, unknown>,
    session: mongoose.ClientSession,
    dettagli: Record<string, unknown>,
  ) {
    const fatta = await this.offerte.updateOne({ _id: o._id, stato: da }, { $set: { stato: a, ...altri }, $inc: { versione: 1 } }, { session }).exec();
    if (!fatta.modifiedCount) throw conflitto();
    await this.audit.registra({ collezione: 'offerte', documentoId: o._id, operazione: `stato: ${a}`, prima: { stato: da }, dopo: { stato: a, ...dettagli } }, session);
  }

  private async vista(s: Soggetto, o: OffertaDoc, rev: RevisioneDoc) {
    const totali = rev.stato === 'bozza' ? await this.calcolaTotali(o, rev) : rev.totali!;
    return this.vistaConTotali(s, o, rev, totali);
  }

  private async vistaConTotali(s: Soggetto, o: OffertaDoc, rev: RevisioneDoc, totali: TotaliStima) {
    const euro = vedeEuroOfferta(s, o);
    const param = euro ? await this.parametroOfferte() : PARAMETRO_PREDEFINITO;
    return vistaRevisione(rev, totali, euro, param.margineMinimoPercento);
  }

  /** Totali della revisione con le tariffe valide oggi per il cliente dell'offerta. */
  private async calcolaTotali(o: OffertaDoc, rev: RevisioneDoc): Promise<TotaliStima> {
    return (await this.calcolaConTariffe(o, rev)).totali;
  }

  /** Totali e tariffe usate (con la provenienza della vendita), alla data di oggi. */
  private async calcolaConTariffe(o: OffertaDoc, rev: RevisioneDoc) {
    const oggi = oggiUtc();
    const [tariffe, oreGiorno] = await Promise.all([
      this.listino.tariffePerStima(ruoliDeiGruppi(rev.gruppi), o.clienteId, oggi),
      this.parametri.leggi<number>('oreGiorno', 8),
    ]);
    const totali = calcolaStima({
      tipo: o.tipo,
      gruppi: gruppiPerCalcolo(rev.gruppi),
      contingenzaPercento: rev.contingenzaPercento,
      scontoPercento: rev.scontoPercento,
      prezzoACorpoCentesimi: rev.prezzoACorpoCentesimi,
      oreGiorno,
      tariffe,
    });
    return { totali, tariffe, data: oggi };
  }

  /** Campi della testata presenti nel corpo, controllati. */
  private async datiTestata(c: Record<string, unknown>, { nuova }: { nuova: boolean }) {
    const d: Record<string, unknown> & { stimatori?: mongoose.Types.ObjectId[]; validitaGiorni?: number | null } = {};
    const chiede = (k: string) => nuova || presente(c, k);
    if (chiede('clienteId')) {
      const cliente = objectId(c.clienteId, 'clienteId', true)!;
      if (!(await this.clienti.exists({ _id: cliente }))) throw new BadRequestException('clienteId: cliente inesistente');
      d.clienteId = cliente;
    }
    if (chiede('titolo')) d.titolo = testo(c.titolo, 'titolo', { obbligatorio: true, max: 200 });
    if (chiede('descrizione')) d.descrizione = testo(c.descrizione, 'descrizione', { max: 5000 }) ?? null;
    if (chiede('tipo')) {
      if (!TIPI_OFFERTA.includes(c.tipo as never)) throw new BadRequestException(`tipo: uno tra ${TIPI_OFFERTA.join(', ')}`);
      d.tipo = c.tipo;
    }
    if (chiede('centroCostoId')) {
      const centro = objectId(c.centroCostoId, 'centroCostoId') ?? null;
      if (centro && !(await this.centri.exists({ _id: centro }))) throw new BadRequestException('centroCostoId: centro di costo inesistente');
      d.centroCostoId = centro;
    }
    if (chiede('dataRichiesta')) d.dataRichiesta = data(c.dataRichiesta, 'dataRichiesta') ?? null;
    if (chiede('scadenzaRisposta')) d.scadenzaRisposta = data(c.scadenzaRisposta, 'scadenzaRisposta') ?? null;
    if (chiede('validitaGiorni')) d.validitaGiorni = numero(c.validitaGiorni, 'validitaGiorni', { min: 1, max: 365, intero: true }) ?? null;
    if (chiede('stimatori')) {
      const v = c.stimatori ?? [];
      if (!Array.isArray(v)) throw new BadRequestException('stimatori: deve essere un elenco');
      d.stimatori = v.map((x, i) => objectId(x, `stimatori[${i}]`, true)!);
    }
    return d;
  }

  private async controllaResponsabile(id: mongoose.Types.ObjectId) {
    const u = await this.utenti.findOne({ _id: id, attivo: true }, { abilitazione: 1, ruoli: 1 }).lean().exec();
    if (!u || !puoEssereResponsabileOfferta(soggettoDi(u))) throw new BadRequestException('responsabileId: deve essere un commerciale, un PM o un PMSenior attivo');
    return id;
  }

  private async controllaStimatori(ids: mongoose.Types.ObjectId[], responsabileId: mongoose.Types.ObjectId) {
    const unici = [...new Map(ids.filter((x) => String(x) !== String(responsabileId)).map((x) => [String(x), x])).values()];
    if (unici.length > 30) throw new BadRequestException('stimatori: al massimo 30');
    const attivi = await this.utenti.countDocuments({ _id: { $in: unici }, attivo: true }).exec();
    if (attivi !== unici.length) throw new BadRequestException('stimatori: utenti inesistenti o non attivi');
    return unici;
  }

  private async trovaVisibile(s: Soggetto, id: string) {
    const _id = idRotta(id);
    const o = _id ? await this.offerte.findById(_id).lean<OffertaDoc>().exec() : null;
    if (o?.progettoId) {
      const p = await this.progetti.findById(o.progettoId, { approvatori: 1 }).lean().exec();
      o.pmProgetto = (p?.approvatori ?? []).filter((a) => a.profilo === 'PM').map((a) => String(a.risorsaId));
    }
    // Chi non la vede riceve 404 come se non esistesse: non si scopre nemmeno il numero.
    if (!o || !vedeOfferta(s, o)) throw new NotFoundException(`Offerta ${id} non trovata`);
    return o;
  }

  /** Progetti nati da un'offerta in cui il soggetto è approvatore con profilo PM. */
  private async progettiDiCuiEPm(s: Soggetto): Promise<mongoose.Types.ObjectId[]> {
    if (!s.risorsaId || !mongoose.isValidObjectId(s.risorsaId)) return [];
    const r = new mongoose.Types.ObjectId(s.risorsaId);
    return (await this.progetti.find({ offertaId: { $exists: true }, approvatori: { $elemMatch: { risorsaId: r, profilo: 'PM' } } }, { _id: 1 }).lean().exec()).map((p) => p._id);
  }

  private async trovaRevisione(o: OffertaDoc, n: string) {
    const numeroRev = Number(n);
    const rev = Number.isInteger(numeroRev) ? await this.revisioni.findOne({ offertaId: o._id, numero: numeroRev }).lean<RevisioneDoc>().exec() : null;
    if (!rev) throw new NotFoundException(`Revisione ${n} dell'offerta ${o.numero} non trovata`);
    return rev;
  }

  private async parametroOfferte(): Promise<ParametroOfferte> {
    return { ...PARAMETRO_PREDEFINITO, ...(await this.parametri.leggi<Partial<ParametroOfferte>>('offerte', PARAMETRO_PREDEFINITO)) };
  }
}

function vistaOfferta(o: OffertaDoc) {
  return {
    _id: String(o._id),
    numero: o.numero,
    clienteId: String(o.clienteId),
    titolo: o.titolo,
    descrizione: o.descrizione ?? null,
    tipo: o.tipo,
    stato: o.stato,
    responsabile: { utenteId: String(o.responsabile.utenteId) },
    stimatori: (o.stimatori ?? []).map(String),
    centroCostoId: o.centroCostoId ? String(o.centroCostoId) : null,
    dataRichiesta: o.dataRichiesta ?? null,
    scadenzaRisposta: o.scadenzaRisposta ?? null,
    validitaGiorni: o.validitaGiorni ?? null,
    inviataIl: o.inviataIl ?? null,
    revisioneCorrente: o.revisioneCorrente,
    esito: o.esito ?? null,
    progettoId: o.progettoId ? String(o.progettoId) : null,
    fineValidita: fineValidita(o),
    scaduta: scaduta(o, oggiUtc()),
    versione: o.versione,
    creatoIl: o.creatoIl ?? null,
    creatoDa: o.creatoDa ?? null,
  };
}

/** Quello che finisce nello storico a ogni salvataggio della stima (RO-14): niente elenchi lunghi. */
function riassunto(r: RevisioneDoc) {
  const t = r.totali;
  return {
    giorni: t?.giorni ?? 0,
    gruppi: r.gruppi.map((g) => `${g.nome} (${g.voci.reduce((a, v) => a + v.giorni, 0)} gg)`).join(', '),
    contingenzaPercento: r.contingenzaPercento,
    scontoPercento: r.scontoPercento,
    prezzoACorpoCentesimi: r.prezzoACorpoCentesimi ?? null,
    condizioni: r.condizioni ?? null,
  };
}

function soggettoDi(u: { _id: unknown; abilitazione?: Soggetto['abilitazione']; ruoli?: Soggetto['ruoli'] }): Soggetto {
  return { id: String(u._id), abilitazione: u.abilitazione ?? null, ruoli: u.ruoli ?? [] };
}

/** Mezzanotte UTC di oggi: le date di ToolPM sono giorni senza ora. */
function oggiUtc() {
  return new Date(new Date().toISOString().slice(0, 10));
}

function conflitto() {
  return new ConflictException('Qualcuno ha modificato l\'offerta nel frattempo: ricarica la pagina');
}
