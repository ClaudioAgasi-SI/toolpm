import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import mongoose, { type ClientSession, type Connection, type Model } from 'mongoose';
import { corpo, idRotta, numero, testo } from '../../comuni/validazione.js';
import { file, type Formato } from '../../consuntivazione/report/esporta.js';
import { AuditService } from '../../infrastruttura/audit.service.js';
import { utenteCorrente } from '../../infrastruttura/contesto-utente.js';
import type { Soggetto } from '../../permessi/regole.js';
import { AccessoFatturazioneService, type PermessiFatturazione, type ProgettoFatturazione } from '../accesso.service.js';
import { MilestoneProgetto } from '../milestone/milestone.schema.js';
import type { Accordo, CondizioneRata, Modalita, RataDoc, StatoRata } from '../piani/piano.js';
import { PianoFatturazione, RataFatturazione } from '../piani/piano.schema.js';
import {
  azioni,
  type DatiFattura,
  dataRiferimento,
  esportazioneRate,
  type FiltriRate,
  importoFatturato,
  leggiFattura,
  leggiFatturaMultipla,
  leggiFiltriRate,
  meseDi,
  NOMI_MODALITA,
  NOMI_STATO_RATA,
  type RigaRata,
} from './ciclo-rate.js';

type Id = mongoose.Types.ObjectId;

type Fattura = { data: Date; numero: string; importoCentesimi: number; nota: string | null; da: string; il: Date };
type RataCiclo = RataDoc & {
  _id: Id;
  progettoId: Id;
  pianoId: Id;
  accordoId: Id;
  versione: number;
  pronta?: { il: Date; perche: CondizioneRata; da: string | null } | null;
  fattura?: Fattura | null;
  storni?: { fattura: Fattura; motivo: string; da: string; il: Date }[];
  annullamento?: { da: string; il: Date; motivo: string } | null;
};
type PianoCiclo = { _id: Id; progettoId: Id; stato: 'bozza' | 'confermato'; accordi: Accordo[] };

const conflitto = () => new ConflictException('La rata è stata modificata da qualcun altro: ricarica e riprova');

const NOMI_CONDIZIONE: Record<CondizioneRata, string> = {
  data: 'A una data',
  viaLibera: 'Al via libera',
  consuntivo: 'Chiusura del mese',
  canone: 'Periodo del canone',
  milestone: 'Milestone raggiunta',
  sal: 'SAL approvato',
};

/**
 * Ciclo delle rate (fase 6, blocco G3): via libera, fattura emessa (anche più rate su una fattura), storno, ed elenco
 * "Da fatturare" con i filtri e il file. ToolPM non emette fatture: si registrano i riferimenti di quelle emesse nel
 * gestionale (decisione 1). Le segnano controller, PMSenior e il PM del progetto (decisione 3).
 */
@Injectable()
export class RateService {
  constructor(
    @InjectModel(RataFatturazione.name) private readonly rate: Model<RataFatturazione>,
    @InjectModel(PianoFatturazione.name) private readonly piani: Model<PianoFatturazione>,
    @InjectModel(MilestoneProgetto.name) private readonly milestone: Model<MilestoneProgetto>,
    @InjectConnection() private readonly connection: Connection,
    private readonly accesso: AccessoFatturazioneService,
    private readonly audit: AuditService,
  ) {}

  // ---- Passaggi di stato ----

  /** Via libera manuale: una rata prevista (di solito "al via libera") diventa da fatturare. PM del progetto e PMSenior. */
  async viaLibera(s: Soggetto, rataId: string, body: unknown) {
    const { rata, permessi } = await this.rataVisibile(s, rataId);
    if (!permessi.gestisce) throw new ForbiddenException('Il via libera lo danno il PM del progetto e i PMSenior');
    this.versione(rata, body);
    if (rata.stato !== 'prevista') throw new ConflictException(`La rata è ${NOMI_STATO_RATA[rata.stato].toLowerCase()}: il via libera si dà solo alle previste`);
    await this.pianoConfermato(rata.pianoId);
    await this.connection.transaction(async (session) => {
      const pronta = { il: new Date(), perche: 'viaLibera' as const, da: utenteCorrente() };
      await this.passa(rata, 'prevista', 'daFatturare', { pronta }, { perche: 'viaLibera' }, session);
    });
    return this.vistaRata(rata._id, permessi);
  }

