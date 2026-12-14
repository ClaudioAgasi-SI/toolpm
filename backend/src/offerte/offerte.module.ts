import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { FatturazioneModule } from '../fatturazione/fatturazione.module.js';
import { TariffaStandard, TariffaStandardSchema } from '../consuntivazione/tariffe/tariffa.schema.js';
import { TipologiaCosto, TipologiaCostoSchema } from '../consuntivazione/tipologie/tipologia-costo.schema.js';
import { Utente, UtenteSchema } from '../auth/utente.schema.js';
import { Progetto, ProgettoSchema } from '../comuni/schemi/progetto.schema.js';
import { Risorsa, RisorsaSchema } from '../comuni/schemi/risorsa.schema.js';
import { ListinoController } from './listino/listino.controller.js';
import { ListinoService } from './listino/listino.service.js';
import { VoceListino, VoceListinoSchema } from './listino/voce-listino.schema.js';
import { Offerta, OffertaSchema, RevisioneOfferta, RevisioneOffertaSchema } from './offerta.schema.js';
import { OfferteController } from './offerte.controller.js';
import { OfferteService } from './offerte.service.js';

/**
 * Sezione Offerte e preventivi (fase 5; analisi in docs/analisi-offerte.md, piano in docs/piano-fase5.md).
 * Le sue API sono esposte sotto /api/offerte (vedi RouterModule in app.module.ts).
 * F0: calcoli della stima (`calcoli.ts`) e permessi; F1: listino di vendita (`listino/`) e risoluzione delle
 * tariffe di costo e vendita alla data; F2: offerte, testata e stima (`offerte.service.ts`, `stima.ts`).
 * F4: dall'offerta vinta al progetto (`progetto-da-offerta.ts`), con i modelli dei progetti di Anagrafiche.
 * ListinoController è registrato prima di OfferteController: /listino non va confuso con /:id.
 * Le tariffe di costo si leggono dalle collection della Consuntivazione (tariffe_standard, tipologie_costo).
 */
@Module({
  imports: [
    // La bozza del piano di fatturazione nasce con il progetto dall'offerta vinta (fase 6, G2).
    FatturazioneModule,
    MongooseModule.forFeature([
      { name: VoceListino.name, schema: VoceListinoSchema },
      { name: TariffaStandard.name, schema: TariffaStandardSchema },
      { name: TipologiaCosto.name, schema: TipologiaCostoSchema },
      { name: Offerta.name, schema: OffertaSchema },
      { name: RevisioneOfferta.name, schema: RevisioneOffertaSchema },
      { name: Utente.name, schema: UtenteSchema },
      { name: Progetto.name, schema: ProgettoSchema },
      { name: Risorsa.name, schema: RisorsaSchema },
    ]),
  ],
  controllers: [ListinoController, OfferteController],
  providers: [ListinoService, OfferteService],
  exports: [ListinoService],
})
export class OfferteModule {}
