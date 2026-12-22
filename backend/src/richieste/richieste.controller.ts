import { Body, Controller, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBody, ApiConflictResponse, ApiForbiddenResponse, ApiNotFoundResponse, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import { Permesso, type UtenteAutenticato, UtenteRichiesta } from '../auth/decoratori.js';
import { RichiesteService } from './richieste.service.js';

/**
 * Richieste dei quattro tipi (fase 7, blocco H1), sotto /api/richieste: registrazione, elenchi, pagina della
 * richiesta, modifica, storico. Chi vede cosa lo decide il progetto (regole in permessi/regole.ts).
 */
@ApiTags('richieste')
@Controller()
export class RichiesteController {
  constructor(private readonly service: RichiesteService) {}

  @Get()
  @Permesso('vedereRichieste')
  @ApiOperation({
    summary: 'Elenco delle richieste visibili, con filtri, contatori per stato e paginazione',
    description:
      'Query: tipo (uno o più separati da virgole: cr|evolutiva|bugFixing|assistenza, oppure cr|re|bf|as), stato (elenco, "aperte" o "chiuse"), progetto, cliente, priorita, assegnate=mie, testo, da, a (data di ricezione), pagina, perPagina (≤ 200). Si vedono tutte le richieste dei progetti di cui si è TL o PM (PMSenior e controller: tutte; commerciale: dei suoi clienti), più quelle registrate o assegnate.',
  })
  elenco(@UtenteRichiesta() u: UtenteAutenticato, @Query() q: Record<string, unknown>) {
    return this.service.elenco(u, q);
  }

  @Get('progetti')
  @Permesso('vedereRichieste')
  @ApiOperation({ summary: 'Progetti aperti su cui chi legge può registrare richieste (decisione 4)' })
  progetti(@UtenteRichiesta() u: UtenteAutenticato) {
    return this.service.progettiRegistrabili(u);
  }

  @Get('risorse')
  @Permesso('vedereRichieste')
  @ApiOperation({ summary: 'Risorse attive da assegnare a una richiesta (presa in carico)' })
  risorse() {
    return this.service.risorse();
  }

  @Get('ruoli')
  @Permesso('vedereRichieste')
  @ApiOperation({ summary: 'Ruoli attivi, per le voci della stima delle change request' })
  ruoli() {
    return this.service.ruoli();
  }

  @Post()
  @Permesso('vedereRichieste')
  @ApiOperation({ summary: 'Registra una richiesta: numero per tipo e anno (CR, RE, BF, AS-AAAA-NNNN)', description: 'Stato iniziale "nuova". Progetto non chiuso.' })
  @ApiBody({
    schema: {
      example: {
        tipo: 'bugFixing',
        progettoId: '6740a1c2e1f0a1b2c3d4e101',
        titolo: 'Totale ordine errato con lo sconto',
        descrizione: 'Il totale non tiene conto dello sconto di riga',
        priorita: 'alta',
        origine: 'mail',
        richiedente: { nome: 'Mario Bianchi', contatto: 'm.bianchi@cliente.it' },
        ricevutaIl: '2027-01-08',
        desiderataIl: '2027-01-15',
        link: [{ url: 'https://cartella.condivisa/ordini', descrizione: 'Mail del cliente' }],
      },
    },
  })
  @ApiForbiddenResponse({ description: 'Chi scrive non può registrare richieste sul progetto' })
  @ApiConflictResponse({ description: 'Progetto chiuso' })
  crea(@UtenteRichiesta() u: UtenteAutenticato, @Body() body: unknown) {
    return this.service.crea(u, body);
  }

  @Get(':id')
  @Permesso('vedereRichieste')
  @ApiOperation({ summary: 'Pagina della richiesta, con i permessi di chi legge' })
  @ApiNotFoundResponse({ description: 'Richiesta inesistente o non visibile' })
  dettaglio(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string) {
    return this.service.dettaglio(u, id);
  }

  @Patch(':id')
  @Permesso('vedereRichieste')
  @ApiOperation({
    summary: 'Modifica i dati della richiesta (solo i campi inviati)',
    description: 'TL, PM e PMSenior del progetto; chi l\'ha registrata finché è nuova. Con la versione letta: 409 se è cambiata. Tipo e progetto non cambiano.',
  })
  @ApiBody({ schema: { example: { versione: 1, priorita: 'bloccante' } } })
  @ApiConflictResponse({ description: 'Versione superata, o richiesta chiusa' })
  modifica(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string, @Body() body: unknown) {
    return this.service.modifica(u, id, body);
  }

  @Get(':id/storico')
  @Permesso('vedereRichieste')
  @ApiOperation({ summary: 'Storico delle modifiche della richiesta, dalla più recente' })
  storico(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string) {
    return this.service.storico(u, id);
  }

  @Post(':id/azioni/:azione')
  @HttpCode(200)
  @Permesso('vedereRichieste')
  @ApiOperation({
    summary: 'Passaggio di stato della richiesta',
    description:
      'azione: avviaStima, inviaPreventivo (PM e PMSenior; sotto il margine minimo va in approvazione se non lo manda un PMSenior), approvaStima e respingiStima (PMSenior, con nota o motivo), accettata (con riferimento) e rifiutata (con motivo) dal cliente, riapriStima (motivo) — solo CR; prendiInCarico (con assegnatariIds, stimaGiorni e previstaIl facoltativi: crea l\'attività del progetto), attesaCliente e ripresa (solo assistenza), risolta, riapri (motivo obbligatorio), chiudi (PM e PMSenior; chiude l\'attività), annulla (motivo obbligatorio). 409 se il passaggio non è possibile dallo stato attuale.',
  })
  @ApiBody({ schema: { example: { assegnatariIds: ['6740a1c2e1f0a1b2c3d4e201'], stimaGiorni: 2.5, previstaIl: '2027-01-20' } } })
  @ApiConflictResponse({ description: 'Passaggio non possibile dallo stato attuale' })
  passaggio(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string, @Param('azione') azione: string, @Body() body: unknown) {
    return this.service.passaggio(u, id, azione, body ?? {});
  }

  @Patch(':id/lavorazione')
  @Permesso('vedereRichieste')
  @ApiOperation({ summary: 'Risorse assegnate, stima in giornate e data prevista (aggiorna anche l\'attività del progetto)' })
  @ApiBody({ schema: { example: { assegnatariIds: ['6740a1c2e1f0a1b2c3d4e201'], stimaGiorni: 3, previstaIl: null } } })
  lavorazione(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string, @Body() body: unknown) {
    return this.service.lavorazione(u, id, body);
  }

  @Put(':id/stima')
  @Permesso('vedereRichieste')
  @ApiOperation({
    summary: 'Salva la stima della change request (solo in stima)',
    description:
      'Come una revisione d\'offerta: gruppi e voci (ruolo, giorni a mezze giornate) da TL, PM e PMSenior del progetto; contingenza e condizioni da PM e PMSenior; sconto e prezzo a corpo da chi vede gli importi (403 altrimenti). Con la versione letta: 409 se è cambiata. Restituisce la stima con i totali alle tariffe di oggi.',
  })
  @ApiBody({ schema: { example: { versione: 3, gruppi: [{ nome: 'Sviluppo', voci: [{ ruoloId: '6740a1c2e1f0a1b2c3d4e301', giorni: 3 }] }], contingenzaPercento: 10, scontoPercento: 5 } } })
  salvaStima(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string, @Body() body: unknown) {
    return this.service.salvaStima(u, id, body);
  }

  @Get(':id/preventivo.docx')
  @Permesso('vedereRichieste')
  @ApiOperation({ summary: 'Preventivo della change request in Word (dopo l\'invio; senza costi né margini)' })
  @ApiProduces('application/vnd.openxmlformats-officedocument.wordprocessingml.document')
  preventivo(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string) {
    return this.service.preventivoWord(u, id);
  }
}