  /** Segna fatturata una rata da fatturare con i riferimenti della fattura. Controller, PMSenior e PM del progetto. */
  async fatturata(s: Soggetto, rataId: string, body: unknown) {
    const { rata, permessi } = await this.rataVisibile(s, rataId);
    if (!permessi.segnaFatturato) throw new ForbiddenException('Le fatture le registrano il controller, i PMSenior e il PM del progetto');
    this.versione(rata, body);
    const dati = leggiFattura(body, new Date());
    await this.connection.transaction(async (session) => {
      await this.segna(rata, dati, session);
    });
    return this.vistaRata(rata._id, permessi);
  }

  /** Più rate da fatturare su una stessa fattura (anche di progetti diversi dello stesso cliente): tutte o nessuna. */
  async fatturate(s: Soggetto, body: unknown) {
    const { rate: richieste, fattura } = leggiFatturaMultipla(body, new Date());
    const rate = await this.rate.find({ _id: { $in: richieste.map((r) => r.id) } }).lean<RataCiclo[]>().exec();
    const cache = new Map<string, PermessiFatturazione | null>();
    const clienti = new Set<string>();
    for (const r of richieste) {
      const rata = rate.find((x) => String(x._id) === String(r.id));
      if (!rata) throw new NotFoundException('Rata non trovata');
      const chiave = String(rata.progettoId);
      if (!cache.has(chiave)) {
        const a = await this.accesso.progetto(s, rata.progettoId).catch(() => null);
        // Chi non vede gli euro del progetto non vede le sue rate (404, come per la rata singola).
        cache.set(chiave, a?.permessi.vedeEuro ? a.permessi : null);
        if (a) clienti.add(String(a.progetto.clienteId ?? ''));
      }
      const permessi = cache.get(chiave);
      if (!permessi) throw new NotFoundException('Rata non trovata');
      if (!permessi.segnaFatturato) throw new ForbiddenException('Le fatture le registrano il controller, i PMSenior e il PM del progetto');
      if (rata.versione !== r.versione) throw conflitto();
    }
    if (clienti.size > 1) throw new BadRequestException('rate: una fattura è di un solo cliente');
    await this.connection.transaction(async (session) => {
      for (const rata of rate) await this.segna(rata, { ...fattura, importoCentesimi: null }, session);
    });
    return { fatturate: rate.length };
  }

  /**
   * Storno: la fattura della rata è stata stornata (nota di credito nel gestionale); la rata torna da fatturare e la
   * fattura va nello storico degli storni. Chi segna le fatture.
   */
  async storno(s: Soggetto, rataId: string, body: unknown) {
    const { rata, permessi } = await this.rataVisibile(s, rataId);
    if (!permessi.segnaFatturato) throw new ForbiddenException('Gli storni li registrano il controller, i PMSenior e il PM del progetto');
    this.versione(rata, body);
    const motivo = testo(corpo(body).motivo, 'motivo', { obbligatorio: true, max: 500 })!;
    if (rata.stato !== 'fatturata' || !rata.fattura) throw new ConflictException('Si storna solo una rata fatturata');
    const storno = { fattura: rata.fattura, motivo, da: utenteCorrente(), il: new Date() };
    await this.connection.transaction(async (session) => {
      const r = await this.rate
        .updateOne({ _id: rata._id, stato: 'fatturata', versione: rata.versione }, { $set: { stato: 'daFatturare', fattura: null }, $push: { storni: storno }, $inc: { versione: 1 } }, { session })
        .exec();
      if (!r.modifiedCount) throw conflitto();
      await this.audit.registra(
        { collezione: 'rate_fatturazione', documentoId: rata._id, operazione: 'storno', prima: { stato: 'fatturata', fattura: rata.fattura!.numero }, dopo: { stato: 'daFatturare', motivo } },
        session,
      );
    });
    return this.vistaRata(rata._id, permessi);
  }

  private async segna(rata: RataCiclo, dati: DatiFattura, session: ClientSession) {
    if (rata.stato !== 'daFatturare') throw new ConflictException(`La rata ${rata.numero} è ${NOMI_STATO_RATA[rata.stato].toLowerCase()}: si segnano fatturate solo le rate da fatturare`);
    const importo = importoFatturato(rata.importoCentesimi, dati);
    const fattura: Fattura = { data: dati.data, numero: dati.numero, importoCentesimi: importo, nota: dati.nota, da: utenteCorrente(), il: new Date() };
    const r = await this.rate.updateOne({ _id: rata._id, stato: 'daFatturare', versione: rata.versione }, { $set: { stato: 'fatturata', fattura }, $inc: { versione: 1 } }, { session }).exec();
    if (!r.modifiedCount) throw conflitto();
    await this.audit.registra(
      {
        collezione: 'rate_fatturazione',
        documentoId: rata._id,
        operazione: 'stato: fatturata',
        prima: { stato: 'daFatturare' },
        dopo: { stato: 'fatturata', fattura: dati.numero, data: dati.data, importoCentesimi: importo, ...(dati.nota ? { nota: dati.nota } : {}) },
      },
      session,
    );
  }

