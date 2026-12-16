import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import mongoose from 'mongoose';
import { CONDIZIONI_RATA, type CondizioneRata, MODALITA, type Modalita, PERIODICITA, type Periodicita, STATI_RATA, type StatoRata } from './piano.js';

type Id = mongoose.Types.ObjectId;
const ObjectId = mongoose.Schema.Types.ObjectId;

@Schema({ _id: false, versionKey: false })
export class TariffaAccordo {
  @Prop({ type: ObjectId, ref: 'Ruolo', required: true }) ruoloId: Id;
  @Prop({ required: true }) centesimiGiorno: number;
}

@Schema({ _id: false, versionKey: false })
export class CanoneAccordo {
  @Prop({ required: true }) importoCentesimi: number;
  @Prop({ type: String, enum: PERIODICITA, required: true }) periodicita: Periodicita;
  @Prop({ required: true }) anticipato: boolean;
}

/** Un accordo del piano: una modalità di fatturazione con valore, tariffe e parametri (le rate stanno a parte). */
@Schema({ versionKey: false })
export class AccordoFatturazione {
  _id: Id;
  @Prop({ type: String, enum: MODALITA, required: true }) modalita: Modalita;
  @Prop({ required: true, trim: true }) nome: string;
  @Prop({ type: Number, default: null }) valoreCentesimi: number | null;
  @Prop({ type: Date, default: null }) dal: Date | null;
  @Prop({ type: Date, default: null }) al: Date | null;
  @Prop({ type: [SchemaFactory.createForClass(TariffaAccordo)], default: [] }) tariffe: TariffaAccordo[];
  @Prop({ default: 0 }) scontoPercento: number;
  @Prop({ type: [ObjectId], ref: 'Attivita', default: [] }) attivitaIds: Id[];
  @Prop({ type: Number, default: null }) giornateAcquistate: number | null;
  @Prop({ type: Number, default: null }) tettoGiornate: number | null;
  @Prop({ type: Number, default: null }) tettoCentesimi: number | null;
  @Prop({ type: SchemaFactory.createForClass(CanoneAccordo), default: null }) canone: CanoneAccordo | null;
  @Prop({ type: String, default: null }) note: string | null;
}

@Schema({ _id: false, versionKey: false })
export class FirmaPiano {
  @Prop({ required: true }) da: string;
  @Prop({ type: Date, required: true }) il: Date;
}

/**
 * Piano di fatturazione di un progetto (collection "piani_fatturazione", fase 6 blocco G2): uno per progetto, con i
 * suoi accordi (decisione 11). In bozza lo prepara il PM; confermato, lo correggono PM, PMSenior e controller.
 */
@Schema({ collection: 'piani_fatturazione', versionKey: false })
export class PianoFatturazione {
  @Prop({ type: ObjectId, ref: 'Progetto', required: true }) progettoId: Id;
  @Prop({ type: ObjectId, ref: 'Offerta', default: null }) offertaId: Id | null;
  @Prop({ type: String, enum: ['bozza', 'confermato'], default: 'bozza' }) stato: 'bozza' | 'confermato';
  @Prop({ type: SchemaFactory.createForClass(FirmaPiano), default: null }) conferma: FirmaPiano | null;
  @Prop({ type: [SchemaFactory.createForClass(AccordoFatturazione)], default: [] }) accordi: AccordoFatturazione[];
  @Prop({ required: true, default: 1 }) versione: number;
}
export const PianoFatturazioneSchema = SchemaFactory.createForClass(PianoFatturazione);

@Schema({ _id: false, versionKey: false })
export class PeriodoRata {
  @Prop({ type: Date, required: true }) dal: Date;
  @Prop({ type: Date, required: true }) al: Date;
}

@Schema({ _id: false, versionKey: false })
export class FirmaRata {
  @Prop({ required: true }) da: string;
  @Prop({ type: Date, required: true }) il: Date;
  @Prop({ type: String, default: null }) motivo: string | null;
}

@Schema({ _id: false, versionKey: false })
export class ProntaRata {
  @Prop({ type: Date, required: true }) il: Date;
  @Prop({ type: String, enum: CONDIZIONI_RATA, required: true }) perche: CondizioneRata;
  @Prop({ type: String, default: null }) da: string | null;
}

@Schema({ _id: false, versionKey: false })
export class FatturaRata {
  @Prop({ type: Date, required: true }) data: Date;
  @Prop({ required: true }) numero: string;
  @Prop({ required: true }) importoCentesimi: number;
  @Prop({ type: String, default: null }) nota: string | null;
  @Prop({ required: true }) da: string;
  @Prop({ type: Date, required: true }) il: Date;
}

@Schema({ _id: false, versionKey: false })
export class StornoRata {
  @Prop({ type: SchemaFactory.createForClass(FatturaRata), required: true }) fattura: FatturaRata;
  @Prop({ required: true }) motivo: string;
  @Prop({ required: true }) da: string;
  @Prop({ type: Date, required: true }) il: Date;
}

/**
 * Rata di fatturazione (collection "rate_fatturazione", fase 6; il nome "rate" è del Pianificatore): un importo da
 * fatturare con data prevista e condizione. Nasce a mano (a corpo, pacchetto), dai canoni (G2) o dalla chiusura del
 * mese (consuntivi, G4); il ciclo prevista → da fatturare → fatturata arriva con G3.
 */
@Schema({ collection: 'rate_fatturazione', versionKey: false })
export class RataFatturazione {
  @Prop({ type: ObjectId, ref: 'Progetto', required: true }) progettoId: Id;
  @Prop({ type: ObjectId, required: true }) pianoId: Id;
  @Prop({ type: ObjectId, required: true }) accordoId: Id;
  @Prop({ required: true }) numero: number;
  @Prop({ type: String, default: null }) descrizione: string | null;
  @Prop({ required: true }) importoCentesimi: number;
  @Prop({ type: Number, default: null }) percentuale: number | null;
  @Prop({ type: Date, default: null }) dataPrevista: Date | null;
  @Prop({ type: String, enum: CONDIZIONI_RATA, required: true }) condizione: CondizioneRata;
  @Prop({ type: ObjectId, default: null }) milestoneId: Id | null;
  @Prop({ type: ObjectId, default: null }) salId: Id | null;
  @Prop({ type: SchemaFactory.createForClass(PeriodoRata), default: null }) periodo: PeriodoRata | null;
  /** Rate del consuntivo (G4): giornate, tariffa e importo per ruolo del mese. */
  @Prop({ type: [mongoose.Schema.Types.Mixed], default: null }) dettaglio: Record<string, unknown>[] | null;
  @Prop({ type: String, enum: STATI_RATA, default: 'prevista' }) stato: StatoRata;
  @Prop({ type: SchemaFactory.createForClass(FirmaRata), default: null }) annullamento: FirmaRata | null;
  /** Quando e perché la rata è diventata da fatturare (G3). */
  @Prop({ type: SchemaFactory.createForClass(ProntaRata), default: null }) pronta: ProntaRata | null;
  /** Riferimenti della fattura emessa nel gestionale (G3, decisione 1). */
  @Prop({ type: SchemaFactory.createForClass(FatturaRata), default: null }) fattura: FatturaRata | null;
  /** Fatture stornate: la rata è tornata da fatturare (G3). */
  @Prop({ type: [SchemaFactory.createForClass(StornoRata)], default: [] }) storni: StornoRata[];
  @Prop({ required: true, default: 1 }) versione: number;
}
export const RataFatturazioneSchema = SchemaFactory.createForClass(RataFatturazione);
