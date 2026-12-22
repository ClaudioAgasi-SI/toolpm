import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import mongoose, { type Connection, type Model } from 'mongoose';
import { Attivita, Progetto } from '../comuni/schemi/progetto.schema.js';
import { idRotta } from '../comuni/validazione.js';
import {
  approvaStimaSottoMargine,
  chiudeRichiesta,
  gestiscePreventivo,
  ePMSenior,
  gestisceRichiesta,
  type ProgettoPerFatturazione,
  registraRichiesta,
  type Soggetto,
  vedeEuroRichiesta,
  vedeRichiesteProgetto,
} from '../permessi/regole.js';

type Id = mongoose.Types.ObjectId;

/** Progetto letto per le richieste. */
export type ProgettoRichieste = ProgettoPerFatturazione & {
  _id: Id;
  codice: string;
  titolo: string;
  clienteId?: Id | null;
  stato: string;
};

/** Cosa può fare chi legge sulle richieste di un progetto. */
export interface PermessiRichieste {
  /** Vede tutte le richieste del progetto (gli altri solo le loro: registrate o assegnate). */
  vedeTutte: boolean;
  registra: boolean;
  gestisce: boolean;
  chiude: boolean;
  vedeEuro: boolean;
  /** PMSenior: approva i preventivi sotto il margine minimo (decisione 5). */
  pmSenior: boolean;
  /** Manda il preventivo e ne registra l'esito: PM del progetto, PMSenior, commerciale del cliente. */
  preventivo: boolean;
}

const CAMPI_PROGETTO = { codice: 1, titolo: 1, clienteId: 1, approvatori: 1, stato: 1 } as const;
const oid = (x: string | null | undefined) => (x && mongoose.isValidObjectId(x) ? new mongoose.Types.ObjectId(x) : null);

/**
 * Accesso ai progetti per le richieste (fase 7): progetto, permessi con le regole di `regole.ts`, visibilità
 * degli elenchi. Per il commerciale servono i clienti delle sue offerte, per la risorsa le attività del progetto
 * a cui è assegnata (decisione 4).
 */
@Injectable()
export class AccessoRichiesteService {
  constructor(
    @InjectModel(Progetto.name) private readonly progetti: Model<Progetto>,
    @InjectModel(Attivita.name) private readonly attivita: Model<Attivita>,
    @InjectConnection() private readonly connection: Connection,
  ) {}

  /** Clienti di cui il commerciale è responsabile di almeno un'offerta (come nella Fatturazione). */
  async clientiDelCommerciale(s: Soggetto): Promise<Set<string>> {
    if (!s.ruoli.includes('commerciale') || !mongoose.isValidObjectId(s.id)) return new Set();
    const ids = await this.connection.collection('offerte').distinct('clienteId', { 'responsabile.utenteId': new mongoose.Types.ObjectId(s.id) });
    return new Set(ids.map(String));
  }

  /** Progetti in cui la risorsa di chi legge è assegnata ad almeno un'attività. */
  async progettiDellaRisorsa(s: Soggetto): Promise<Set<string>> {
    const r = oid(s.risorsaId);
    if (!r) return new Set();
    const ids = await this.attivita.distinct('progettoId', { risorseAssegnateIds: r }).exec();
    return new Set(ids.map(String));
  }

  permessi(s: Soggetto, p: ProgettoRichieste, clienti: ReadonlySet<string>, progettiRisorsa: ReadonlySet<string>): PermessiRichieste {
    const risorse = s.risorsaId && progettiRisorsa.has(String(p._id)) ? new Set([s.risorsaId]) : undefined;
    return {
      vedeTutte: vedeRichiesteProgetto(s, p, clienti),
      registra: p.stato !== 'chiuso' && registraRichiesta(s, p, clienti, risorse),
      gestisce: gestisceRichiesta(s, p),
      chiude: chiudeRichiesta(s, p),
      vedeEuro: vedeEuroRichiesta(s, p, clienti),
      pmSenior: approvaStimaSottoMargine(s),
      preventivo: gestiscePreventivo(s, p, clienti),
    };
  }

