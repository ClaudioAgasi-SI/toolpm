import { type MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { RouterModule } from '@nestjs/core';
import { MongooseModule } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import { AuthModule } from './auth/auth.module.js';
import { ComuniDatiModule } from './comuni/comuni-dati.module.js';
import { ComuniModule } from './comuni/comuni.module.js';
import { ConsuntivazioneModule } from './consuntivazione/consuntivazione.module.js';
import { OfferteModule } from './offerte/offerte.module.js';
import { FatturazioneModule } from './fatturazione/fatturazione.module.js';
import { RichiesteModule } from './richieste/richieste.module.js';
import { HealthController } from './health.controller.js';
import { ContestoUtenteMiddleware } from './infrastruttura/contesto-utente.middleware.js';
import { InfrastrutturaModule } from './infrastruttura/infrastruttura.module.js';
import { tracciamentoPlugin } from './infrastruttura/tracciamento.plugin.js';
import { PermessiModule } from './permessi/permessi.module.js';
import { AnagraficheModule } from './pianificatore/anagrafiche/anagrafiche.module.js';
import { PianificatoreModule } from './pianificatore/pianificatore.module.js';
import { PianificazioneModule } from './pianificatore/pianificazione/pianificazione.module.js';
import { RisorseModule } from './pianificatore/risorse/risorse.module.js';

/**
 * Modulo radice di ToolPM. Ogni sezione del prodotto è un modulo con il proprio
 * prefisso di rotta: /api/<sezione>/... (es. /api/pianificatore/risorse).
 * Per aggiungere una sezione: crea src/<sezione>/<sezione>.module.ts,
 * importalo qui e registralo in RouterModule.
 */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    // Procedure pianificate (fase 4, blocco E3: andamento EVM ogni notte alle 2:00).
    ScheduleModule.forRoot(),
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        uri: config.get<string>('MONGODB_URI', 'mongodb://localhost:27017/toolpm'),
        // Gli indici si creano solo se richiesto, per non toccare un database esistente.
        autoIndex: config.get<string>('MONGODB_AUTO_INDEX') === 'true',
        // creatoIl/creatoDa/modificatoIl/modificatoDa su ogni documento di ogni collection.
        connectionFactory: (connection: Connection) => connection.plugin(tracciamentoPlugin),
      }),
    }),
    InfrastrutturaModule,
    AuthModule,
    PermessiModule,
    ComuniDatiModule,
    ComuniModule,
    PianificatoreModule,
    ConsuntivazioneModule,
    OfferteModule,
    FatturazioneModule,
    RichiesteModule,
    RouterModule.register([
      { path: 'comuni', module: ComuniModule },
      { path: 'consuntivazione', module: ConsuntivazioneModule },
      { path: 'offerte', module: OfferteModule },
      { path: 'fatturazione', module: FatturazioneModule },
      { path: 'richieste', module: RichiesteModule },
      {
        path: 'pianificatore',
        module: PianificatoreModule,
        children: [RisorseModule, AnagraficheModule, PianificazioneModule],
      },
    ]),
  ],
  controllers: [HealthController],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    // Contesto dell'utente per ogni richiesta: lo usa il tracciamento dei salvataggi.
    consumer.apply(ContestoUtenteMiddleware).forRoutes('*path');
  }
}
