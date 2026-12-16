import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { ApiBadRequestResponse, ApiBody, ApiConflictResponse, ApiForbiddenResponse, ApiNotFoundResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Permesso, type UtenteAutenticato, UtenteRichiesta } from '../../auth/decoratori.js';
import { SalService } from './sal.service.js';

/** SAL per il cliente (fase 6, blocco G5), sotto /api/fatturazione. */
@ApiTags('fatturazione')
@Controller()
export class SalController {
  constructor(private readonly service: SalService) {}

  @Get('sal')
  @Permesso('vedereFatturazione')
  @ApiOperation({ summary: 'SAL per il cliente dei progetti visibili, dal più recente' })
  @ApiQuery({ name: 'stato', required: false, enum: ['bozza', 'inviato', 'approvato', 'contestato'] })
  elenco(@UtenteRichiesta() u: UtenteAutenticato, @Query() q: Record<string, unknown>) {
    return this.service.elenco(u, q);
  }

  @Get('progetti/:id/sal')
  @Permesso('vedereFatturazione')
  @ApiOperation({ summary: 'SAL del progetto e se se ne può preparare uno nuovo (un solo SAL in bozza o inviato per volta)' })
  @ApiNotFoundResponse({ description: 'Progetto inesistente o di cui non si vede la fatturazione' })
  delProgetto(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string) {
    return this.service.delProgetto(u, id);
  }

  @Post('progetti/:id/sal')
  @Permesso('vedereFatturazione')
  @ApiOperation({ summary: 'Nuovo SAL in bozza, proposto dalle percentuali delle attività non chiuse e del progetto (PM del progetto, PMSenior)' })
  @ApiBody({ schema: { example: { data: '2027-02-15' } } })
  @ApiConflictResponse({ description: 'C\'è già un SAL in bozza o inviato' })
  @ApiForbiddenResponse({ description: 'Chi chiede non gestisce il progetto' })
  crea(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string, @Body() body: unknown) {
    return this.service.crea(u, id, body);
  }

  @Get('sal/:id')
  @Permesso('vedereFatturazione')
  @ApiOperation({
    summary: 'SAL con avanzamento, milestone alla data (fotografate dall\'invio), importi se scelti e visibili, rate "SAL approvato" collegabili, azioni',
  })
  @ApiNotFoundResponse({ description: 'SAL inesistente o di un progetto non visibile' })
  dettaglio(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string) {
    return this.service.dettaglio(u, id);
  }

  @Put('sal/:id')
  @Permesso('vedereFatturazione')
  @ApiOperation({ summary: 'Salva la bozza: data, avanzamento per attività, avanzamento complessivo, importi sì o no, note, rate da sbloccare' })
  @ApiBody({
    schema: { example: { versione: 1, data: '2027-02-15', avanzamento: [{ attivitaId: '6740a1c2e1f0a1b2c3d4e101', percentuale: 60 }], percentualeComplessiva: 55, mostraImporti: false, note: null, rate: [] } },
  })
  @ApiBadRequestResponse({ description: 'Attività di un altro progetto, percentuali fuori 0–100, rate non collegabili' })
  @ApiConflictResponse({ description: 'Versione superata o SAL non in bozza' })
  salva(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string, @Body() body: unknown) {
    return this.service.salva(u, id, body);
  }

  @Delete('sal/:id')
  @Permesso('vedereFatturazione')
  @ApiOperation({ summary: 'Toglie un SAL in bozza (le rate scelte tornano libere)' })
  elimina(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string) {
    return this.service.elimina(u, id);
  }

  @Post('sal/:id/invio')
  @HttpCode(200)
  @Permesso('vedereFatturazione')
  @ApiOperation({ summary: 'SAL inviato al cliente (data di default oggi): non si modifica più; milestone e importi fotografati alla data del SAL' })
  @ApiBody({ schema: { example: { versione: 2, data: '2027-02-16' } } })
  invio(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string, @Body() body: unknown) {
    return this.service.invio(u, id, body);
  }

  @Post('sal/:id/esito')
  @HttpCode(200)
  @Permesso('vedereFatturazione')
  @ApiOperation({ summary: 'Esito del cliente: approvato (le rate scelte diventano da fatturare) o contestato con il motivo (le rate tornano libere)' })
  @ApiBody({ schema: { example: { versione: 3, esito: 'approvato', data: '2027-02-20', riferimento: 'Mail del referente del 20/2' } } })
  esito(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string, @Body() body: unknown) {
    return this.service.esito(u, id, body);
  }

  @Post('sal/:id/nuovo')
  @Permesso('vedereFatturazione')
  @ApiOperation({ summary: 'Nuovo SAL in bozza da uno contestato, che lo sostituisce (stesso contenuto, data di oggi)' })
  nuovo(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string) {
    return this.service.nuovo(u, id);
  }

  @Get('sal/:id/esporta')
  @Permesso('vedereFatturazione')
  @ApiOperation({ summary: 'SAL in Word, senza costi né margini; gli importi solo se scelti nel SAL e visibili a chi scarica' })
  @ApiQuery({ name: 'formato', required: false, description: 'docx (l\'unico)' })
  esporta(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string) {
    return this.service.word(u, id);
  }
}
