import { BadRequestException, Body, Controller, Get, NotFoundException, Param, Put } from '@nestjs/common';
import { ApiBody, ApiForbiddenResponse, ApiOkResponse, ApiOperation, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { Permesso } from '../auth/decoratori.js';
import { ParametriService } from './parametri.service.js';

/**
 * Controlli sul valore di ogni parametro modificabile. Le chiavi nascono solo dalle migrazioni:
 * le API non creano parametri nuovi.
 */
const VALIDATORI: Record<string, (v: unknown) => string | null> = {
  oreGiorno: (v) =>
    typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 24 ? null : 'oreGiorno deve essere un intero tra 1 e 24',
  soglieEvm: (v) => {
    const s = v as { anticipo?: unknown; ritardo?: unknown; fortementeInRitardo?: unknown } | null;
    const numeri = s && [s.anticipo, s.ritardo, s.fortementeInRitardo].every((n) => typeof n === 'number' && n > 0);
    if (!numeri) return 'soglieEvm deve avere anticipo, ritardo e fortementeInRitardo numerici e positivi';
    const { anticipo, ritardo, fortementeInRitardo } = s as Record<string, number>;
    return anticipo > ritardo && ritardo > fortementeInRitardo
      ? null
      : 'soglieEvm: deve valere anticipo > ritardo > fortementeInRitardo';
  },
  // Fase 5 (offerte): margine minimo, validità predefinita, motivi di perdita.
  offerte: (v) => {
    const o = v as { margineMinimoPercento?: unknown; validitaGiorni?: unknown; motiviPerdita?: unknown } | null;
    if (!o || typeof o.margineMinimoPercento !== 'number' || o.margineMinimoPercento < 0 || o.margineMinimoPercento > 100)
      return 'offerte.margineMinimoPercento deve essere un numero tra 0 e 100';
    if (typeof o.validitaGiorni !== 'number' || !Number.isInteger(o.validitaGiorni) || o.validitaGiorni < 1 || o.validitaGiorni > 365)
      return 'offerte.validitaGiorni deve essere un intero tra 1 e 365';
    const motivi = o.motiviPerdita;
    if (!Array.isArray(motivi) || !motivi.length || !motivi.every((m) => typeof m === 'string' && m.trim()))
      return 'offerte.motiviPerdita deve essere un elenco non vuoto di testi';
    return null;
  },
  // Fase 6 (fatturazione): soglia di avviso dei pacchetti, mesi in avanti dei canoni, avanzamento vecchio.
  fatturazione: (v) => {
    const f = v as { sogliaPacchettoPercento?: unknown; mesiCanoni?: unknown; avanzamentoVecchioGiorni?: unknown } | null;
    const intero = (x: unknown, min: number, max: number) => typeof x === 'number' && Number.isInteger(x) && x >= min && x <= max;
    if (!f || !intero(f.sogliaPacchettoPercento, 1, 100)) return 'fatturazione.sogliaPacchettoPercento deve essere un intero tra 1 e 100';
    if (!intero(f.mesiCanoni, 1, 36)) return 'fatturazione.mesiCanoni deve essere un intero tra 1 e 36';
    if (!intero(f.avanzamentoVecchioGiorni, 1, 365)) return 'fatturazione.avanzamentoVecchioGiorni deve essere un intero tra 1 e 365';
    return null;
  },
  // Fase 7 (richieste): soglia "in scadenza" degli SLA, giorni per proporre la chiusura, orario lavorativo.
  richieste: (v) => {
    const r = v as { sogliaScadenzaPercento?: unknown; giorniPropostaChiusura?: unknown; oraInizio?: unknown; oraFine?: unknown } | null;
    const intero = (x: unknown, min: number, max: number) => typeof x === 'number' && Number.isInteger(x) && x >= min && x <= max;
    if (!r || !intero(r.sogliaScadenzaPercento, 1, 99)) return 'richieste.sogliaScadenzaPercento deve essere un intero tra 1 e 99';
    if (!intero(r.giorniPropostaChiusura, 1, 365)) return 'richieste.giorniPropostaChiusura deve essere un intero tra 1 e 365';
    if (!intero(r.oraInizio, 0, 23) || !intero(r.oraFine, 1, 24) || (r.oraFine as number) <= (r.oraInizio as number))
      return 'richieste.oraInizio e richieste.oraFine devono essere ore intere con l\'inizio prima della fine';
    return null;
  },
};

/** Parametri di sistema (fase 1, blocco B3): li legge chi ha fatto l'accesso, li modifica il controller. */
@ApiTags('parametri')
@ApiUnauthorizedResponse({ description: 'Accesso richiesto' })
@Controller('parametri')
export class ParametriController {
  constructor(private readonly parametri: ParametriService) {}

  @Get()
  @Permesso()
  @ApiOperation({ summary: 'Elenco dei parametri di sistema' })
  @ApiOkResponse({ schema: { example: [{ chiave: 'oreGiorno', valore: 8, descrizione: 'Ore lavorative che fanno un giorno' }] } })
  elenco() {
    return this.parametri.elenco();
  }

  @Put(':chiave')
  @Permesso('gestireParametri')
  @ApiOperation({ summary: 'Modifica il valore di un parametro esistente (solo controller)' })
  @ApiBody({ schema: { example: { valore: 8 } } })
  @ApiForbiddenResponse({ description: 'Riservato al ruolo controller' })
  async modifica(@Param('chiave') chiave: string, @Body() body: { valore?: unknown }) {
    const valida = VALIDATORI[chiave];
    const esistente = (await this.parametri.elenco()).some((p) => p.chiave === chiave);
    if (!valida || !esistente) throw new NotFoundException(`Parametro "${chiave}" non trovato`);
    const problema = valida(body?.valore);
    if (problema) throw new BadRequestException(problema);
    return this.parametri.scrivi(chiave, body.valore);
  }
}
