import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Attivita, AttivitaSchema, Progetto, ProgettoSchema } from '../comuni/schemi/progetto.schema.js';
import { OfferteModule } from '../offerte/offerte.module.js';
import { AccessoRichiesteService } from './accesso-richieste.service.js';
import { RichiesteController } from './richieste.controller.js';
import { RichiesteService } from './richieste.service.js';
import { Richiesta, RichiestaSchema } from './richiesta.schema.js';

/**
 * Sezioni Change request, Richieste evolutive, Bug fixing e Assistenza (fase 7; analisi in docs/analisi-richieste.md,
 * piano in docs/piano-fase7.md), sotto /api/richieste. Una sola collection "richieste" per i quattro tipi (T1).
 * H0: migrazione 013 e permessi; H1: registrazione, numerazione per tipo, elenchi, pagina, modifica, storico.
 * Ciclo di vita (H2), stima delle CR (H3), fatturazione (H4), SLA (H5), notifiche (H6) e report (H7) dopo.
 */
@Module({
  imports: [
    OfferteModule,
    MongooseModule.forFeature([
      { name: Richiesta.name, schema: RichiestaSchema },
      { name: Progetto.name, schema: ProgettoSchema },
      { name: Attivita.name, schema: AttivitaSchema },
    ]),
  ],
  controllers: [RichiesteController],
  providers: [AccessoRichiesteService, RichiesteService],
})
export class RichiesteModule {}
