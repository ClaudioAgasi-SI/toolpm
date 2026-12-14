import { Body, Controller, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { ApiBadRequestResponse, ApiBody, ApiConflictResponse, ApiForbiddenResponse, ApiNotFoundResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Permesso, type UtenteAutenticato, UtenteRichiesta } from '../../auth/decoratori.js';
import { PianiService } from './piani.service.js';

const ESEMPIO_PIANO = {
  versione: 0,
  accordi: [
    {
      modalita: 'corpo',
      nome: 'Sviluppo',
      valoreCentesimi: 3000000,
      rate: [
        { descrizione: 'Alla firma', percentuale: 30, condizione: 'data', dataPrevista: '2027-01-15' },
        { descrizione: 'Fine trimestre', percentuale: 40, condizione: 'data', dataPrevista: '2027-03-31' },
        { descrizione: 'Collaudo', percentuale: 30, condizione: 'milestone', milestoneId: '6740a1c2e1f0a1b2c3d4e101' },
      ],
    },
    { modalita: 'canone', nome: 'Assistenza', dal: '2027-04-01', canone: { importoCentesimi: 150000, periodicita: 'mensile', anticipato: true } },
  ],
};

/** Piani di fatturazione (fase 6, blocco G2), sotto /api/fatturazione. */
@ApiTags('fatturazione')
@Controller()
export class PianiController {
  constructor(private readonly service: PianiService) {}

  @Get('piani')
  @Permesso('vedereFatturazione')
  @ApiOperation({ summary: 'Progetti di cui si vede la fatturazione, con lo stato del piano e il conto delle rate', description: 'Il valore del piano solo a chi ne vede gli euro.' })
  elenco(@UtenteRichiesta() u: UtenteAutenticato) {
    return this.service.elenco(u);
  }

  @Get('progetti/:id/piano')
  @Permesso('vedereFatturazione')
  @ApiOperation({
    summary: 'Piano di fatturazione del progetto (null se non c\'è ancora), con rate, totali, problemi per la conferma, milestone e permessi',
    description: 'Importi, tariffe, totali e problemi solo a chi vede gli euro della fatturazione del progetto (mai al TL).',
  })
  @ApiNotFoundResponse({ description: 'Progetto inesistente o non visibile' })
  dettaglio(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string) {
    return this.service.dettaglio(u, id);
  }

  @Put('progetti/:id/piano')
  @Permesso('vedereFatturazione')
  @ApiOperation({
    summary: 'Salva il piano (versione 0 = nuovo)',
    description:
      'Accordi con le rate a mano (a corpo e pacchetto: solo le previste si cambiano; quelle nuove senza numero). Le rate dei canoni si generano da sole fino ai mesi del parametro. In bozza: PM del progetto e PMSenior; confermato: anche il controller, e il piano deve restare coerente.',
  })
  @ApiBody({ schema: { example: ESEMPIO_PIANO } })
  @ApiConflictResponse({ description: 'Versione superata, o rate già da fatturare o fatturate toccate' })
  @ApiForbiddenResponse({ description: 'Chi chiede non può modificare il piano' })
  salva(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string, @Body() body: unknown) {
    return this.service.salva(u, id, body);
  }

  @Post('progetti/:id/piano/conferma')
  @HttpCode(200)
  @Permesso('vedereFatturazione')
  @ApiOperation({ summary: 'Conferma il piano in bozza', description: 'Le rate a corpo e dei pacchetti devono fare il valore dell\'accordo; a consuntivo servono le tariffe.' })
  @ApiBody({ schema: { example: { versione: 3 } } })
  @ApiBadRequestResponse({ description: 'Il piano non è ancora coerente: il messaggio dice cosa manca' })
  conferma(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string, @Body() body: unknown) {
    return this.service.conferma(u, id, body);
  }

  @Post('rate/:id/annulla')
  @HttpCode(200)
  @Permesso('vedereFatturazione')
  @ApiOperation({ summary: 'Toglie una rata prevista, con il motivo (es. un canone che non prosegue)', description: 'PM del progetto, PMSenior e controller.' })
  @ApiBody({ schema: { example: { motivo: 'Il contratto di assistenza termina a giugno' } } })
  annullaRata(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string, @Body() body: unknown) {
    return this.service.annullaRata(u, id, body);
  }

  @Post('rate/:id/ripristina')
  @HttpCode(200)
  @Permesso('vedereFatturazione')
  @ApiOperation({ summary: 'Riporta a prevista una rata annullata per errore' })
  ripristinaRata(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string) {
    return this.service.ripristinaRata(u, id);
  }
}
