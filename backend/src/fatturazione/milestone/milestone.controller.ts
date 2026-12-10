import { Body, Controller, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { ApiBody, ApiConflictResponse, ApiForbiddenResponse, ApiNotFoundResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Permesso, type UtenteAutenticato, UtenteRichiesta } from '../../auth/decoratori.js';
import { MilestoneService } from './milestone.service.js';

/**
 * Milestone di progetto (fase 6, blocco G1), sotto /api/fatturazione. Le legge chi vede la fatturazione del
 * progetto; le gestiscono il PM del progetto e i PMSenior. Separate dalle rate di fatturazione (decisione 13).
 */
@ApiTags('fatturazione')
@Controller()
export class MilestoneController {
  constructor(private readonly service: MilestoneService) {}

  @Get('progetti/:id/milestone')
  @Permesso('vedereFatturazione')
  @ApiOperation({
    summary: 'Milestone del progetto per data prevista, con ritardo, scostamento in giorni e azioni possibili per chi legge',
    description: 'In ritardo = pianificata con la data prevista già passata. 404 a chi non vede la fatturazione del progetto.',
  })
  @ApiNotFoundResponse({ description: 'Progetto inesistente o non visibile' })
  elenco(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string) {
    return this.service.elenco(u, id);
  }

  @Post('progetti/:id/milestone')
  @Permesso('vedereFatturazione')
  @ApiOperation({ summary: 'Nuova milestone (numero progressivo nel progetto)', description: 'PM del progetto e PMSenior. Le attività devono essere del progetto.' })
  @ApiBody({ schema: { example: { nome: 'Collaudo', descrizione: 'Collaudo con il cliente', attivitaIds: [], dataPrevista: '2027-03-31' } } })
  @ApiForbiddenResponse({ description: 'Chi legge non gestisce le milestone del progetto' })
  crea(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string, @Body() body: unknown) {
    return this.service.crea(u, id, body);
  }

  @Put('milestone/:id')
  @Permesso('vedereFatturazione')
  @ApiOperation({ summary: 'Modifica una milestone pianificata (solo i campi inviati)', description: 'Con la versione letta: 409 se nel frattempo è cambiata.' })
  @ApiBody({ schema: { example: { versione: 1, dataPrevista: '2027-04-15' } } })
  @ApiConflictResponse({ description: 'Versione superata, o milestone non più pianificata' })
  modifica(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string, @Body() body: unknown) {
    return this.service.modifica(u, id, body);
  }

  @Post('milestone/:id/raggiunta')
  @HttpCode(200)
  @Permesso('vedereFatturazione')
  @ApiOperation({ summary: 'Segna la milestone raggiunta', description: 'Data effettiva facoltativa (di solito oggi), mai futura.' })
  @ApiBody({ schema: { example: { dataEffettiva: '2027-03-30' } } })
  raggiunta(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string, @Body() body: unknown) {
    return this.service.raggiunta(u, id, body);
  }

  @Post('milestone/:id/annulla')
  @HttpCode(200)
  @Permesso('vedereFatturazione')
  @ApiOperation({ summary: 'Annulla una milestone pianificata, con il motivo' })
  @ApiBody({ schema: { example: { motivo: 'Consegna tolta dal perimetro' } } })
  annulla(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string, @Body() body: unknown) {
    return this.service.annulla(u, id, body);
  }

  @Post('milestone/:id/ripristina')
  @HttpCode(200)
  @Permesso('vedereFatturazione')
  @ApiOperation({ summary: 'Riporta a pianificata una milestone raggiunta o annullata' })
  ripristina(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string) {
    return this.service.ripristina(u, id);
  }
}