  private async passa(rata: RataCiclo, da: StatoRata, a: StatoRata, $set: Record<string, unknown>, dettagli: Record<string, unknown>, session: ClientSession) {
    const r = await this.rate.updateOne({ _id: rata._id, stato: da, versione: rata.versione }, { $set: { ...$set, stato: a }, $inc: { versione: 1 } }, { session }).exec();
    if (!r.modifiedCount) throw conflitto();
    await this.audit.registra({ collezione: 'rate_fatturazione', documentoId: rata._id, operazione: `stato: ${a}`, prima: { stato: da }, dopo: { stato: a, ...dettagli } }, session);
  }

  private versione(rata: RataCiclo, body: unknown) {
    const v = numero(corpo(body).versione, 'versione', { obbligatorio: true, intero: true, min: 1 })!;
    if (v !== rata.versione) throw conflitto();
  }

  private async pianoConfermato(pianoId: Id) {
    const p = await this.piani.findById(pianoId, { stato: 1 }).lean().exec();
    if (p?.stato !== 'confermato') throw new ConflictException('Il piano di fatturazione non è ancora confermato');
  }

  /** La rata se chi chiede ne vede gli euro (404 altrimenti: il TL non entra nel ciclo delle rate). */
  private async rataVisibile(s: Soggetto, rataId: string) {
    const _id = idRotta(rataId);
    const rata = _id ? await this.rate.findById(_id).lean<RataCiclo>().exec() : null;
    if (!rata) throw new NotFoundException('Rata non trovata');
    const a = await this.accesso.progetto(s, rata.progettoId).catch(() => null);
    if (!a?.permessi.vedeEuro) throw new NotFoundException('Rata non trovata');
    return { rata, progetto: a.progetto, permessi: a.permessi };
  }

  private async vistaRata(id: Id, permessi: PermessiFatturazione) {
    const r = await this.rate.findById(id).lean<RataCiclo>().exec();
    return { ...vistaCiclo(r!), permessi: azioni(r!, permessi) };
  }

  // ---- Elenco "Da fatturare" ----

  /** Rate dei progetti di cui chi legge vede gli euro, con i filtri; ordinate per data di riferimento. */
  async elenco(s: Soggetto, q: Record<string, unknown>) {
    const filtri = leggiFiltriRate(q);
    const { righe, totali } = await this.righe(s, filtri);
    return { filtri: { ...filtri, clienteId: filtri.clienteId, centroCostoId: filtri.centroCostoId }, righe, totali };
  }

  async esporta(s: Soggetto, q: Record<string, unknown>, formato: Formato) {
    const filtri = leggiFiltriRate(q);
    const { righe } = await this.righe(s, filtri);
    const note = [`Stato: ${filtri.stato === 'tutte' ? 'tutte' : NOMI_STATO_RATA[filtri.stato]}`];
    if (filtri.mese) note.push(`Mese: ${filtri.mese}`);
    if (filtri.modalita) note.push(`Modalità: ${NOMI_MODALITA[filtri.modalita]}`);
    if (filtri.testo) note.push(`Testo: ${filtri.testo}`);
    const esportate: RigaRata[] = righe.map((r) => ({
      progetto: r.progetto.codice,
      cliente: r.progetto.cliente,
      accordo: r.accordo.nome,
      modalita: r.accordo.modalita,
      numero: r.numero,
      descrizione: r.descrizione ?? '',
      condizione: r.condizioneTesto,
      dataPrevista: r.dataPrevista,
      prontaIl: r.pronta?.il ?? null,
      stato: r.stato,
      importoCentesimi: r.importoCentesimi,
      fatturaNumero: r.fattura?.numero ?? null,
      fatturaData: r.fattura?.data ?? null,
      fatturaImportoCentesimi: r.fattura?.importoCentesimi ?? null,
    }));
    return file(esportazioneRate(esportate, note), formato);
  }

