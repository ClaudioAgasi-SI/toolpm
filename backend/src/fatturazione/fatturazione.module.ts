import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Attivita, AttivitaSchema, Progetto, ProgettoSchema } from '../comuni/schemi/progetto.schema.js';
import { AccessoFatturazioneService } from './accesso.service.js';
import { MilestoneController } from './milestone/milestone.controller.js';
import { MilestoneProgetto, MilestoneProgettoSchema } from './milestone/milestone.schema.js';
import { MilestoneService } from './milestone/milestone.service.js';

/**
 * Sezione Fatturazione e SAL (fase 6; analisi in docs/analisi-fatturazione.md, piano in docs/piano-fase6.md).
 * Le sue API sono esposte sotto /api/fatturazione (vedi RouterModule in app.module.ts).
 * G0: migrazione 012 e permessi; G1: milestone di progetto (`milestone/`); piano (G2), rate (G3), maturato (G4),
 * SAL (G5) e previsione (G6) arrivano con i blocchi successivi.
 * `AccessoFatturazioneService` legge il progetto e i permessi di chi chiede (con i clienti del commerciale).
 */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: MilestoneProgetto.name, schema: MilestoneProgettoSchema },
      { name: Progetto.name, schema: ProgettoSchema },
      { name: Attivita.name, schema: AttivitaSchema },
    ]),
  ],
  controllers: [MilestoneController],
  providers: [AccessoFatturazioneService, MilestoneService],
})
export class FatturazioneModule {}
