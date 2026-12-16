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
import { MaturatoController } from './maturato/maturato.controller.js';
import { MaturatoReportService } from './maturato/maturato-report.service.js';
import { MaturatoService } from './maturato/maturato.service.js';
import { PrevisioneController } from './previsione/previsione.controller.js';
import { PrevisioneService } from './previsione/previsione.service.js';
import { MaturazioneJob } from './rate/maturazione.job.js';
import { SalController } from './sal/sal.controller.js';
import { SalService } from './sal/sal.service.js';
import { MaturazioneService } from './rate/maturazione.service.js';
import { RateController } from './rate/rate.controller.js';
import { RateService } from './rate/rate.service.js';

/**
 * Sezione Fatturazione e SAL (fase 6; analisi in docs/analisi-fatturazione.md, piano in docs/piano-fase6.md).
 * Le sue API sono esposte sotto /api/fatturazione (vedi RouterModule in app.module.ts).
 * G0: migrazione 012 e permessi; G1: milestone di progetto (`milestone/`); G2: piani di fatturazione e rate a mano
 * e dei canoni (`piani/`); G3: ciclo delle rate, lavoro notturno ed elenco "Da fatturare" (`rate/`);
 * G4: ricavo maturato, rata del consuntivo e SAL interno alla chiusura del mese, rendiconto (`maturato/`);
 * G5: SAL per il cliente con ciclo, legame facoltativo con le rate e Word (`sal/`);
 * G6: previsione di 24 mesi (`previsione/`).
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
  controllers: [MilestoneController, PianiController, RateController, MaturatoController, SalController, PrevisioneController],
  providers: [AccessoFatturazioneService, MilestoneService, PianiService, MaturazioneService, RateService, MaturazioneJob, MaturatoService, MaturatoReportService, SalService, PrevisioneService],
  // Le Offerte creano la bozza del piano quando nasce il progetto dall'offerta vinta (RF-02).
  exports: [PianiService, MaturazioneJob],
})
export class FatturazioneModule {}
