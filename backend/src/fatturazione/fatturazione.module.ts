import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Attivita, AttivitaSchema, Progetto, ProgettoSchema } from '../comuni/schemi/progetto.schema.js';
import { AccessoFatturazioneService } from './accesso.service.js';
import { MilestoneController } from './milestone/milestone.controller.js';
import { MilestoneProgetto, MilestoneProgettoSchema } from './milestone/milestone.schema.js';
import { MilestoneService } from './milestone/milestone.service.js';
import { PianiController } from './piani/piani.controller.js';
import { PianiService } from './piani/piani.service.js';
import { PianoFatturazione, PianoFatturazioneSchema, RataFatturazione, RataFatturazioneSchema } from './piani/piano.schema.js';

/**
 * Sezione Fatturazione e SAL (fase 6; analisi in docs/analisi-fatturazione.md, piano in docs/piano-fase6.md).
 * Le sue API sono esposte sotto /api/fatturazione (vedi RouterModule in app.module.ts).
 * G0: migrazione 012 e permessi; G1: milestone di progetto (`milestone/`); G2: piani di fatturazione e rate a mano
 * e dei canoni (`piani/`); ciclo delle rate (G3), maturato (G4), SAL (G5) e previsione (G6) con i blocchi successivi.
 * `AccessoFatturazioneService` legge il progetto e i permessi di chi chiede (con i clienti del commerciale).
 */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: MilestoneProgetto.name, schema: MilestoneProgettoSchema },
      { name: Progetto.name, schema: ProgettoSchema },
      { name: Attivita.name, schema: AttivitaSchema },
      { name: PianoFatturazione.name, schema: PianoFatturazioneSchema },
      { name: RataFatturazione.name, schema: RataFatturazioneSchema },
    ]),
  ],
  controllers: [MilestoneController, PianiController],
  providers: [AccessoFatturazioneService, MilestoneService, PianiService],
  // Le Offerte creano la bozza del piano quando nasce il progetto dall'offerta vinta (RF-02).
  exports: [PianiService],
})
export class FatturazioneModule {}
