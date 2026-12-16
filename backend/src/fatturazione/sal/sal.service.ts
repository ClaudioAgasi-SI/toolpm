import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import mongoose, { type ClientSession, type Connection, type Model } from 'mongoose';
import { corpo, data, idRotta, numero, scelta } from '../../comuni/validazione.js';
import { AuditService } from '../../infrastruttura/audit.service.js';
import { utenteCorrente } from '../../infrastruttura/contesto-utente.js';
import { fileWord } from '../../offerte/word.js';
import type { Soggetto } from '../../permessi/regole.js';
import { AccessoFatturazioneService, type PermessiFatturazione, type ProgettoFatturazione } from '../accesso.service.js';
import { MaturatoService } from '../maturato/maturato.service.js';
import { MilestoneProgetto } from '../milestone/milestone.schema.js';
import { RataFatturazione } from '../piani/piano.schema.js';
import { MaturazioneService } from '../rate/maturazione.service.js';
import { documentoSal, leggiDatiSal, leggiEsito, leggiInvio, type MilestonePerSal, type MilestoneSal, milestoneAllaData, STATI_SAL, type StatoSal } from './sal.js';

type Id = mongoose.Types.ObjectId;

interface SalDoc {
  _id: Id;
  progettoId: Id;
  numero: number;
  data: Date;
  avanzamento: { attivitaId: Id; percentuale: number }[];
  percentualeComplessiva: number | null;
  milestone: MilestoneSal[];
  mostraImporti: boolean;
  maturatoCentesimi: number | null;
  fatturatoCentesimi: number | null;
  note: string | null;
  /** Rate con condizione "SAL approvato" scelte nel SAL (anche dopo la contestazione, per il nuovo SAL). */
  rateIds: Id[];
  stato: StatoSal;
  inviatoIl: Date | null;
  esito: { da: string; il: Date; data: Date; riferimento: string | null; motivo: string | null } | null;
  sostituisce: Id | null;
  versione: number;
  creatoIl?: Date;
  creatoDa?: string;
}

type Attivita = { _id: Id; codice: string; descrizione: string; stato: string; percentualeCompletamento?: number };
type RataSal = { _id: Id; accordoId: Id; numero: number; descrizione: string | null; importoCentesimi: number; dataPrevista: Date | null; stato: string; condizione: string; salId: Id | null };

const conflitto = () => new ConflictException('Il SAL è stato modificato da qualcun altro: ricarica e riprova');
const giornoUTC = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
const APERTI: StatoSal[] = ['bozza', 'inviato'];

/**
 * SAL per il cliente (fase 6, blocco G5; RF-08). Lo prepara e ne registra il ciclo il PM del progetto (o un PMSenior);
 * lo legge chiunque veda la fatturazione del progetto, gli importi solo chi vede gli euro. Un solo SAL aperto (bozza o
 * inviato) per progetto. L'approvazione rende da fatturare solo le rate "SAL approvato" scelte nel SAL.
 */
@Injectable()
export class SalService {
  constructor(
    @InjectModel(RataFatturazione.name) private readonly rate: Model<RataFatturazione>,
    @InjectModel(MilestoneProgetto.name) private readonly milestone: Model<MilestoneProgetto>,
    @InjectConnection() private readonly connection: Connection,
    private readonly accesso: AccessoFatturazioneService,
    private readonly audit: AuditService,
    private readonly maturato: MaturatoService,
    private readonly maturazione: MaturazioneService,
  ) {}

  private get sal() {
    return this.connection.collection<SalDoc>('sal');
  }

  // ---- Letture ----

