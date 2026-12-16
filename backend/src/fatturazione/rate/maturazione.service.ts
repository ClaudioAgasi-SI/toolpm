import { ConflictException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import mongoose, { type ClientSession, type Model } from 'mongoose';
import { AuditService } from '../../infrastruttura/audit.service.js';
import { utenteCorrente } from '../../infrastruttura/contesto-utente.js';
import { MilestoneProgetto } from '../milestone/milestone.schema.js';
import type { CondizioneRata } from '../piani/piano.js';
import { PianoFatturazione, RataFatturazione } from '../piani/piano.schema.js';
import { MATURANO_PER_DATA } from './ciclo-rate.js';

type Id = mongoose.Types.ObjectId;

/** Fine del giorno (UTC) di una data: una rata con data prevista oggi matura oggi. */
const fineGiorno = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 23, 59, 59, 999));

/**
 * Maturazione delle rate (fase 6, blocco G3): una rata prevista di un piano CONFERMATO diventa da fatturare quando
 * arriva la sua data (rate a data e dei canoni), quando la milestone a cui è legata viene raggiunta, o con il via
 * libera manuale (RateService). Le rate dei piani in bozza non maturano: maturano alla conferma.
 * Ogni passaggio va nello storico (`rate_fatturazione`, `stato: daFatturare`, con il perché).
 */
@Injectable()
export class MaturazioneService {
  constructor(
    @InjectModel(RataFatturazione.name) private readonly rate: Model<RataFatturazione>,
    @InjectModel(PianoFatturazione.name) private readonly piani: Model<PianoFatturazione>,
    @InjectModel(MilestoneProgetto.name) private readonly milestone: Model<MilestoneProgetto>,
    private readonly audit: AuditService,
  ) {}

  private async pianiConfermati(pianoId?: Id, session?: ClientSession): Promise<Id[]> {
    const q = pianoId ? { _id: pianoId, stato: 'confermato' as const } : { stato: 'confermato' as const };
    const piani = await this.piani.find(q, { _id: 1 }).session(session ?? null).lean().exec();
    return piani.map((p) => p._id);
  }

  /** Rate a data e dei canoni arrivate alla loro data (di tutti i piani confermati, o di uno). Restituisce quante. */
  async perData(oggi: Date, session?: ClientSession, pianoId?: Id): Promise<number> {
    const piani = await this.pianiConfermati(pianoId, session);
    if (!piani.length) return 0;
    const mature = await this.rate
      .find({ pianoId: { $in: piani }, stato: 'prevista', condizione: { $in: MATURANO_PER_DATA }, dataPrevista: { $ne: null, $lte: fineGiorno(oggi) } }, { condizione: 1 })
      .session(session ?? null)
      .lean()
      .exec();
    return this.rendiPronte(mature, session);
  }

  /** Rate legate a una milestone appena raggiunta (dei piani confermati). */
  async perMilestone(milestoneId: Id, session: ClientSession): Promise<number> {
    const piani = await this.pianiConfermati(undefined, session);
    const mature = await this.rate.find({ pianoId: { $in: piani }, stato: 'prevista', condizione: 'milestone', milestoneId }, { condizione: 1 }).session(session).lean().exec();
    return this.rendiPronte(mature, session);
  }

  /** Rate legate a un SAL appena approvato dal cliente (dei piani confermati; G5). */
  async perSal(salId: Id, session: ClientSession): Promise<number> {
    const piani = await this.pianiConfermati(undefined, session);
    const mature = await this.rate.find({ pianoId: { $in: piani }, stato: 'prevista', condizione: 'sal', salId }, { condizione: 1 }).session(session).lean().exec();
    return this.rendiPronte(mature, session);
  }