  /** Il progetto con i permessi di chi legge (404 se non esiste). */
  async progetto(s: Soggetto, id: string | Id): Promise<{ progetto: ProgettoRichieste; permessi: PermessiRichieste }> {
    const _id = typeof id === 'string' ? idRotta(id) : id;
    const progetto = _id ? await this.progetti.findById(_id, CAMPI_PROGETTO).lean<ProgettoRichieste>().exec() : null;
    if (!progetto) throw new NotFoundException('Progetto non trovato');
    const [clienti, risorsa] = await Promise.all([this.clientiDelCommerciale(s), this.progettiDellaRisorsa(s)]);
    return { progetto, permessi: this.permessi(s, progetto, clienti, risorsa) };
  }

  /**
   * Progetti aperti (non chiusi) su cui chi legge può registrare richieste, per la scelta nel modulo:
   * PMSenior tutti; gli altri quelli di cui sono TL o PM, dei clienti del commerciale e delle attività assegnate.
   */
  async progettiRegistrabili(s: Soggetto): Promise<ProgettoRichieste[]> {
    const [clienti, risorsa] = await Promise.all([this.clientiDelCommerciale(s), this.progettiDellaRisorsa(s)]);
    const o: Record<string, unknown>[] = [];
    const r = oid(s.risorsaId);
    if (r) o.push({ 'approvatori.risorsaId': r });
    if (clienti.size) o.push({ clienteId: { $in: [...clienti].map((c) => new mongoose.Types.ObjectId(c)) } });
    if (risorsa.size) o.push({ _id: { $in: [...risorsa].map((c) => new mongoose.Types.ObjectId(c)) } });
    const tutti = ePMSenior(s);
    if (!tutti && !o.length) return [];
    const elenco = await this.progetti
      .find({ stato: { $ne: 'chiuso' }, ...(tutti ? {} : { $or: o }) }, CAMPI_PROGETTO)
      .sort({ codice: 1 })
      .lean<ProgettoRichieste[]>()
      .exec();
    return elenco.filter((p) => this.permessi(s, p, clienti, risorsa).registra);
  }

  /**
   * Filtro Mongo delle richieste che chi legge vede: quelle dei progetti di cui vede tutte le richieste
   * (controller e PMSenior: tutte), più quelle che ha registrato o su cui è assegnato. `null` = nessun limite.
   */
  async filtroVisibilita(s: Soggetto): Promise<Record<string, unknown> | null> {
    if (s.ruoli.includes('controller') || ePMSenior(s)) return null;
    const clienti = await this.clientiDelCommerciale(s);
    const o: Record<string, unknown>[] = [];
    const r = oid(s.risorsaId);
    const u = oid(s.id);
    const progetti: Record<string, unknown>[] = [];
    if (r) progetti.push({ 'approvatori.risorsaId': r });
    if (clienti.size) progetti.push({ clienteId: { $in: [...clienti].map((c) => new mongoose.Types.ObjectId(c)) } });
    if (progetti.length) {
      const ids = await this.progetti.find({ $or: progetti }, CAMPI_PROGETTO).lean<ProgettoRichieste[]>().exec();
      const visibili = ids.filter((p) => vedeRichiesteProgetto(s, p, clienti)).map((p) => p._id);
      if (visibili.length) o.push({ progettoId: { $in: visibili } });
    }
    if (r) o.push({ assegnatariIds: r });
    if (u) o.push({ autoreId: u });
    return o.length ? { $or: o } : { _id: { $exists: false } };
  }

  /** Vede questa richiesta: tutte quelle del progetto, oppure registrata da lui o a lui assegnata. */
  vedeRichiesta(s: Soggetto, permessi: PermessiRichieste, r: { autoreId?: Id | null; assegnatariIds?: Id[] }): boolean {
    if (permessi.vedeTutte) return true;
    if (r.autoreId && String(r.autoreId) === s.id) return true;
    return Boolean(s.risorsaId && (r.assegnatariIds ?? []).some((a) => String(a) === s.risorsaId));
  }
}