  /** Tutti i SAL dei progetti visibili, dal più recente; filtro facoltativo per stato. */
  async elenco(s: Soggetto, q: Record<string, unknown>) {
    const stato = typeof q.stato === 'string' && q.stato ? scelta(q.stato, 'stato', STATI_SAL, true)! : null;
    const visibili = await this.accesso.progettiVisibili(s);
    const perId = new Map(visibili.map((v) => [String(v.progetto._id), v]));
    const elenco = await this.sal
      .find({ progettoId: { $in: visibili.map((v) => v.progetto._id) }, ...(stato ? { stato } : {}) })
      .sort({ data: -1, numero: -1 })
      .toArray();
    return {
      righe: elenco.map((x) => {
        const v = perId.get(String(x.progettoId))!;
        return {
          _id: x._id,
          progetto: { _id: v.progetto._id, codice: v.progetto.codice, titolo: v.progetto.titolo },
          numero: x.numero,
          data: x.data,
          stato: x.stato,
          percentualeComplessiva: x.percentualeComplessiva,
          inviatoIl: x.inviatoIl,
          esito: x.esito,
          rateLegate: x.rateIds.length,
        };
      }),
    };
  }

  /** I SAL di un progetto e se se ne può preparare uno nuovo. */
  async delProgetto(s: Soggetto, progettoId: string) {
    const { progetto, permessi } = await this.accesso.progetto(s, progettoId);
    const elenco = await this.sal.find({ progettoId: progetto._id }).sort({ numero: -1 }).toArray();
    const aperto = elenco.find((x) => APERTI.includes(x.stato));
    return {
      progetto: { _id: progetto._id, codice: progetto.codice, titolo: progetto.titolo },
      righe: elenco.map((x) => ({ _id: x._id, numero: x.numero, data: x.data, stato: x.stato, percentualeComplessiva: x.percentualeComplessiva, inviatoIl: x.inviatoIl, esito: x.esito })),
      permessi: { crea: permessi.gestisce && !aperto },
    };
  }

  async dettaglio(s: Soggetto, id: string) {
    const { doc, progetto, permessi } = await this.trova(s, id);
    return this.vista(doc, progetto, permessi);
  }

  private async trova(s: Soggetto, id: string) {
    const _id = idRotta(id);
    const doc = _id ? await this.sal.findOne({ _id }) : null;
    if (!doc) throw new NotFoundException('SAL non trovato');
    const a = await this.accesso.progetto(s, doc.progettoId).catch(() => null);
    if (!a) throw new NotFoundException('SAL non trovato');
    return { doc, progetto: a.progetto, permessi: a.permessi };
  }

  private async attivita(progettoId: Id, session?: ClientSession) {
    return this.connection
      .collection<Attivita>('attivita')
      .find({ progettoId }, { projection: { codice: 1, descrizione: 1, stato: 1, percentualeCompletamento: 1 }, session })
      .sort({ codice: 1 })
      .toArray();
  }

  private async milestoneAl(progettoId: Id, d: Date, session?: ClientSession) {
    const elenco = await this.milestone.find({ progettoId }).session(session ?? null).lean<MilestonePerSal[]>().exec();
    return milestoneAllaData(elenco, d);
  }

  /** Maturato e fatturato del progetto alla data (somma degli accordi dei piani confermati). */
  private async importiAl(progetto: ProgettoFatturazione, d: Date) {
    const per = await this.maturato.calcola([progetto], giornoUTC(d));
    const accordi = per.get(String(progetto._id)) ?? [];
    return { maturatoCentesimi: accordi.reduce((t, a) => t + a.maturatoCentesimi, 0), fatturatoCentesimi: accordi.reduce((t, a) => t + a.fatturatoCentesimi, 0) };
  }

  /** Rate "SAL approvato" del progetto che questo SAL può sbloccare: libere e previste, o già sue. */
  private async rateCollegabili(progettoId: Id, salId: Id | null, session?: ClientSession) {
    return this.rate
      .find({ progettoId, condizione: 'sal', $or: [{ stato: 'prevista', salId: null }, ...(salId ? [{ salId }] : [])] })
      .session(session ?? null)
      .sort({ dataPrevista: 1, numero: 1 })
      .lean<RataSal[]>()
      .exec();
  }

