import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import mongoose, { type ClientSession, type Connection, type Model } from 'mongoose';
import { Attivita } from '../../comuni/schemi/progetto.schema.js';
import { corpo, idRotta, numero, testo } from '../../comuni/validazione.js';
import { AuditService, differenze } from '../../infrastruttura/audit.service.js';
import { utenteCorrente } from '../../infrastruttura/contesto-utente.js';
import type { Soggetto } from '../../permessi/regole.js';
import { AccessoFatturazioneService, type PermessiFatturazione } from '../accesso.service.js';
import {
  azioniMilestone,
  inRitardo,
  leggiDataEffettiva,
  leggiMilestone,
  type MilestoneDoc,
  ordinaMilestone,
  scostamentoGiorni,
  type StatoMilestone,
} from './milestone.js';
import { MaturazioneService } from '../rate/maturazione.service.js';
import { MilestoneProgetto } from './milestone.schema.js';

const conflitto = () => new ConflictException('La milestone è stata modificata da qualcun altro: ricarica e riprova');

/** Milestone come la vedono le pagine: con ritardo, scostamento e azioni possibili per chi legge. */
export function vistaMilestone(m: MilestoneDoc, oggi: Date, gestisce: boolean) {
  return {
    _id: m._id,
    progettoId: m.progettoId,
    numero: m.numero,
    nome: m.nome,
    descrizione: m.descrizione ?? null,
    attivitaIds: m.attivitaIds ?? [],
    dataPrevista: m.dataPrevista,
    dataEffettiva: m.dataEffettiva ?? null,
    stato: m.stato,
    annullamento: m.annullamento ?? null,
    inRitardo: inRitardo(m, oggi),
    scostamentoGiorni: scostamentoGiorni(m, oggi),
    azioni: gestisce ? azioniMilestone(m.stato) : [],
    versione: m.versione,
  };
}

/**
 * Milestone di progetto (fase 6, blocco G1; decisioni 13 e 15). Le pianificano e le segnano il PM del progetto e
 * i PMSenior; le legge chi vede la fatturazione del progetto (TL compresi). Ogni modifica va nello Storico.
 */
@Injectable()
export class MilestoneService {
  constructor(
    @InjectModel(MilestoneProgetto.name) private readonly milestone: Model<MilestoneProgetto>,
    @InjectModel(Attivita.name) private readonly attivita: Model<Attivita>,
    @InjectConnection() private readonly connection: Connection,
    private readonly accesso: AccessoFatturazioneService,
    private readonly audit: AuditService,
    private readonly maturazione: MaturazioneService,
  ) {}

  /** Milestone del progetto, per data prevista, con i permessi di chi legge. */
  async elenco(s: Soggetto, progettoId: string) {
    const { progetto, permessi } = await this.accesso.progetto(s, progettoId);
    const elenco = await this.milestone.find({ progettoId: progetto._id }).lean<MilestoneDoc[]>().exec();
    const oggi = new Date();
    return {
      progetto: { _id: progetto._id, codice: progetto.codice, titolo: progetto.titolo },
      permessi: { gestisce: permessi.gestisceMilestone },
      milestone: ordinaMilestone(elenco).map((m) => vistaMilestone(m, oggi, permessi.gestisceMilestone)),
    };
  }

  async crea(s: Soggetto, progettoId: string, body: unknown) {
    const { progetto, permessi } = await this.accesso.progetto(s, progettoId);
    this.richiedeGestione(permessi);
    const dati = leggiMilestone(body) as Required<ReturnType<typeof leggiMilestone>>;
    await this.controllaAttivita(progetto._id, dati.attivitaIds);
    for (let tentativo = 0; ; tentativo++) {
      try {
        return await this.connection.transaction(async (session) => {
          const ultima = await this.milestone.findOne({ progettoId: progetto._id }, { numero: 1 }).sort({ numero: -1 }).session(session).lean().exec();
          const [m] = await this.milestone.create([{ ...dati, progettoId: progetto._id, numero: (ultima?.numero ?? 0) + 1, dataEffettiva: null, stato: 'pianificata', annullamento: null, versione: 1 }], { session });
          const doc = m.toObject() as MilestoneDoc;
          await this.audit.registra(
            { collezione: 'milestone_progetto', documentoId: doc._id, operazione: 'creazione', dopo: { numero: doc.numero, nome: doc.nome, dataPrevista: doc.dataPrevista, attivitaIds: doc.attivitaIds } },
            session,
          );
          return vistaMilestone(doc, new Date(), true);
        });
      } catch (e) {
        // Due milestone nuove nello stesso istante: il numero è unico per progetto, si riprova una volta.
        if ((e as { code?: number }).code === 11000 && tentativo === 0) continue;
        throw e;
      }
    }
  }

