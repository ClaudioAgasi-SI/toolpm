import { Controller, Get, Query } from '@nestjs/common';
import { ApiBadRequestResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Permesso, type UtenteAutenticato, UtenteRichiesta } from '../../auth/decoratori.js';
import { leggiFormato } from '../../consuntivazione/report/esporta.js';
import { PrevisioneService } from './previsione.service.js';

/** Previsione di fatturazione (fase 6, blocco G6), sotto /api/fatturazione. */
@ApiTags('fatturazione')
@Controller()
export class PrevisioneController {
  constructor(private readonly service: PrevisioneService) {}

  @Get('previsione')
  @Permesso('vedereFatturazione')
  @ApiOperation({
    summary: 'Fatturato registrato dei 12 mesi passati e previsto dei 12 dal mese in corso, per progetto, cliente o centro di costo (con formato: Excel o CSV)',
    description:
      'Previsto: rate previste e da fatturare alla loro data (in ritardo nel mese in corso; legate a una milestone senza data alla data della milestone; senza data a parte) e consuntivi dei mesi non chiusi stimati dalle allocazioni del Pianificatore o dalla media degli ultimi 3 mesi. Solo i progetti di cui chi legge vede gli euro.',
  })
  @ApiQuery({ name: 'raggruppa', required: false, enum: ['progetto', 'cliente', 'centroCosto'] })
  @ApiQuery({ name: 'formato', required: false, description: 'xlsx o csv' })
  @ApiBadRequestResponse({ description: 'Raggruppamento sconosciuto' })
  previsione(@UtenteRichiesta() u: UtenteAutenticato, @Query() q: Record<string, unknown>) {
    const formato = leggiFormato(q.formato);
    return formato ? this.service.esporta(u, q, formato) : this.service.previsione(u, q);
  }
}