  private async vista(doc: SalDoc, progetto: ProgettoFatturazione, permessi: PermessiFatturazione) {
    const attivita = await this.attivita(progetto._id);
    const perId = new Map(attivita.map((a) => [String(a._id), a]));
    // In bozza milestone e importi si vedono come sono ora alla data del SAL; dall'invio sono quelli fotografati.
    const bozza = doc.stato === 'bozza';
    const milestone = bozza ? await this.milestoneAl(progetto._id, doc.data) : doc.milestone;
    let importi: { maturatoCentesimi: number; fatturatoCentesimi: number } | null = null;
    if (doc.mostraImporti && permessi.vedeEuro) {
      importi = bozza ? await this.importiAl(progetto, doc.data) : { maturatoCentesimi: doc.maturatoCentesimi ?? 0, fatturatoCentesimi: doc.fatturatoCentesimi ?? 0 };
    }
    const collegabili = permessi.vedeEuro ? await this.rateCollegabili(progetto._id, doc._id) : [];
    const piano = permessi.vedeEuro ? await this.connection.collection('piani_fatturazione').findOne({ progettoId: progetto._id }, { projection: { accordi: 1 } }) : null;
    const nomeAccordo = new Map(((piano?.accordi as { _id: Id; nome: string }[] | undefined) ?? []).map((a) => [String(a._id), a.nome]));
    const sostituito = doc.sostituisce ? await this.sal.findOne({ _id: doc.sostituisce }, { projection: { numero: 1 } }) : null;
    const successivo = doc.stato === 'contestato' ? await this.sal.findOne({ sostituisce: doc._id }, { projection: { numero: 1 } }) : null;
    const aperto = await this.sal.findOne({ progettoId: progetto._id, stato: { $in: APERTI } }, { projection: { _id: 1 } });
    return {
      _id: doc._id,
      progetto: { _id: progetto._id, codice: progetto.codice, titolo: progetto.titolo },
      numero: doc.numero,
      data: doc.data,
      stato: doc.stato,
      percentualeComplessiva: doc.percentualeComplessiva,
      percentualeProgetto: progetto.percentualeCompletamento ?? 0,
      avanzamento: doc.avanzamento.map((a) => {
        const x = perId.get(String(a.attivitaId));
        return { attivitaId: a.attivitaId, codice: x?.codice ?? '?', descrizione: x?.descrizione ?? 'Attività tolta', percentuale: a.percentuale, percentualeAttuale: x?.percentualeCompletamento ?? 0 };
      }),
      /** Attività del progetto non ancora nel SAL (in bozza si possono aggiungere). */
      altreAttivita: bozza
        ? attivita.filter((a) => !doc.avanzamento.some((x) => String(x.attivitaId) === String(a._id))).map((a) => ({ attivitaId: a._id, codice: a.codice, descrizione: a.descrizione, percentualeAttuale: a.percentualeCompletamento ?? 0 }))
        : [],
      milestone,
      mostraImporti: doc.mostraImporti,
      importi,
      note: doc.note,
      rate: permessi.vedeEuro
        ? collegabili.map((r) => ({
            _id: r._id,
            accordo: nomeAccordo.get(String(r.accordoId)) ?? '—',
            numero: r.numero,
            descrizione: r.descrizione,
            importoCentesimi: r.importoCentesimi,
            dataPrevista: r.dataPrevista,
            stato: r.stato,
            scelta: doc.rateIds.some((x) => String(x) === String(r._id)),
          }))
        : null,
      inviatoIl: doc.inviatoIl,
      esito: doc.esito,
      sostituisce: sostituito ? { _id: sostituito._id, numero: sostituito.numero } : null,
      sostituitoDa: successivo ? { _id: successivo._id, numero: successivo.numero } : null,
      versione: doc.versione,
      permessi: {
        modifica: bozza && permessi.gestisce,
        invio: bozza && permessi.gestisce,
        esito: doc.stato === 'inviato' && permessi.gestisce,
        nuovo: doc.stato === 'contestato' && permessi.gestisce && !aperto && !successivo,
        elimina: bozza && permessi.gestisce,
        vedeEuro: permessi.vedeEuro,
      },
    };
  }

  // ---- Ciclo ----

