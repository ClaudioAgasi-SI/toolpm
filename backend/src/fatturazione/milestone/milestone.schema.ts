import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import mongoose from 'mongoose';
import { STATI_MILESTONE, type StatoMilestone } from './milestone.js';

/** Chi ha annullato una milestone, quando e perché. */
@Schema({ _id: false, versionKey: false })
export class AnnullamentoMilestone {
  @Prop({ required: true }) da: string;
  @Prop({ type: Date, required: true }) il: Date;
  @Prop({ type: String, default: null }) motivo: string | null;
}
const AnnullamentoMilestoneSchema = SchemaFactory.createForClass(AnnullamentoMilestone);

/**
 * Milestone di progetto (collection "milestone_progetto", fase 6 blocco G1): sviluppo, rilascio o consegna
 * pianificati in un progetto, separati dalle rate di fatturazione (decisione 13). Collection, validatore e indici
 * (progettoId + numero unico) creati dalla migrazione 012-fatturazione.
 */
@Schema({ collection: 'milestone_progetto', versionKey: false })
export class MilestoneProgetto {
  @ApiProperty({ example: '6740a1c2e1f0a1b2c3d4e101' })
  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'Progetto', required: true })
  progettoId: mongoose.Types.ObjectId;

  @ApiProperty({ example: 1, description: 'Progressivo nel progetto (M1, M2, …)' })
  @Prop({ required: true })
  numero: number;

  @ApiProperty({ example: 'Collaudo' })
  @Prop({ required: true, trim: true })
  nome: string;

  @ApiPropertyOptional({ example: 'Collaudo con il cliente in ambiente di prova' })
  @Prop({ type: String, default: null })
  descrizione: string | null;

  @ApiProperty({ type: [String], description: 'Attività del progetto coinvolte' })
  @Prop({ type: [mongoose.Schema.Types.ObjectId], ref: 'Attivita', default: [] })
  attivitaIds: mongoose.Types.ObjectId[];

  @ApiProperty({ example: '2027-03-31' })
  @Prop({ type: Date, required: true })
  dataPrevista: Date;

  @ApiPropertyOptional({ example: null, description: 'Data della consegna, quando raggiunta' })
  @Prop({ type: Date, default: null })
  dataEffettiva: Date | null;

  @ApiProperty({ enum: STATI_MILESTONE, example: 'pianificata' })
  @Prop({ type: String, enum: STATI_MILESTONE, default: 'pianificata' })
  stato: StatoMilestone;

  @Prop({ type: AnnullamentoMilestoneSchema, default: null })
  annullamento: AnnullamentoMilestone | null;

  @ApiProperty({ example: 1, description: 'Cresce a ogni modifica; chi salva con una versione superata riceve 409' })
  @Prop({ required: true, default: 1 })
  versione: number;
}

export const MilestoneProgettoSchema = SchemaFactory.createForClass(MilestoneProgetto);
