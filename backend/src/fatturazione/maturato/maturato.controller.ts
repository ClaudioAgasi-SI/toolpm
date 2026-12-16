import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBadRequestResponse, ApiNotFoundResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Permesso, type UtenteAutenticato, UtenteRichiesta } from '../../auth/decoratori.js';
import { leggiFormato } from '../../consuntivazione/report/esporta.js';
import { MaturatoReportService } from './maturato-report.service.js';

/** Ricavo maturato e rendiconto (fase 6, blocco G4), sotto /api/fatturazione. */
@ApiTags('fatturazione')
@Controller()
export class MaturatoController {
  constructor(private readonly service: MaturatoReportService) {}

  @Get('maturato')
  @Permesso('vedereFatturazione')
  @ApiOperation({
    summary: 'Ricavo maturato, fatturato, da emettere e anticipato in un mese, per progetto, cliente o centro di costo (con formato: Excel o CSV)',
    description:
      'Progetti con un piano confermato visibili a chi legge; importi solo dei progetti di cui vede gli euro (al TL solo le giornate). Mese chiuso: il SAL interno salvato alla chiusura; mese aperto: calcolato alla fine del mese, o a oggi per il mese in corso.',
  })
  @ApiQuery({ name: 'mese', required: false, description: 'AAAA-MM, default il mese in corso' })
  @ApiQuery({ name: 'raggruppa', required: false, enum: ['progetto', 'cliente', 'centroCosto'] })
  @ApiQuery({ name: 'formato', required: false, description: 'xlsx o csv' })
  @ApiBadRequestResponse({ description: 'Mese non valido o futuro, raggruppamento sconosciuto' })
  elenco(@UtenteRichiesta() u: UtenteAutenticato, @Query() q: Record<string, unknown>) {
    const formato = leggiFormato(q.formato);
    return formato ? this.service.esporta(u, q, formato) : this.service.elenco(u, q);
  }

  @Get('progetti/:id/maturato')
  @Permesso('vedereFatturazione')
  @ApiOperation({ summary: 'Numeri della fatturazione del progetto nel mese: maturato per accordo, consumo dei pacchetti, valore del piano e rate per stato' })
  @ApiQuery({ name: 'mese', required: false, description: 'AAAA-MM, default il mese in corso' })
  @ApiNotFoundResponse({ description: 'Progetto inesistente o di cui non si vede la fatturazione' })
  progetto(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string, @Query() q: Record<string, unknown>) {
    return this.service.progetto(u, id, q);
  }

  @Get('progetti/:id/rendiconto')
  @Permesso('vedereFatturazione')
  @ApiOperation({ summary: 'Rendiconto mensile in Excel (o CSV) degli accordi a consuntivo: giornate per ruolo con tariffa e importo, e per attività' })
  @ApiQuery({ name: 'mese', required: true, description: 'AAAA-MM' })
  @ApiQuery({ name: 'formato', required: false, description: 'xlsx (default) o csv' })
  @ApiNotFoundResponse({ description: 'Progetto non visibile con gli euro, o senza accordi a consuntivo confermati' })
  rendiconto(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string, @Query() q: Record<string, unknown>) {
    return this.service.rendiconto(u, id, q, leggiFormato(q.formato) ?? 'xlsx');
  }
}