  /** Nuova bozza proposta: avanzamento delle attività non chiuse e del progetto, milestone alla data. */
  async crea(s: Soggetto, progettoId: string, body: unknown) {
    const { progetto, permessi } = await this.accesso.progetto(s, progettoId);
    if (!permessi.gestisce) throw new ForbiddenException('Il SAL lo preparano il PM del progetto e i PMSenior');
    const d = data(corpo(body ?? {}).data, 'data') ?? giornoUTC(new Date());
    const attivita = await this.attivita(progetto._id);
    return this.nuovaBozza(progetto, permessi, {
      data: d,
      avanzamento: attivita.filter((a) => a.stato !== 'chiusa').map((a) => ({ attivitaId: a._id, percentuale: a.percentualeCompletamento ?? 0 })),
      percentualeComplessiva: progetto.percentualeCompletamento ?? 0,
      mostraImporti: false,
      note: null,
      rateIds: [],
      sostituisce: null,
    });
  }

  /** Nuovo SAL da uno contestato: stesso contenuto, data di oggi, le rate scelte se ancora libere. */
  async nuovo(s: Soggetto, id: string) {
    const { doc, progetto, permessi } = await this.trova(s, id);
    if (!permessi.gestisce) throw new ForbiddenException('Il SAL lo preparano il PM del progetto e i PMSenior');
    if (doc.stato !== 'contestato') throw new ConflictException('Un nuovo SAL si prepara da uno contestato');
    if (await this.sal.findOne({ sostituisce: doc._id })) throw new ConflictException(`Il SAL n. ${doc.numero} è già stato sostituito`);
    return this.nuovaBozza(progetto, permessi, {
      data: giornoUTC(new Date()),
      avanzamento: doc.avanzamento,
      percentualeComplessiva: doc.percentualeComplessiva,
      mostraImporti: doc.mostraImporti,
      note: doc.note,
      rateIds: doc.rateIds,
      sostituisce: doc._id,
    });
  }

  private async nuovaBozza(
    progetto: ProgettoFatturazione,
    permessi: PermessiFatturazione,
    x: Pick<SalDoc, 'data' | 'avanzamento' | 'percentualeComplessiva' | 'mostraImporti' | 'note' | 'rateIds' | 'sostituisce'>,
  ) {
    let id: Id | null = null;
    await this.connection.transaction(async (session) => {
      if (await this.sal.findOne({ progettoId: progetto._id, stato: { $in: APERTI } }, { session })) {
        throw new ConflictException('Il progetto ha già un SAL in bozza o inviato: chiudi quello prima di prepararne un altro');
      }
      const ultimo = await this.sal.find({ progettoId: progetto._id }, { session, projection: { numero: 1 } }).sort({ numero: -1 }).limit(1).toArray();
      const libere = new Set((await this.rateCollegabili(progetto._id, null, session)).map((r) => String(r._id)));
      const rateIds = x.rateIds.filter((r) => libere.has(String(r)));
      const doc: Omit<SalDoc, '_id'> = {
        progettoId: progetto._id,
        numero: (ultimo[0]?.numero ?? 0) + 1,
        ...x,
        rateIds,
        milestone: [],
        maturatoCentesimi: null,
        fatturatoCentesimi: null,
        stato: 'bozza',
        inviatoIl: null,
        esito: null,
        versione: 1,
        creatoIl: new Date(),
        creatoDa: utenteCorrente(),
      };
      const r = await this.sal.insertOne(doc as SalDoc, { session });
      id = r.insertedId;
      if (rateIds.length) await this.rate.updateMany({ _id: { $in: rateIds } }, { $set: { salId: id }, $inc: { versione: 1 } }, { session }).exec();
      await this.audit.registra(
        { collezione: 'sal', documentoId: id, operazione: 'creazione', prima: null, dopo: { numero: doc.numero, data: doc.data, ...(x.sostituisce ? { sostituisce: String(x.sostituisce) } : {}) } },
        session,
      );
    });
    const doc = (await this.sal.findOne({ _id: id! }))!;
    return this.vista(doc, progetto, permessi);
  }