  private async righe(s: Soggetto, f: FiltriRate) {
    const visibili = (await this.accesso.progettiVisibili(s)).filter(
      (v) =>
        v.permessi.vedeEuro &&
        (!f.clienteId || String(v.progetto.clienteId) === String(f.clienteId)) &&
        (!f.centroCostoId || String(v.progetto.centroCostoId) === String(f.centroCostoId)),
    );
    const perId = new Map(visibili.map((v) => [String(v.progetto._id), v]));
    const ids = visibili.map((v) => v.progetto._id);
    const piani = await this.piani.find({ progettoId: { $in: ids }, stato: 'confermato' }).lean<PianoCiclo[]>().exec();
    const pianoDi = new Map(piani.map((p) => [String(p._id), p]));
    const stati: StatoRata[] = f.stato === 'tutte' ? ['prevista', 'daFatturare', 'fatturata', 'annullata'] : [f.stato];
    const rate = await this.rate
      .find({ pianoId: { $in: piani.map((p) => p._id) }, stato: { $in: stati } })
      .lean<RataCiclo[]>()
      .exec();
    const [clienti, milestone] = await Promise.all([
      this.connection
        .collection<{ _id: Id; codice: string; ragioneSociale?: string }>('clienti')
        .find({ _id: { $in: visibili.map((v) => v.progetto.clienteId).filter((x): x is Id => !!x) } }, { projection: { codice: 1, ragioneSociale: 1 } })
        .toArray(),
      this.milestone.find({ _id: { $in: rate.map((r) => r.milestoneId).filter((x): x is Id => !!x) } }, { numero: 1, nome: 1, stato: 1 }).lean().exec(),
    ]);
    const nomeCliente = new Map(clienti.map((c) => [String(c._id), c.ragioneSociale ?? c.codice]));
    const nomeMilestone = new Map(milestone.map((m) => [String(m._id), `M${m.numero} ${m.nome}`]));
    const testoCerca = f.testo?.toLowerCase();

    const righe = rate
      .map((r) => {
        const v = perId.get(String(r.progettoId))!;
        const piano = pianoDi.get(String(r.pianoId))!;
        const accordo = piano.accordi.find((a) => String(a._id) === String(r.accordoId));
        const progetto: ProgettoFatturazione = v.progetto;
        const condizioneTesto =
          r.condizione === 'milestone' && r.milestoneId ? `${NOMI_CONDIZIONE.milestone}: ${nomeMilestone.get(String(r.milestoneId)) ?? '—'}` : NOMI_CONDIZIONE[r.condizione];
        return {
          ...vistaCiclo(r),
          progetto: { _id: progetto._id, codice: progetto.codice, titolo: progetto.titolo, cliente: progetto.clienteId ? (nomeCliente.get(String(progetto.clienteId)) ?? null) : null, clienteId: progetto.clienteId ?? null },
          accordo: { _id: r.accordoId, nome: accordo?.nome ?? '—', modalita: (accordo?.modalita ?? 'corpo') as Modalita },
          condizioneTesto,
          dataRiferimento: dataRiferimento(r),
          permessi: azioni(r, v.permessi),
        };
      })
      .filter((r) => !f.modalita || r.accordo.modalita === f.modalita)
      .filter((r) => !f.mese || meseDi(r.dataRiferimento) === f.mese)
      .filter(
        (r) =>
          !testoCerca ||
          [r.progetto.codice, r.progetto.titolo, r.progetto.cliente, r.accordo.nome, r.descrizione, r.fattura?.numero].some((x) => x?.toLowerCase().includes(testoCerca)),
      )
      .sort(
        (a, b) =>
          (a.dataRiferimento?.getTime() ?? Infinity) - (b.dataRiferimento?.getTime() ?? Infinity) || a.progetto.codice.localeCompare(b.progetto.codice) || a.numero - b.numero,
      );
    const totali = {
      rate: righe.length,
      importoCentesimi: righe.reduce((t, r) => t + r.importoCentesimi, 0),
      fatturatoCentesimi: righe.reduce((t, r) => t + (r.fattura?.importoCentesimi ?? 0), 0),
    };
    return { righe, totali };
  }
}

/** I campi del ciclo di una rata (sempre con gli euro: le vedono solo i lettori degli euro). */
export function vistaCiclo(r: RataCiclo) {
  return {
    _id: r._id,
    progettoId: r.progettoId,
    accordoId: r.accordoId,
    numero: r.numero,
    descrizione: r.descrizione ?? null,
    importoCentesimi: r.importoCentesimi,
    dataPrevista: r.dataPrevista ?? null,
    condizione: r.condizione,
    milestoneId: r.milestoneId ?? null,
    periodo: r.periodo ?? null,
    stato: r.stato,
    pronta: r.pronta ?? null,
    fattura: r.fattura ?? null,
    storni: r.storni ?? [],
    annullamento: r.annullamento ?? null,
    versione: r.versione,
  };
}