  async modifica(s: Soggetto, id: string, body: unknown) {
    const m = await this.trova(s, id);
    if (m.stato !== 'pianificata') throw new ConflictException(`La milestone è ${m.stato}: si modifica solo finché è pianificata`);
    const versione = numero(corpo(body).versione, 'versione', { obbligatorio: true, intero: true, min: 1 })!;
    const $set = leggiMilestone(body, true);
    if (!Object.keys($set).length) throw new BadRequestException('Nessun dato da modificare');
    if ($set.attivitaIds) await this.controllaAttivita(m.progettoId, $set.attivitaIds);
    return this.connection.transaction(async (session) => {
      const dopo = await this.milestone
        .findOneAndUpdate({ _id: m._id, versione, stato: 'pianificata' }, { $set, $inc: { versione: 1 } }, { returnDocument: 'after', session })
        .lean<MilestoneDoc>()
        .exec();
      if (!dopo) throw conflitto();
      const diff = differenze(m, $set as Record<string, unknown>);
      if (diff) await this.audit.registra({ collezione: 'milestone_progetto', documentoId: m._id, operazione: 'modifica', ...diff }, session);
      return vistaMilestone(dopo, new Date(), true);
    });
  }

  /** Segna la milestone raggiunta (data effettiva di solito oggi, mai futura): le rate legate diventano da fatturare (G3). */
  async raggiunta(s: Soggetto, id: string, body: unknown) {
    const m = await this.trova(s, id);
    const dataEffettiva = leggiDataEffettiva(body, new Date());
    return this.passaggio(m, 'pianificata', 'raggiunta', { dataEffettiva }, { dataEffettiva }, (session) => this.maturazione.perMilestone(m._id, session));
  }

  /** Annulla una milestone pianificata, con il motivo. */
  async annulla(s: Soggetto, id: string, body: unknown) {
    const m = await this.trova(s, id);
    const motivo = testo(corpo(body).motivo, 'motivo', { obbligatorio: true, max: 500 })!;
    if (await this.maturazione.legateAttive(m._id)) {
      throw new ConflictException('La milestone ha rate di fatturazione legate: cambia prima la loro condizione nel piano di fatturazione');
    }
    const annullamento = { da: utenteCorrente(), il: new Date(), motivo };
    return this.passaggio(m, 'pianificata', 'annullata', { annullamento }, { motivo });
  }

  /** Riporta a pianificata una milestone raggiunta (per errore) o annullata. */
  async ripristina(s: Soggetto, id: string) {
    const m = await this.trova(s, id);
    if (m.stato === 'pianificata') throw new ConflictException('La milestone è già pianificata');
    // Le rate diventate da fatturare per questa milestone tornano previste (409 se una è già fatturata).
    const poi = m.stato === 'raggiunta' ? (session: ClientSession) => this.maturazione.ritiraDaMilestone(m._id, session) : undefined;
    return this.passaggio(m, m.stato, 'pianificata', { dataEffettiva: null, annullamento: null }, {}, poi);
  }

  /** La milestone, se chi la chiede gestisce le milestone del suo progetto (404 se non la vede, 403 se non la gestisce). */
  private async trova(s: Soggetto, id: string): Promise<MilestoneDoc> {
    const _id = idRotta(id);
    const m = _id ? await this.milestone.findById(_id).lean<MilestoneDoc>().exec() : null;
    if (!m) throw new NotFoundException('Milestone non trovata');
    const { permessi } = await this.accesso.progetto(s, m.progettoId).catch(() => {
      throw new NotFoundException('Milestone non trovata');
    });
    this.richiedeGestione(permessi);
    return m;
  }

  private richiedeGestione(p: PermessiFatturazione) {
    if (!p.gestisceMilestone) throw new ForbiddenException('Le milestone del progetto le gestiscono il PM del progetto e i PMSenior');
  }

  /** Le attività indicate devono essere del progetto. */
  private async controllaAttivita(progettoId: mongoose.Types.ObjectId, ids: mongoose.Types.ObjectId[]) {
    if (!ids.length) return;
    const unici = [...new Set(ids.map(String))];
    const trovate = await this.attivita.countDocuments({ _id: { $in: unici.map((x) => new mongoose.Types.ObjectId(x)) }, progettoId }).exec();
    if (trovate !== unici.length) throw new BadRequestException('attivitaIds: ci sono attività che non sono di questo progetto');
  }

  /** Cambio di stato con aggiornamento condizionato sullo stato atteso (409 se un altro è arrivato prima) e storico. */
  private passaggio(
    m: MilestoneDoc,
    da: StatoMilestone,
    a: StatoMilestone,
    $set: Record<string, unknown>,
    dettagli: Record<string, unknown>,
    poi?: (session: ClientSession) => Promise<unknown>,
  ) {
    return this.connection.transaction(async (session) => {
      const dopo = await this.milestone
        .findOneAndUpdate({ _id: m._id, stato: da }, { $set: { ...$set, stato: a }, $inc: { versione: 1 } }, { returnDocument: 'after', session })
        .lean<MilestoneDoc>()
        .exec();
      if (!dopo) throw conflitto();
      await this.audit.registra({ collezione: 'milestone_progetto', documentoId: m._id, operazione: `stato: ${a}`, prima: { stato: da }, dopo: { stato: a, ...dettagli } }, session);
      if (poi) await poi(session);
      return vistaMilestone(dopo, new Date(), true);
    });
  }
}
