import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiBadRequestResponse, ApiBody, ApiConflictResponse, ApiForbiddenResponse, ApiNotFoundResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Permesso, type UtenteAutenticato, UtenteRichiesta } from '../../auth/decoratori.js';
import { leggiFormato } from '../../consuntivazione/report/esporta.js';
import { RateService } from './rate.service.js';

/** Ciclo delle rate e elenco "Da fatturare" (fase 6, blocco G3), sotto /api/fatturazione. */
@ApiTags('fatturazione')
@Controller()
export class RateController {
  constructor(private readonly service: RateService) {}

  @Get('rate')
  @Permesso('vedereFatturazione')
  @ApiOperation({
    summary: 'Rate dei piani confermati, di default quelle da fatturare (con formato: file Excel o CSV)',
    description: 'Solo dei progetti di cui chi legge vede gli euro (mai il TL). Mese: della fattura per le fatturate, della data prevista (o del via libera) per le altre.',
  })
  @ApiQuery({ name: 'stato', required: false, enum: ['prevista', 'daFatturare', 'fatturata', 'annullata', 'tutte'] })
  @ApiQuery({ name: 'mese', required: false, description: 'AAAA-MM' })
  @ApiQuery({ name: 'cliente', required: false })
  @ApiQuery({ name: 'centroCosto', required: false })
  @ApiQuery({ name: 'modalita', required: false, enum: ['corpo', 'consuntivo', 'pacchetto', 'canone'] })
  @ApiQuery({ name: 'testo', required: false, description: 'Cerca in progetto, cliente, accordo, descrizione e numero di fattura' })
  @ApiQuery({ name: 'formato', required: false, description: 'xlsx o csv per scaricare l\'elenco' })
  elenco(@UtenteRichiesta() u: UtenteAutenticato, @Query() query: Record<string, unknown>) {
    const formato = leggiFormato(query.formato);
    return formato ? this.service.esporta(u, query, formato) : this.service.elenco(u, query);
  }

  @Post('rate/:id/pronta')
  @HttpCode(200)
  @Permesso('vedereFatturazione')
  @ApiOperation({ summary: 'Via libera: la rata prevista diventa da fatturare (PM del progetto e PMSenior, piano confermato)' })
  @ApiBody({ schema: { example: { versione: 1 } } })
  @ApiConflictResponse({ description: 'Versione superata, rata non prevista o piano non confermato' })
  @ApiForbiddenResponse({ description: 'Chi chiede non può dare il via libera' })
  @ApiNotFoundResponse({ description: 'Rata inesistente o di un progetto di cui non si vedono gli euro' })
  viaLibera(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string, @Body() body: unknown) {
    return this.service.viaLibera(u, id, body);
  }

  @Post('rate/fatturate')
  @HttpCode(200)
  @Permesso('vedereFatturazione')
  @ApiOperation({ summary: 'Più rate da fatturare su una stessa fattura (dello stesso cliente): tutte o nessuna' })
  @ApiBody({ schema: { example: { rate: [{ id: '6740a1c2e1f0a1b2c3d4e201', versione: 2 }], data: '2027-03-05', numero: 'FT/2027/41', nota: null } } })
  @ApiBadRequestResponse({ description: 'Dati della fattura non validi, data futura, rate di clienti diversi' })
  @ApiConflictResponse({ description: 'Una rata non è da fatturare o è stata modificata' })
  fatturate(@UtenteRichiesta() u: UtenteAutenticato, @Body() body: unknown) {
    return this.service.fatturate(u, body);
  }

  @Post('rate/:id/fatturata')
  @HttpCode(200)
  @Permesso('vedereFatturazione')
  @ApiOperation({
    summary: 'Segna fatturata la rata con i riferimenti della fattura emessa nel gestionale (controller, PMSenior, PM del progetto)',
    description: 'Importo di default quello della rata; uno diverso va spiegato nella nota. La data non può essere futura.',
  })
  @ApiBody({ schema: { example: { versione: 2, data: '2027-03-05', numero: 'FT/2027/41', importoCentesimi: null, nota: null } } })
  @ApiConflictResponse({ description: 'Versione superata o rata non da fatturare' })
  fatturata(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string, @Body() body: unknown) {
    return this.service.fatturata(u, id, body);
  }

  @Post('rate/:id/storno')
  @HttpCode(200)
  @Permesso('vedereFatturazione')
  @ApiOperation({ summary: 'Storno della fattura: la rata torna da fatturare, la fattura resta negli storni' })
  @ApiBody({ schema: { example: { versione: 3, motivo: 'Nota di credito NC/2027/2' } } })
  @ApiConflictResponse({ description: 'Versione superata o rata non fatturata' })
  storno(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string, @Body() body: unknown) {
    return this.service.storno(u, id, body);
  }
}
