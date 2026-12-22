import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import mongoose from 'mongoose';
import type { StimaCr } from './preventivo.js';
import { ORIGINI, PRIORITA, STATI, TIPI, type Origine, type Priorita, type StatoRichiesta, type TipoRichiesta } from './richiesta.js';

/**
 * Richiesta (collection "richieste", fase 7): change request, richiesta evolutiva, bug fixing o ticket di
 * assistenza su un progetto (scelta tecnica T1: una collection per i quattro tipi). Validatore e indici dalla
 * migrazione 013-richieste. I campi dei blocchi successivi (stima, fatturazione, SLA, …) sono liberi qui e
 * controllati dal validatore del database.
 */
@Schema({ collection: 'richieste', versionKey: false })
export class Richiesta {
  @Prop({ required: true }) numero: string;
  @Prop({ type: String, enum: TIPI, required: true }) tipo: TipoRichiesta;
  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'Progetto', required: true }) progettoId: mongoose.Types.ObjectId;
  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'Cliente', default: null }) clienteId: mongoose.Types.ObjectId | null;
  @Prop({ required: true, trim: true }) titolo: string;
  @Prop({ type: String, default: null }) descrizione: string | null;
  @Prop({ type: String, enum: PRIORITA, required: true }) priorita: Priorita;
  @Prop({ type: String, enum: STATI, required: true }) stato: StatoRichiesta;
  @Prop({ type: mongoose.Schema.Types.Mixed, default: null }) richiedente: { nome: string | null; contatto: string | null } | null;
  @Prop({ type: String, enum: ORIGINI, required: true }) origine: Origine;
  @Prop({ type: String, default: null }) sistemaEsterno: string | null;
  @Prop({ type: String, default: null }) riferimentoEsterno: string | null;
  @Prop({ type: Date, required: true }) ricevutaIl: Date;
  @Prop({ type: Date, default: null }) desiderataIl: Date | null;
  @Prop({ type: Date, default: null }) previstaIl: Date | null;
  @Prop({ type: [mongoose.Schema.Types.ObjectId], ref: 'Risorsa', default: [] }) assegnatariIds: mongoose.Types.ObjectId[];
  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'Attivita', default: null }) attivitaId: mongoose.Types.ObjectId | null;
  /** Utente che l'ha registrata: la risorsa vede le richieste che ha registrato (decisione 4). */
  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'Utente', default: null }) autoreId: mongoose.Types.ObjectId | null;
  @Prop({ type: Number, default: null }) stimaGiorni: number | null;
  @Prop({ type: Date, default: null }) risoltaIl: Date | null;
  @Prop({ type: mongoose.Schema.Types.Mixed, default: null }) chiusura: { da: string; il: Date; motivo: string | null } | null;
  @Prop({ type: mongoose.Schema.Types.Mixed, default: null }) annullamento: { da: string; il: Date; motivo: string | null } | null;
  /** Stima e preventivo della CR (H3). */
  @Prop({ type: mongoose.Schema.Types.Mixed, default: null }) stima: StimaCr | null;
  @Prop({ type: [mongoose.Schema.Types.Mixed], default: [] }) stimeRifiutate: (StimaCr & {
    esitoCliente: { esito: string } | null;
    motivo: string | null;
    riapertaIl?: Date;
  })[];
  @Prop({ type: mongoose.Schema.Types.Mixed, default: null }) approvazioneInterna: { da: string; il: Date; nota?: string | null; motivo?: string | null } | null;
  @Prop({ type: mongoose.Schema.Types.Mixed, default: null }) esitoCliente: {
    esito: 'approvata' | 'rifiutata';
    data: Date | null;
    riferimento: string | null;
    motivo: string | null;
    da: string;
    il: Date;
  } | null;
  @Prop({ type: [mongoose.Schema.Types.Mixed], default: [] }) eventi: Record<string, unknown>[];
  @Prop({ type: [mongoose.Schema.Types.Mixed], default: [] }) link: { url: string; descrizione: string | null }[];
  @Prop({ required: true, default: 1 }) versione: number;
}

export const RichiestaSchema = SchemaFactory.createForClass(Richiesta);

/** Richiesta letta dal database (lean). */
export type RichiestaDoc = Richiesta & {
  _id: mongoose.Types.ObjectId;
  creatoIl?: Date;
  creatoDa?: string;
  modificatoIl?: Date;
  modificatoDa?: string;
};