  /** Alla conferma (o correzione) di un piano: maturano le rate arrivate alla data e quelle di milestone già raggiunte. */
  async maturaPiano(pianoId: Id, oggi: Date, session: ClientSession): Promise<number> {
    if (!(await this.pianiConfermati(pianoId, session)).length) return 0;
    let n = await this.perData(oggi, session, pianoId);
    const legate = await this.rate.find({ pianoId, stato: 'prevista', condizione: 'milestone', milestoneId: { $ne: null } }, { condizione: 1, milestoneId: 1 }).session(session).lean().exec();
    if (legate.length) {
      const raggiunte = new Set(
        (await this.milestone.find({ _id: { $in: legate.map((r) => r.milestoneId) }, stato: 'raggiunta' }, { _id: 1 }).session(session).lean().exec()).map((m) => String(m._id)),
      );
      n += await this.rendiPronte(
        legate.filter((r) => raggiunte.has(String(r.milestoneId))),
        session,
      );
    }
    // Rate legate a un SAL già approvato (G5).
    const aSal = await this.rate.find({ pianoId, stato: 'prevista', condizione: 'sal', salId: { $ne: null } }, { condizione: 1, salId: 1 }).session(session).lean().exec();
    if (aSal.length) {
      const approvati = new Set(
        (
          await this.rate.db
            .collection('sal')
            .find({ _id: { $in: aSal.map((r) => r.salId as Id) }, stato: 'approvato' }, { projection: { _id: 1 }, session })
            .toArray()
        ).map((x) => String(x._id)),
      );
      n += await this.rendiPronte(
        aSal.filter((r) => approvati.has(String(r.salId))),
        session,
      );
    }
    return n;
  }

  /**
   * Una milestone raggiunta torna pianificata: le rate diventate da fatturare per lei tornano previste. Se una è già
   * fatturata la milestone non si riporta indietro (409).
   */
  async ritiraDaMilestone(milestoneId: Id, session: ClientSession) {
    const fatturate = await this.rate.countDocuments({ milestoneId, condizione: 'milestone', stato: 'fatturata' }).session(session).exec();
    if (fatturate) throw new ConflictException('La milestone ha rate già fatturate: non si riporta a pianificata');
    const pronte = await this.rate.find({ milestoneId, condizione: 'milestone', stato: 'daFatturare', 'pronta.perche': 'milestone' }, { _id: 1 }).session(session).lean().exec();
    for (const r of pronte) {
      const u = await this.rate.updateOne({ _id: r._id, stato: 'daFatturare' }, { $set: { stato: 'prevista', pronta: null }, $inc: { versione: 1 } }, { session }).exec();
      if (u.modifiedCount) {
        await this.audit.registra(
          { collezione: 'rate_fatturazione', documentoId: r._id, operazione: 'stato: prevista', prima: { stato: 'daFatturare' }, dopo: { stato: 'prevista', motivo: 'Milestone riportata a pianificata' } },
          session,
        );
      }
    }
  }

  /** Rate legate alla milestone che non sono tolte: impediscono di annullarla. */
  async legateAttive(milestoneId: Id, session?: ClientSession): Promise<number> {
    return this.rate.countDocuments({ milestoneId, condizione: 'milestone', stato: { $ne: 'annullata' } }).session(session ?? null).exec();
  }

  private async rendiPronte(rate: { _id: Id; condizione: CondizioneRata }[], session?: ClientSession): Promise<number> {
    let n = 0;
    const da = utenteCorrente();
    for (const r of rate) {
      const pronta = { il: new Date(), perche: r.condizione, da };
      const u = await this.rate.updateOne({ _id: r._id, stato: 'prevista' }, { $set: { stato: 'daFatturare', pronta }, $inc: { versione: 1 } }, { session }).exec();
      if (!u.modifiedCount) continue;
      n++;
      await this.audit.registra({ collezione: 'rate_fatturazione', documentoId: r._id, operazione: 'stato: daFatturare', prima: { stato: 'prevista' }, dopo: { stato: 'daFatturare', perche: r.condizione } }, session);
    }
    return n;
  }
}
