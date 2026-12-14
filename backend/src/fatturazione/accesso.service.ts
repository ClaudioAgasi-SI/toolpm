import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import mongoose, { type Connection, type Model } from 'mongoose';
import { Progetto } from '../comuni/schemi/progetto.schema.js';
import { idRotta } from '../comuni/validazione.js';
import {
  annullaRata,
  correggePianoConfermato,
  gestisceFatturazione,
  gestisceMilestone,
  type ProgettoPerFatturazione,
  segnaFatturato,
  type Soggetto,
  vedeEuroFatturazione,
  vedeFatturazioneProgetto,
} from '../permessi/regole.js';

/** Progetto letto per la fatturazione: i dati che servono a permessi e pagine. */
export type ProgettoFatturazione = ProgettoPerFatturazione & {
  _id: mongoose.Types.ObjectId;
  codice: string;
  titolo: string;
  clienteId?: mongoose.Types.ObjectId | null;
  centroCostoId: mongoose.Types.ObjectId;
  stato: string;
  percentualeCompletamento: number;
};

/** Cosa può fare chi legge su un progetto, nella fatturazione. */
export interface PermessiFatturazione {
  vede: boolean;
  vedeEuro: boolean;
  gestisce: boolean;
  gestisceMilestone: boolean;
  segnaFatturato: boolean;
  annullaRata: boolean;
  correggeConfermato: boolean;
}

/**
 * Accesso ai progetti per la fatturazione (fase 6): legge il progetto e calcola i permessi con le regole di
 * `regole.ts`. Per il commerciale servono i clienti di cui è responsabile di almeno un'offerta (decisione 9),
 * letti dalla collection delle offerte.
 */
@Injectable()
export class AccessoFatturazioneService {
  constructor(
    @InjectModel(Progetto.name) private readonly progetti: Model<Progetto>,
    @InjectConnection() private readonly connection: Connection,
  ) {}

  /** Clienti di cui il commerciale è responsabile di almeno un'offerta; vuoto per chi non è commerciale. */
  async clientiDelCommerciale(s: Soggetto): Promise<Set<string>> {
    if (!s.ruoli.includes('commerciale') || !mongoose.isValidObjectId(s.id)) return new Set();
    const ids = await this.connection
      .collection('offerte')
      .distinct('clienteId', { 'responsabile.utenteId': new mongoose.Types.ObjectId(s.id) });
    return new Set(ids.map(String));
  }

  permessi(s: Soggetto, p: ProgettoFatturazione, clienti: ReadonlySet<string>): PermessiFatturazione {
    return {
      vede: vedeFatturazioneProgetto(s, p, clienti),
      vedeEuro: vedeEuroFatturazione(s, p, clienti),
      gestisce: gestisceFatturazione(s, p),
      gestisceMilestone: gestisceMilestone(s, p),
      segnaFatturato: segnaFatturato(s, p),
      annullaRata: annullaRata(s, p),
      correggeConfermato: correggePianoConfermato(s, p),
    };
  }

  /**
   * Progetti di cui chi legge vede la fatturazione, con i permessi: controller e PMSenior tutti; gli altri quelli
   * di cui sono approvatori e, per il commerciale, quelli dei suoi clienti.
   */
  async progettiVisibili(s: Soggetto): Promise<{ progetto: ProgettoFatturazione; permessi: PermessiFatturazione }[]> {
    const clienti = await this.clientiDelCommerciale(s);
    const tutti = s.ruoli.includes('controller') || s.abilitazione === 'PMSenior';
    const o: Record<string, unknown>[] = [];
    if (s.risorsaId && mongoose.isValidObjectId(s.risorsaId)) o.push({ 'approvatori.risorsaId': new mongoose.Types.ObjectId(s.risorsaId) });
    if (clienti.size) o.push({ clienteId: { $in: [...clienti].map((c) => new mongoose.Types.ObjectId(c)) } });
    if (!tutti && !o.length) return [];
    const progetti = await this.progetti
      .find(tutti ? {} : { $or: o }, { codice: 1, titolo: 1, clienteId: 1, centroCostoId: 1, approvatori: 1, stato: 1, percentualeCompletamento: 1 })
      .sort({ codice: 1 })
      .lean<ProgettoFatturazione[]>()
      .exec();
    return progetti.map((progetto) => ({ progetto, permessi: this.permessi(s, progetto, clienti) })).filter((x) => x.permessi.vede);
  }

  /**
   * Il progetto con i permessi di chi legge. 404 se il progetto non esiste o se chi legge non ne vede la
   * fatturazione (come per le offerte: non si rivela l'esistenza di ciò che non si vede).
   */
  async progetto(s: Soggetto, id: string | mongoose.Types.ObjectId): Promise<{ progetto: ProgettoFatturazione; permessi: PermessiFatturazione }> {
    const _id = typeof id === 'string' ? idRotta(id) : id;
    const progetto = _id
      ? await this.progetti
          .findById(_id, { codice: 1, titolo: 1, clienteId: 1, centroCostoId: 1, approvatori: 1, stato: 1, percentualeCompletamento: 1 })
          .lean<ProgettoFatturazione>()
          .exec()
      : null;
    if (!progetto) throw new NotFoundException('Progetto non trovato');
    const permessi = this.permessi(s, progetto, await this.clientiDelCommerciale(s));
    if (!permessi.vede) throw new NotFoundException('Progetto non trovato');
    return { progetto, permessi };
  }
}
