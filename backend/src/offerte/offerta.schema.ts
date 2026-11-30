import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import mongoose from 'mongoose';
import type { TotaliStima } from './calcoli.js';

/** Stati, tipi: gli stessi elenchi del validatore della migrazione 011-offerte. */
export const STATI_OFFERTA = ['bozza', 'inApprovazione', 'approvata', 'inviata', 'vinta', 'persa', 'ritirata'] as const;
export const STATI_REVISIONE = ['bozza', 'inApprovazione', 'approvata', 'respinta', 'inviata', 'superata'] as const;
export const TIPI_OFFERTA = ['corpo', 'consuntivo', 'pacchetto'] as const;
export type StatoOfferta = (typeof STATI_OFFERTA)[number];
export type StatoRevisione = (typeof STATI_REVISIONE)[number];

/**
 * Offerta (collection "offerte", fase 5): testata con numero OFF-AAAA-NNNN, cliente, tipo, stato,
 * responsabile e stimatori. Stima e prezzo stanno nelle revisioni. `versione` cresce a ogni modifica
 * della testata: chi salva con una versione superata riceve 409.
 */
@Schema({ collection: 'offerte', versionKey: false })
export class Offerta {
  @ApiProperty({ example: 'OFF-2026-0001' })
  @Prop({ required: true })
  numero: string;

  @ApiProperty()
  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'Cliente', required: true })
  clienteId: mongoose.Types.ObjectId;

  @ApiProperty({ example: 'Portale ordini' })
  @Prop({ required: true, trim: true })
  titolo: string;

  @ApiPropertyOptional()
  @Prop({ type: String, default: null })
  descrizione: string | null;

  @ApiProperty({ enum: TIPI_OFFERTA })
  @Prop({ type: String, enum: TIPI_OFFERTA, required: true })
  tipo: (typeof TIPI_OFFERTA)[number];

  @ApiProperty({ enum: STATI_OFFERTA })
  @Prop({ type: String, enum: STATI_OFFERTA, required: true, default: 'bozza' })
  stato: StatoOfferta;

  @ApiProperty({ example: { utenteId: '6740a1c2e1f0a1b2c3d4e301' } })
  @Prop({ type: { utenteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Utente', required: true } }, _id: false, required: true })
  responsabile: { utenteId: mongoose.Types.ObjectId };

  @ApiProperty({ type: [String], description: 'Utenti invitati a stimare i giorni (non vedono euro)' })
  @Prop({ type: [mongoose.Schema.Types.ObjectId], ref: 'Utente', default: [] })
  stimatori: mongoose.Types.ObjectId[];

  @ApiPropertyOptional()
  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'CentroCosto', default: null })
  centroCostoId: mongoose.Types.ObjectId | null;

  @ApiPropertyOptional()
  @Prop({ type: Date, default: null })
  dataRichiesta: Date | null;

  @ApiPropertyOptional()
  @Prop({ type: Date, default: null })
  scadenzaRisposta: Date | null;

  @ApiPropertyOptional({ example: 60, description: 'Giorni di validità dall\'invio al cliente' })
  @Prop({ type: Number, default: null })
  validitaGiorni: number | null;

  @ApiPropertyOptional()
  @Prop({ type: Date, default: null })
  inviataIl: Date | null;

  @ApiProperty({ example: 1 })
  @Prop({ required: true, default: 1 })
  revisioneCorrente: number;

  @ApiPropertyOptional()
  @Prop({ type: Object, default: null })
  esito: { stato: 'vinta' | 'persa' | 'ritirata'; data: Date; motivo?: string | null; nota?: string | null; da?: string | null } | null;

  @ApiPropertyOptional()
  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'Progetto', default: null })
  progettoId: mongoose.Types.ObjectId | null;

  @ApiProperty({ example: 1 })
  @Prop({ required: true, default: 1 })
  versione: number;
}
export const OffertaSchema = SchemaFactory.createForClass(Offerta);

export interface VoceStimaDoc {
  _id: mongoose.Types.ObjectId;
  ruoloId: mongoose.Types.ObjectId;
  giorni: number;
  descrizione: string | null;
}
export interface GruppoStimaDoc {
  _id: mongoose.Types.ObjectId;
  nome: string;
  voci: VoceStimaDoc[];
}
export interface TariffaFotografata {
  ruoloId: mongoose.Types.ObjectId;
  costoCentesimiGiorno: number | null;
  venditaCentesimiGiorno: number | null;
  fonteVendita: 'cliente' | 'standard' | null;
}
export interface Firma {
  da: string;
  il: Date;
  nota?: string | null;
  motivo?: string | null;
}

/**
 * Revisione di un'offerta (collection "offerte_revisioni"): stima (gruppi × voci ruolo/giorni), contingenza,
 * sconto, prezzo a corpo, condizioni e totali. Si modifica solo in bozza; le tariffe si fotografano
 * all'invio in approvazione (F3). `totali` è ricalcolato dal backend a ogni salvataggio.
 */
@Schema({ collection: 'offerte_revisioni', versionKey: false })
export class RevisioneOfferta {
  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'Offerta', required: true })
  offertaId: mongoose.Types.ObjectId;

  @Prop({ required: true })
  numero: number;

  @Prop({ type: String, enum: STATI_REVISIONE, required: true, default: 'bozza' })
  stato: StatoRevisione;

  @Prop({ type: [Object], default: [] })
  gruppi: GruppoStimaDoc[];

  @Prop({ required: true, default: 0 })
  contingenzaPercento: number;

  @Prop({ required: true, default: 0 })
  scontoPercento: number;

  @Prop({ type: Number, default: null })
  prezzoACorpoCentesimi: number | null;

  @Prop({ type: Date, default: null })
  dataRiferimento: Date | null;

  @Prop({ type: [Object], default: null })
  tariffe: TariffaFotografata[] | null;

  @Prop({ type: Object, default: null })
  totali: TotaliStima | null;

  @Prop({ type: String, default: null })
  condizioni: string | null;

  @Prop({ type: String, default: null })
  preparataDa: string | null;

  @Prop({ type: Object, default: null })
  approvazione: Firma | null;

  @Prop({ type: Object, default: null })
  rifiuto: Firma | null;

  @Prop({ type: Date, default: null })
  inviataIl: Date | null;

  @Prop({ required: true, default: 1 })
  versione: number;
}
export const RevisioneOffertaSchema = SchemaFactory.createForClass(RevisioneOfferta);
