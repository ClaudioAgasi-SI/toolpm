import { Body, Controller, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { ApiBadRequestResponse, ApiBody, ApiConflictResponse, ApiForbiddenResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Permesso, type UtenteAutenticato, UtenteRichiesta } from '../auth/decoratori.js';
import { leggiFormato } from '../consuntivazione/report/esporta.js';
import { OfferteService } from './offerte.service.js';

const ESEMPIO_STIMA = {
  versione: 1,
  gruppi: [
    { nome: 'Analisi', voci: [{ ruoloId: '6740a1c2e1f0a1b2c3d4e201', giorni: 2 }, { ruoloId: '6740a1c2e1f0a1b2c3d4e202', giorni: 10 }] },
    { nome: 'Sviluppo', voci: [{ ruoloId: '6740a1c2e1f0a1b2c3d4e203', giorni: 20, descrizione: 'Backend e integrazioni' }] },
  ],
  contingenzaPercento: 10,
  scontoPercento: 5,
  prezzoACorpoCentesimi: 3000000,
  condizioni: 'Pagamento a 60 giorni data fattura.',
};

/**
 * Offerte e stima (fase 5, blocco F2), sotto /api/offerte. Il ListinoController (/api/offerte/listino) è
 * registrato prima nel modulo, così "listino" non è mai letto come id di un'offerta.
 * Chi non vede un'offerta riceve 404; gli euro escono solo verso chi li vede (responsabile PM, PMSenior o
 * commerciale; PMSenior; controller).
 */
@ApiTags('offerte')
@Controller()
export class OfferteController {
  constructor(private readonly service: OfferteService) {}

  @Get()
  @Permesso('vedereOfferte')
  @ApiOperation({
    summary: 'Offerte visibili con i filtri, con giorni dell\'ultima revisione; prezzo e margine solo a chi vede gli euro. Con formato=xlsx|csv, il file',
    description: 'Periodo sulla data di creazione. Commerciali, PMSenior e controller vedono tutte le offerte; gli altri quelle di cui sono responsabili o stimatori e quelle dei progetti di cui sono PM.',
  })
  @ApiQuery({ name: 'stato', required: false, description: 'Uno o più stati separati da virgola, oppure aperte / chiuse' })
  @ApiQuery({ name: 'cliente', required: false })
  @ApiQuery({ name: 'responsabile', required: false, description: 'Id dell\'utente responsabile' })
  @ApiQuery({ name: 'tipo', required: false, enum: ['corpo', 'consuntivo', 'pacchetto'] })
  @ApiQuery({ name: 'da', required: false, description: 'AAAA-MM-GG' })
  @ApiQuery({ name: 'a', required: false, description: 'AAAA-MM-GG' })
  @ApiQuery({ name: 'testo', required: false, description: 'Cerca nel numero e nel titolo' })
  @ApiQuery({ name: 'formato', required: false, description: 'xlsx o csv per scaricare l\'elenco' })
  async elenco(@UtenteRichiesta() u: UtenteAutenticato, @Query() query: Record<string, unknown>) {
    const formato = leggiFormato(query.formato);
    return formato ? this.service.esportaElenco(u, query, formato) : this.service.elenco(u, query);
  }

  @Get('pipeline')
  @Permesso('vedereOfferte')
  @ApiOperation({
    summary: 'Pipeline sulle offerte filtrate (stessi filtri dell\'elenco): valore aperto per stato, in scadenza nei prossimi 14 giorni, tasso di successo per numero e per valore',
    description: 'I valori contano solo le offerte di cui chi legge vede gli euro (valoriCompleti false se ne manca qualcuna); le ritirate sono a parte.',
  })
  pipeline(@UtenteRichiesta() u: UtenteAutenticato, @Query() query: Record<string, unknown>) {
    return this.service.pipeline(u, query);
  }

  @Get('persone')
  @Permesso('vedereOfferte')
  @ApiOperation({ summary: 'Utenti attivi da proporre come responsabile (commerciali, PM, PMSenior) o stimatore' })
  persone() {
    return this.service.persone();
  }

  @Post()
  @Permesso('creareOfferte')
  @ApiOperation({
    summary: 'Nuova offerta con la revisione 1 in bozza; numero OFF-AAAA-NNNN assegnato dal sistema',
    description: 'Responsabile: chi crea; un PMSenior può indicare responsabileId (commerciale, PM o PMSenior attivo). validitaGiorni predefinita dal parametro offerte.',
  })
  @ApiBody({ schema: { example: { clienteId: '6740a1c2e1f0a1b2c3d4e101', titolo: 'Portale ordini', tipo: 'corpo', scadenzaRisposta: '2026-12-15', stimatori: [] } } })
  crea(@UtenteRichiesta() u: UtenteAutenticato, @Body() body: unknown) {
    return this.service.crea(u, body);
  }

  @Get(':id')
  @Permesso('vedereOfferte')
  @ApiOperation({ summary: 'Testata, revisione corrente (con i totali ricalcolati se in bozza), elenco delle revisioni e permessi di chi legge' })
  dettaglio(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string) {
    return this.service.dettaglio(u, id);
  }

  @Put(':id')
  @Permesso('vedereOfferte')
  @ApiOperation({ summary: 'Modifica la testata (responsabile o PMSenior) con la versione letta; cliente e tipo solo in bozza; il responsabile lo cambia un PMSenior' })
  @ApiBody({ schema: { example: { versione: 1, titolo: 'Portale ordini B2B', stimatori: ['6740a1c2e1f0a1b2c3d4e305'] } } })
  @ApiConflictResponse({ description: 'Versione superata o offerta chiusa' })
  modifica(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string, @Body() body: unknown) {
    return this.service.modificaTestata(u, id, body);
  }

  @Get(':id/revisioni/:n')
  @Permesso('vedereOfferte')
  @ApiOperation({ summary: 'Una revisione con stima e totali (euro solo a chi li vede)' })
  revisione(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string, @Param('n') n: string) {
    return this.service.revisione(u, id, n);
  }

  @Put(':id/revisioni/:n')
  @Permesso('vedereOfferte')
  @ApiOperation({
    summary: 'Salva la bozza della revisione corrente con la versione letta; i totali si ricalcolano con le tariffe di oggi',
    description: 'Gli stimatori mandano solo versione e gruppi (403 se mandano contingenza, sconto, prezzo o condizioni). Giorni in mezze giornate.',
  })
  @ApiBody({ schema: { example: ESEMPIO_STIMA } })
  @ApiConflictResponse({ description: 'Versione superata o revisione non più in bozza' })
  salvaRevisione(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string, @Param('n') n: string, @Body() body: unknown) {
    return this.service.salvaRevisione(u, id, n, body);
  }

  // ---- Ciclo di vita (F3): ogni azione risponde con il dettaglio aggiornato (come GET /:id) ----

  @Post(':id/revisioni/:n/approvazione')
  @HttpCode(200)
  @Permesso('vedereOfferte')
  @ApiOperation({
    summary: 'Invia in approvazione la revisione corrente in bozza (responsabile o PMSenior)',
    description: 'Controlla stima non vuota, tariffe di costo (e di vendita a consuntivo o a pacchetto) e prezzo (a corpo: quello deciso); 400 con l\'elenco dei problemi. Fotografa tariffe e totali alla data di oggi.',
  })
  @ApiBody({ schema: { example: { versione: 7 } } })
  @ApiBadRequestResponse({ description: 'Controlli non superati: { message, problemi: [...] }' })
  @ApiConflictResponse({ description: 'Stima cambiata nel frattempo o stato non più valido' })
  inviaInApprovazione(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string, @Param('n') n: string, @Body() body: unknown) {
    return this.service.inviaInApprovazione(u, id, n, body);
  }

  @Post(':id/revisioni/:n/esito-approvazione')
  @HttpCode(200)
  @Permesso('vedereOfferte')
  @ApiOperation({
    summary: 'Approva (nota obbligatoria sotto il margine minimo) o respinge con motivo la revisione in approvazione',
    description: 'Un PMSenior, anche se ha preparato lui la revisione. Respinta, la revisione torna in bozza.',
  })
  @ApiBody({ schema: { example: { decisione: 'approva', versione: 8, nota: 'Margine basso accettato: cliente strategico' } } })
  @ApiForbiddenResponse({ description: 'Non PMSenior' })
  esitoApprovazione(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string, @Param('n') n: string, @Body() body: unknown) {
    return this.service.esitoApprovazione(u, id, n, body);
  }

  @Post(':id/invio')
  @HttpCode(200)
  @Permesso('vedereOfferte')
  @ApiOperation({ summary: 'Segna inviata al cliente la revisione approvata (data d\'invio, oggi se manca): la revisione è congelata e parte la validità' })
  @ApiBody({ schema: { example: { data: '2026-12-01' } } })
  segnaInviata(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string, @Body() body: unknown) {
    return this.service.segnaInviata(u, id, body);
  }

  @Post(':id/revisioni')
  @HttpCode(200)
  @Permesso('vedereOfferte')
  @ApiOperation({ summary: 'Nuova revisione in bozza, copia dell\'ultima inviata; la precedente diventa superata' })
  nuovaRevisione(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string) {
    return this.service.nuovaRevisione(u, id);
  }

  @Post(':id/esito')
  @HttpCode(200)
  @Permesso('vedereOfferte')
  @ApiOperation({ summary: 'Esito: vinta o persa (motivo dai parametri) dopo l\'invio, oppure ritirata da ogni stato aperto (responsabile o PMSenior)' })
  @ApiBody({ schema: { example: { stato: 'persa', motivo: 'Prezzo', nota: 'Concorrente più basso del 15%', data: '2026-12-10' } } })
  esito(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string, @Body() body: unknown) {
    return this.service.esito(u, id, body);
  }

  // ---- Dall'offerta vinta al progetto (F4) ----

  @Get(':id/progetto')
  @Permesso('vedereOfferte')
  @ApiOperation({
    summary: 'Anteprima del progetto da creare dall\'offerta vinta (responsabile o PMSenior)',
    description: 'Codice proposto libero, titolo, descrizione, cliente, centro di costo previsto, PM proposto, stime manageriali (giorni con contingenza e costo stimato) dall\'ultima revisione inviata; elenco dei PM possibili. Nessuna attività: le definisce il PM. 409 se l\'offerta non è vinta o il progetto esiste già.',
  })
  anteprimaProgetto(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string) {
    return this.service.anteprimaProgetto(u, id);
  }

  @Post(':id/progetto')
  @Permesso('vedereOfferte')
  @ApiOperation({
    summary: 'Crea il progetto In valutazione, senza attività, dall\'offerta vinta, una volta sola (409 al secondo tentativo)',
    description: 'Campi dell\'anteprima da correggere: codice, titolo, descrizione, centroCostoId, pmRisorsaId. Risponde con il progetto creato e il dettaglio aggiornato dell\'offerta.',
  })
  @ApiBody({ schema: { example: { codice: 'PORT-2026-0001', centroCostoId: '6740a1c2e1f0a1b2c3d4e401', pmRisorsaId: '6740a1c2e1f0a1b2c3d4e501' } } })
  @ApiConflictResponse({ description: 'Offerta non vinta, progetto già creato o codice già usato' })
  creaProgetto(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string, @Body() body: unknown) {
    return this.service.creaProgetto(u, id, body);
  }

  // ---- Esportazioni (F5) ----

  @Get(':id/revisioni/:n/esporta')
  @Permesso('vedereOfferte')
  @ApiOperation({
    summary: 'Stima in Excel (formato=xlsx; importi solo a chi vede gli euro) o documento d\'offerta in Word (formato=docx)',
    description: 'Il documento d\'offerta si prepara da una revisione approvata, inviata o superata, solo per chi vede gli importi; contiene perimetro, giornate, prezzo, condizioni e validità, mai costi né margini.',
  })
  @ApiQuery({ name: 'formato', required: true, enum: ['xlsx', 'docx'] })
  esportaRevisione(@UtenteRichiesta() u: UtenteAutenticato, @Param('id') id: string, @Param('n') n: string, @Query('formato') formato: string) {
    return this.service.esportaRevisione(u, id, n, formato);
  }
}