  /** Salva la bozza: data, avanzamento, importi sì o no, note, rate da sbloccare. */
  async salva(s: Soggetto, id: string, body: unknown) {
    const { doc, progetto, permessi } = await this.trova(s, id);
    this.puoGestire(permessi, doc, 'bozza');
    this.versione(doc, body);
    const attivita = await this.attivita(progetto._id);
    const dati = leggiDatiSal(body, new Set(attivita.map((a) => String(a._id))));
    if (dati.rate.length && !permessi.vedeEuro) throw new ForbiddenException('rate: le rate le sceglie chi vede gli importi');
    await this.connection.transaction(async (session) => {
      const collegabili = new Set((await this.rateCollegabili(progetto._id, doc._id, session)).map((r) => String(r._id)));
      const fuori = dati.rate.find((r) => !collegabili.has(String(r)));
      if (fuori) throw new BadRequestException('rate: si scelgono solo rate previste del progetto con la condizione "SAL approvato", non legate a un altro SAL');
      const r = await this.sal.updateOne(
        { _id: doc._id, versione: doc.versione, stato: 'bozza' },
        {
          $set: {
            data: dati.data,
            avanzamento: dati.avanzamento,
            percentualeComplessiva: dati.percentualeComplessiva,
            mostraImporti: dati.mostraImporti,
            note: dati.note,
            rateIds: dati.rate,
            modificatoIl: new Date(),
            modificatoDa: utenteCorrente(),
          },
          $inc: { versione: 1 },
        },
        { session },
      );
      if (!r.modifiedCount) throw conflitto();
      await this.rate.updateMany({ salId: doc._id, _id: { $nin: dati.rate } }, { $set: { salId: null }, $inc: { versione: 1 } }, { session }).exec();
      if (dati.rate.length) await this.rate.updateMany({ _id: { $in: dati.rate }, salId: null }, { $set: { salId: doc._id }, $inc: { versione: 1 } }, { session }).exec();
      await this.audit.registra(
        {
          collezione: 'sal',
          documentoId: doc._id,
          operazione: 'modifica',
          prima: { data: doc.data, percentualeComplessiva: doc.percentualeComplessiva, attivita: doc.avanzamento.length, rate: doc.rateIds.length, mostraImporti: doc.mostraImporti },
          dopo: { data: dati.data, percentualeComplessiva: dati.percentualeComplessiva, attivita: dati.avanzamento.length, rate: dati.rate.length, mostraImporti: dati.mostraImporti },
        },
        session,
      );
    });
    return this.dettaglio(s, id);
  }

  /** Invio al cliente: da qui non si modifica; milestone e importi si fotografano alla data del SAL. */
  async invio(s: Soggetto, id: string, body: unknown) {
    const { doc, progetto, permessi } = await this.trova(s, id);
    this.puoGestire(permessi, doc, 'bozza');
    this.versione(doc, body);
    const il = leggiInvio(body, doc.data, new Date());
    const milestone = await this.milestoneAl(progetto._id, doc.data);
    const importi = doc.mostraImporti ? await this.importiAl(progetto, doc.data) : { maturatoCentesimi: null, fatturatoCentesimi: null };
    await this.connection.transaction(async (session) => {
      const r = await this.sal.updateOne(
        { _id: doc._id, versione: doc.versione, stato: 'bozza' },
        { $set: { stato: 'inviato', inviatoIl: il, milestone, ...importi, modificatoIl: new Date(), modificatoDa: utenteCorrente() }, $inc: { versione: 1 } },
        { session },
      );
      if (!r.modifiedCount) throw conflitto();
      await this.audit.registra({ collezione: 'sal', documentoId: doc._id, operazione: 'stato: inviato', prima: { stato: 'bozza' }, dopo: { stato: 'inviato', il } }, session);
    });
    return this.dettaglio(s, id);
  }

  /**
   * Esito del cliente. Approvato: le rate scelte diventano da fatturare (se il piano è confermato; altrimenti alla
   * conferma). Contestato: le rate tornano libere per il nuovo SAL che sostituirà questo.
   */
  async esito(s: Soggetto, id: string, body: unknown) {
    const { doc, permessi } = await this.trova(s, id);
    this.puoGestire(permessi, doc, 'inviato');
    this.versione(doc, body);
    const e = leggiEsito(body, doc.inviatoIl!, new Date());
    await this.connection.transaction(async (session) => {
      const esito = { da: utenteCorrente(), il: new Date(), data: e.data, riferimento: e.riferimento, motivo: e.motivo };
      const r = await this.sal.updateOne({ _id: doc._id, versione: doc.versione, stato: 'inviato' }, { $set: { stato: e.stato, esito }, $inc: { versione: 1 } }, { session });
      if (!r.modifiedCount) throw conflitto();
      await this.audit.registra(
        { collezione: 'sal', documentoId: doc._id, operazione: `stato: ${e.stato}`, prima: { stato: 'inviato' }, dopo: { stato: e.stato, data: e.data, ...(e.riferimento ? { riferimento: e.riferimento } : {}), ...(e.motivo ? { motivo: e.motivo } : {}) } },
        session,
      );
      if (e.stato === 'approvato') await this.maturazione.perSal(doc._id, session);
      else await this.rate.updateMany({ salId: doc._id, stato: 'prevista' }, { $set: { salId: null }, $inc: { versione: 1 } }, { session }).exec();
    });
    return this.dettaglio(s, id);
  }

  /** Toglie una bozza (le rate scelte tornano libere). */
  async elimina(s: Soggetto, id: string) {
    const { doc, permessi } = await this.trova(s, id);
    this.puoGestire(permessi, doc, 'bozza');
    await this.connection.transaction(async (session) => {
      const r = await this.sal.deleteOne({ _id: doc._id, stato: 'bozza' }, { session });
      if (!r.deletedCount) throw conflitto();
      await this.rate.updateMany({ salId: doc._id }, { $set: { salId: null }, $inc: { versione: 1 } }, { session }).exec();
      await this.audit.registra({ collezione: 'sal', documentoId: doc._id, operazione: 'cancellazione', prima: { numero: doc.numero, stato: 'bozza' }, dopo: null }, session);
    });
    return { eliminato: true };
  }

  private puoGestire(p: PermessiFatturazione, doc: SalDoc, stato: StatoSal) {
    if (!p.gestisce) throw new ForbiddenException('Il SAL lo gestiscono il PM del progetto e i PMSenior');
    if (doc.stato !== stato) throw new ConflictException(`Il SAL è ${doc.stato}: l'operazione vale per un SAL ${stato === 'bozza' ? 'in bozza' : stato}`);
  }

  private versione(doc: SalDoc, body: unknown) {
    const v = numero(corpo(body).versione, 'versione', { obbligatorio: true, intero: true, min: 1 })!;
    if (v !== doc.versione) throw conflitto();
  }

  // ---- Word ----

  /** Il SAL in Word, senza costi né margini; importi solo se scelti nel SAL e visibili a chi scarica. */
  async word(s: Soggetto, id: string) {
    const { doc, progetto, permessi } = await this.trova(s, id);
    const v = await this.vista(doc, progetto, permessi);
    const cliente = progetto.clienteId
      ? await this.connection.collection<{ ragioneSociale?: string; codice: string }>('clienti').findOne({ _id: progetto.clienteId }, { projection: { ragioneSociale: 1, codice: 1 } })
      : null;
    const documento = documentoSal(
      {
        numero: v.numero,
        data: v.data,
        stato: v.stato,
        percentualeComplessiva: v.percentualeComplessiva,
        avanzamento: v.avanzamento.map((a) => ({ codice: a.codice, descrizione: a.descrizione, percentuale: a.percentuale })),
        milestone: v.milestone,
        importi: v.importi,
        note: v.note,
        sostituisce: v.sostituisce?.numero ?? null,
      },
      progetto,
      cliente ? (cliente.ragioneSociale ?? cliente.codice) : null,
    );
    return fileWord(documento, `SAL-${progetto.codice}-${v.numero}.docx`);
  }
}
