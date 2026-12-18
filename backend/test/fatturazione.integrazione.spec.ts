/**
 * Test di integrazione della fase 6 (Fatturazione e SAL) contro un MongoDB vero (replica set).
 * G0: migrazione 012 (collection, validatori, indici, parametro "fatturazione"), parametro modificabile dal
 *     controller con i controlli, permesso della sezione in /api/auth/me.
 * G1: milestone di progetto (chi le vede, chi le gestisce, ciclo, ritardo, versione, storico).
 * G2: piano di fatturazione (accordi, rate a mano e dei canoni, importi nascosti al TL, conferma, correzioni,
 *     rate tolte e ripristinate, elenco, storico).
 * G4: ricavo maturato (a corpo dallo storico degli avanzamenti, a consuntivo con tariffe dell'accordo e del listino,
 *     pacchetto con il consumo), rata del consuntivo e SAL interno alla chiusura del mese, riapertura, raggruppamenti,
 *     riepilogo del progetto, rendiconto, file.
 * G5: SAL per il cliente (proposta, bozza, invio con le milestone fotografate, contestazione e nuovo SAL,
 *     approvazione che sblocca solo le rate scelte, Word senza costi, elenco, storico).
 * G6: previsione di 24 mesi (fatturato registrato, rate alla loro data, senza data a parte, consuntivi stimati da
 *     allocazioni o media di 3 mesi), raggruppamenti, visibilità, file con gli stessi totali.
 * G7: il TL non vede importi in nessuna risposta o file della fatturazione (anche con un SAL che mostra gli importi).
 * G3: ciclo delle rate (lavoro notturno per data e canoni, via libera, milestone raggiunta, fattura singola e su
 *     più rate, storno, rate tolte da fatturare), elenco "Da fatturare" con filtri e file, storico.
 *
 * Si esegue solo se è impostata MONGODB_URI_TEST, es.:
 *   MONGODB_URI_TEST="mongodb://localhost:27017/?directConnection=true" npm test
 */
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import mongoose from 'mongoose';
import request from 'supertest';
import { cifraPassword } from '../src/auth/password.js';
import JSZip from 'jszip';
import { giorniLavorativi, minutiPianificati } from '../src/consuntivazione/report/pianificato-regole.js';
import { MaturazioneJob } from '../src/fatturazione/rate/maturazione.job.js';

const URI_BASE = process.env.MONGODB_URI_TEST;
const NOME_DB = `toolpm_test_${Date.now()}_fat`;
const CARTELLA = join(import.meta.dirname, '../scripts/migrazioni');
const CONTESTO = () => ({ utente: 'sistema:test', ora: new Date() });
const COLLECTION = ['milestone_progetto', 'piani_fatturazione', 'rate_fatturazione', 'sal', 'maturato_mensile'];

describe.skipIf(!URI_BASE)('Fatturazione (fase 6) con MongoDB vero', () => {
  let app: INestApplication;
  let client: mongoose.mongo.MongoClient;
  let db: mongoose.mongo.Db;
  const cookie: Record<string, string> = {};
  const PERSONE = [
    { nome: 'cora', abilitazione: null, ruoli: ['risorsa', 'commerciale'] },
    { nome: 'paola', abilitazione: 'PM', ruoli: ['risorsa'] },
    { nome: 'tito', abilitazione: 'TL', ruoli: ['risorsa'] },
    { nome: 'carlo', abilitazione: null, ruoli: ['risorsa', 'controller'] },
    { nome: 'rita', abilitazione: null, ruoli: ['risorsa'] },
    { nome: 'sara', abilitazione: 'PMSenior', ruoli: ['risorsa'] },
    { nome: 'pino', abilitazione: 'PM', ruoli: ['risorsa'] },
    { nome: 'ugo', abilitazione: null, ruoli: ['risorsa', 'commerciale'] },
  ];
  const utente: Record<string, mongoose.Types.ObjectId> = {};
  const risorsa: Record<string, mongoose.Types.ObjectId> = {};
  const api = () => request(app.getHttpServer());
  const accedi = async (nome: string) => {
    const r = await api().post('/api/auth/login').send({ email: `${nome}@prova.it`, password: 'password-di-prova' });
    cookie[nome] = String(r.headers['set-cookie']).split(';')[0];
  };

  beforeAll(async () => {
    const url = new URL(URI_BASE!);
    url.pathname = `/${NOME_DB}`;
    process.env.MONGODB_URI = url.toString();
    process.env.JWT_SECRET = 'segreto-dei-test';
    delete process.env.ADMIN_EMAIL;
    client = await mongoose.mongo.MongoClient.connect(process.env.MONGODB_URI);
    db = client.db(NOME_DB);
    for (const f of readdirSync(CARTELLA).filter((n) => /^\d{3}-.+\.mjs$/.test(n)).sort()) {
      await (await import(pathToFileURL(join(CARTELLA, f)).href)).esegui(db, CONTESTO());
    }
    const hash = await cifraPassword('password-di-prova');
    for (const p of PERSONE) {
      risorsa[p.nome] = (await db.collection('risorse').insertOne({ cognome: p.nome.toUpperCase(), nome: p.nome, email: `${p.nome}@prova.it` })).insertedId;
      utente[p.nome] = (await db.collection('utenti').insertOne({
        email: `${p.nome}@prova.it`,
        passwordHash: hash,
        abilitazione: p.abilitazione,
        ruoli: p.ruoli,
        attivo: true,
        deveCambiarePassword: false,
        risorsaId: risorsa[p.nome],
      })).insertedId;
    }
    const { AppModule } = await import('../src/app.module.js');
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
    for (const p of PERSONE) await accedi(p.nome);
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    await db?.dropDatabase();
    await client?.close();
  });

  describe('G0 — migrazione 012-fatturazione', () => {
    const oid = () => new mongoose.Types.ObjectId();

    it('crea le collection con validatori e indici', async () => {
      const nomi = (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name);
      expect(nomi).toEqual(expect.arrayContaining(COLLECTION));
      // La collection "rate" del Pianificatore resta com'è.
      expect(nomi).toContain('rate');

      const progettoId = oid();
      const milestone = { progettoId, numero: 1, nome: 'Collaudo', attivitaIds: [], dataPrevista: new Date('2027-03-31'), dataEffettiva: null, stato: 'pianificata', versione: 1 };
      await db.collection('milestone_progetto').insertOne(milestone);
      await expect(db.collection('milestone_progetto').insertOne({ ...milestone, _id: undefined })).rejects.toThrow(/duplicate key/);
      await expect(db.collection('milestone_progetto').insertOne({ ...milestone, _id: undefined, numero: 2, stato: 'boh' })).rejects.toThrow(/validation/);

      const accordo = { _id: oid(), modalita: 'corpo', nome: 'Sviluppo', valoreCentesimi: 3000000, tariffe: [], attivitaIds: [], canone: null };
      const piano = { progettoId, offertaId: null, stato: 'bozza', accordi: [accordo], versione: 1 };
      const pianoId = (await db.collection('piani_fatturazione').insertOne(piano)).insertedId;
      await expect(db.collection('piani_fatturazione').insertOne({ ...piano, _id: undefined })).rejects.toThrow(/duplicate key/);
      await expect(db.collection('piani_fatturazione').insertOne({ ...piano, _id: undefined, progettoId: oid(), accordi: [{ ...accordo, modalita: 'baratto' }] })).rejects.toThrow(/validation/);
      await expect(
        db.collection('piani_fatturazione').insertOne({ ...piano, _id: undefined, progettoId: oid(), accordi: [{ ...accordo, modalita: 'canone', canone: { importoCentesimi: 100000, periodicita: 'settimanale', anticipato: true } }] }),
      ).rejects.toThrow(/validation/);

      const rata = { progettoId, pianoId, accordoId: accordo._id, numero: 1, importoCentesimi: 900000, percentuale: 30, dataPrevista: new Date('2027-01-15'), condizione: 'data', stato: 'prevista', versione: 1 };
      await db.collection('rate_fatturazione').insertOne(rata);
      await expect(db.collection('rate_fatturazione').insertOne({ ...rata, _id: undefined })).rejects.toThrow(/duplicate key/);
      await expect(db.collection('rate_fatturazione').insertOne({ ...rata, _id: undefined, numero: 2, stato: 'pagata' })).rejects.toThrow(/validation/);
      await expect(db.collection('rate_fatturazione').insertOne({ ...rata, _id: undefined, numero: 3, importoCentesimi: -1 })).rejects.toThrow(/validation/);
      await expect(db.collection('rate_fatturazione').insertOne({ ...rata, _id: undefined, numero: 4, condizione: 'consegna' })).rejects.toThrow(/validation/);
      await expect(
        db.collection('rate_fatturazione').insertOne({ ...rata, _id: undefined, numero: 5, stato: 'fatturata', fattura: { data: new Date(), numero: '', importoCentesimi: 900000, da: 'x', il: new Date() } }),
      ).rejects.toThrow(/validation/);

      const sal = { progettoId, numero: 1, data: new Date('2027-02-28'), avanzamento: [{ attivitaId: oid(), percentuale: 55 }], milestone: [], mostraImporti: false, stato: 'bozza', versione: 1 };
      await db.collection('sal').insertOne(sal);
      await expect(db.collection('sal').insertOne({ ...sal, _id: undefined })).rejects.toThrow(/duplicate key/);
      await expect(db.collection('sal').insertOne({ ...sal, _id: undefined, numero: 2, avanzamento: [{ attivitaId: oid(), percentuale: 120 }] })).rejects.toThrow(/validation/);

      const maturato = { mese: '2027-01', progettoId, accordoId: accordo._id, modalita: 'corpo', maturatoCentesimi: 600000, fatturatoCentesimi: 900000, daEmettereCentesimi: 0, anticipatoCentesimi: 300000 };
      await db.collection('maturato_mensile').insertOne(maturato);
      await expect(db.collection('maturato_mensile').insertOne({ ...maturato, _id: undefined })).rejects.toThrow(/duplicate key/);
      await expect(db.collection('maturato_mensile').insertOne({ ...maturato, _id: undefined, mese: '2027-13' })).rejects.toThrow(/validation/);

      const indici = (await db.collection('rate_fatturazione').indexes()).map((i) => JSON.stringify(i.key));
      expect(indici).toEqual(expect.arrayContaining([JSON.stringify({ stato: 1, dataPrevista: 1 }), JSON.stringify({ milestoneId: 1 })]));
      for (const c of COLLECTION) await db.collection(c).deleteMany({});
    });

    it('crea il parametro "fatturazione" senza toccarlo se esiste già, e si può rieseguire', async () => {
      const p = await db.collection('parametri').findOne({ chiave: 'fatturazione' });
      expect(p!.valore).toEqual({ sogliaPacchettoPercento: 80, mesiCanoni: 12, avanzamentoVecchioGiorni: 31 });
      await db.collection('parametri').updateOne({ chiave: 'fatturazione' }, { $set: { 'valore.mesiCanoni': 6 } });
      const m = await import(pathToFileURL(join(CARTELLA, '012-fatturazione.mjs')).href);
      const r = await m.esegui(db, CONTESTO());
      expect(r).toMatchObject({ validatori: COLLECTION, parametri: 0 });
      expect((await db.collection('parametri').findOne({ chiave: 'fatturazione' }))!.valore.mesiCanoni).toBe(6);
      await db.collection('parametri').updateOne({ chiave: 'fatturazione' }, { $set: { 'valore.mesiCanoni': 12 } });
    });
  });

  describe('G0 — parametro e permessi', () => {
    it('il controller modifica il parametro "fatturazione" con i controlli', async () => {
      const put = (valore: unknown, chi = 'carlo') => api().put('/api/parametri/fatturazione').set('Cookie', cookie[chi]).send({ valore });
      expect((await put({ sogliaPacchettoPercento: 0, mesiCanoni: 12, avanzamentoVecchioGiorni: 31 })).status).toBe(400);
      expect((await put({ sogliaPacchettoPercento: 80, mesiCanoni: 40, avanzamentoVecchioGiorni: 31 })).status).toBe(400);
      expect((await put({ sogliaPacchettoPercento: 80, mesiCanoni: 12, avanzamentoVecchioGiorni: 1.5 })).status).toBe(400);
      expect((await put({ sogliaPacchettoPercento: 90, mesiCanoni: 12, avanzamentoVecchioGiorni: 31 })).status).toBe(200);
      expect((await put({ sogliaPacchettoPercento: 80, mesiCanoni: 12, avanzamentoVecchioGiorni: 31 }, 'paola')).status).toBe(403);
      expect((await put({ sogliaPacchettoPercento: 80, mesiCanoni: 12, avanzamentoVecchioGiorni: 31 })).status).toBe(200);
    });

    it('il permesso della sezione arriva al frontend', async () => {
      const vede = async (chi: string) => Boolean(((await api().get('/api/auth/me').set('Cookie', cookie[chi])).body.permessi as Record<string, boolean>).vedereFatturazione);
      expect(await vede('cora')).toBe(true);
      expect(await vede('paola')).toBe(true);
      expect(await vede('tito')).toBe(true);
      expect(await vede('carlo')).toBe(true);
      expect(await vede('rita')).toBe(false);
    });
  });

  describe('G1 — milestone di progetto', () => {
    let progetto: string;
    let altro: string;
    let attivita: Record<string, string>;
    const url = () => `/api/fatturazione/progetti/${progetto}/milestone`;
    const get = (chi: string, u = url()) => api().get(u).set('Cookie', cookie[chi]);
    const post = (chi: string, u: string, body: object = {}) => api().post(u).set('Cookie', cookie[chi]).send(body);
    const put = (chi: string, id: string, body: object) => api().put(`/api/fatturazione/milestone/${id}`).set('Cookie', cookie[chi]).send(body);

    beforeAll(async () => {
      const cliente = (await db.collection('clienti').insertOne({ codice: 'ACME', ragioneSociale: 'Acme S.p.A.', attivo: true })).insertedId;
      const centro = (await db.collection('centri_costo').insertOne({ codice: 'CDC-FAT', descrizione: 'Fatturazione', attivo: true })).insertedId;
      const base = { clienteId: cliente, centroCostoId: centro, soloSuAttivita: false, stato: 'inCorso', percentualeCompletamento: 0, stime: {} };
      const pid = (
        await db.collection('progetti').insertOne({
          ...base,
          codice: 'PORT',
          titolo: 'Portale ordini',
          approvatori: [
            { risorsaId: risorsa.paola, profilo: 'PM' },
            { risorsaId: risorsa.tito, profilo: 'TL' },
          ],
        })
      ).insertedId;
      const altroId = (await db.collection('progetti').insertOne({ ...base, codice: 'ALTRO', titolo: 'Altro', approvatori: [{ risorsaId: risorsa.pino, profilo: 'PM' }] })).insertedId;
      progetto = pid.toHexString();
      altro = altroId.toHexString();
      attivita = {};
      for (const [codice, p] of [['ANAL', pid], ['SVIL', pid], ['EXT', altroId]] as const) {
        attivita[codice] = (await db.collection('attivita').insertOne({ progettoId: p, codice, descrizione: codice, stato: 'attiva', stimaGiorni: 10, percentualeCompletamento: 0, risorseAssegnateIds: [] })).insertedId.toHexString();
      }
      // cora è responsabile di un'offerta del cliente ACME: come commerciale ne vede i progetti; ugo no.
      await db.collection('offerte').insertOne({ numero: 'OFF-2026-9001', clienteId: cliente, titolo: 'Portale', tipo: 'corpo', stato: 'vinta', responsabile: { utenteId: utente.cora } }, { bypassDocumentValidation: true });
    });

    it('il PM del progetto pianifica le milestone, con numero progressivo e attività del progetto', async () => {
      const a = await post('paola', url(), { nome: 'Rilascio 1', dataPrevista: '2027-02-15', attivitaIds: [attivita.ANAL, attivita.SVIL] });
      expect(a.status).toBe(201);
      expect(a.body).toMatchObject({ numero: 1, nome: 'Rilascio 1', stato: 'pianificata', versione: 1, azioni: ['modifica', 'raggiunta', 'annulla'] });
      const b = await post('sara', url(), { nome: 'Collaudo', descrizione: 'Con il cliente', dataPrevista: '2027-03-31' });
      expect(b.body.numero).toBe(2);
      expect((await post('paola', url(), { nome: 'X', dataPrevista: '2027-03-31', attivitaIds: [attivita.EXT] })).status).toBe(400);
      expect((await post('paola', url(), { nome: 'X' })).status).toBe(400);
      for (const chi of ['tito', 'carlo', 'cora']) expect((await post(chi, url(), { nome: 'X', dataPrevista: '2027-03-31' })).status).toBe(403);
      expect((await post('pino', url(), { nome: 'X', dataPrevista: '2027-03-31' })).status).toBe(404);
    });

    it('le leggono TL, controller, PMSenior e il commerciale del cliente; gli altri no', async () => {
      const t = await get('tito');
      expect(t.status).toBe(200);
      expect(t.body.permessi).toEqual({ gestisce: false });
      expect(t.body.milestone.map((m: { nome: string }) => m.nome)).toEqual(['Rilascio 1', 'Collaudo']);
      expect(t.body.milestone[0].azioni).toEqual([]);
      for (const chi of ['carlo', 'sara', 'cora']) expect((await get(chi)).status).toBe(200);
      expect((await get('paola')).body.permessi).toEqual({ gestisce: true });
      expect((await get('ugo')).status).toBe(404);
      expect((await get('pino')).status).toBe(404);
      expect((await get('rita')).status).toBe(403);
      expect((await get('paola', `/api/fatturazione/progetti/${altro}/milestone`)).status).toBe(404);
      expect((await get('paola', '/api/fatturazione/progetti/nonvalido/milestone')).status).toBe(404);
    });

    it('modifica con la versione; ritardo; raggiunta, annullata e ripristinata', async () => {
      const [r1, coll] = (await get('paola')).body.milestone as { _id: string; versione: number }[];
      expect((await put('paola', r1._id, { versione: 1, dataPrevista: '2026-12-01' })).body).toMatchObject({ versione: 2, inRitardo: true });
      expect((await put('paola', r1._id, { versione: 1, nome: 'Vecchia' })).status).toBe(409);
      expect((await put('tito', r1._id, { versione: 2, nome: 'Del TL' })).status).toBe(403);
      expect((await put('paola', r1._id, { versione: 2 })).status).toBe(400);

      const futuro = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
      expect((await post('paola', `/api/fatturazione/milestone/${r1._id}/raggiunta`, { dataEffettiva: futuro })).status).toBe(400);
      const r = await post('paola', `/api/fatturazione/milestone/${r1._id}/raggiunta`, { dataEffettiva: '2026-12-03' });
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ stato: 'raggiunta', inRitardo: false, scostamentoGiorni: 2, azioni: ['ripristina'] });
      expect((await post('paola', `/api/fatturazione/milestone/${r1._id}/raggiunta`)).status).toBe(409);
      expect((await put('paola', r1._id, { versione: r.body.versione, nome: 'Dopo' })).status).toBe(409);
      expect((await post('paola', `/api/fatturazione/milestone/${r1._id}/ripristina`)).body).toMatchObject({ stato: 'pianificata', dataEffettiva: null });

      expect((await post('paola', `/api/fatturazione/milestone/${coll._id}/annulla`, {})).status).toBe(400);
      const a = await post('sara', `/api/fatturazione/milestone/${coll._id}/annulla`, { motivo: 'Tolta dal perimetro' });
      expect(a.body).toMatchObject({ stato: 'annullata', annullamento: { motivo: 'Tolta dal perimetro' } });
      expect((await post('carlo', `/api/fatturazione/milestone/${coll._id}/ripristina`)).status).toBe(403);
      expect((await post('paola', `/api/fatturazione/milestone/${coll._id}/ripristina`)).body).toMatchObject({ stato: 'pianificata', annullamento: null });
    });

    it('ogni modifica è nello Storico, con il nome della milestone', async () => {
      const r = await api().get('/api/consuntivazione/storico?collezione=milestone_progetto').set('Cookie', cookie.carlo);
      expect(r.status).toBe(200);
      const voci = r.body.voci as { documento: string; operazione: string }[];
      expect(voci.map((v) => v.operazione).sort()).toEqual(
        ['creazione', 'creazione', 'modifica', 'stato: annullata', 'stato: pianificata', 'stato: pianificata', 'stato: raggiunta'].sort(),
      );
      expect(new Set(voci.map((v) => v.documento))).toEqual(new Set(['PORT · M1 Rilascio 1', 'PORT · M2 Collaudo']));
    });
  });

  describe('G2 — piano di fatturazione', () => {
    let progetto: string;
    let milestone: { _id: string; numero: number }[];
    const url = () => `/api/fatturazione/progetti/${progetto}/piano`;
    const get = (chi: string) => api().get(url()).set('Cookie', cookie[chi]);
    const salva = (chi: string, body: object) => api().put(url()).set('Cookie', cookie[chi]).send(body);
    const conferma = (chi: string, versione: number) => api().post(`${url()}/conferma`).set('Cookie', cookie[chi]).send({ versione });
    const chiavi = (v: unknown): string[] =>
      Array.isArray(v) ? v.flatMap(chiavi) : v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => [k, ...chiavi(x)]) : [];
    type Rata = { _id: string; accordoId: string; numero: number; importoCentesimi?: number; stato: string; condizione: string; dataPrevista: string | null };
    type Piano = { versione: number; accordi: { _id: string; modalita: string; nome: string }[] };
    // Accordi come li rimanda la pagina: quelli già salvati con _id e le rate previste con il numero.
    const accordiDa = (b: { piano: Piano; rate: Rata[] }, cambia: (a: Record<string, unknown>, rate: Record<string, unknown>[]) => void = () => {}) =>
      b.piano.accordi.map((a) => {
        const x = { ...(a as Record<string, unknown>) };
        for (const k of ['dal', 'al']) if (typeof x[k] === 'string') x[k] = (x[k] as string).slice(0, 10);
        const rate = b.rate
          .filter((r) => r.accordoId === a._id && r.stato === 'prevista' && r.condizione !== 'canone')
          .map((r) => {
            const x = { ...(r as unknown as Record<string, unknown>) };
            // La pagina rimanda la percentuale oppure l'importo, non entrambi.
            if (x.percentuale != null) delete x.importoCentesimi;
            if (typeof x.dataPrevista === 'string') x.dataPrevista = x.dataPrevista.slice(0, 10);
            return x;
          });
        if (a.modalita === 'corpo' || a.modalita === 'pacchetto') x.rate = rate;
        cambia(x, rate);
        return x;
      });

    beforeAll(async () => {
      progetto = String((await db.collection('progetti').findOne({ codice: 'PORT' }))!._id);
      milestone = (await get('paola')).body.milestone;
    });

    it('prima del piano: niente piano; lo prepara il PM del progetto', async () => {
      const r = await get('paola');
      expect(r.status).toBe(200);
      expect(r.body.piano).toBeNull();
      expect(r.body.permessi).toEqual({ vedeEuro: true, modifica: true, conferma: false, annullaRata: true });
      expect((await get('tito')).body.permessi).toEqual({ vedeEuro: false, modifica: false, conferma: false, annullaRata: false });
      expect((await get('carlo')).body.permessi).toEqual({ vedeEuro: true, modifica: false, conferma: false, annullaRata: true });
      expect(milestone.map((m) => m.numero)).toEqual([1, 2]);
    });

    it('il PM salva un piano a corpo con tre rate e un canone mensile', async () => {
      const piano = {
        versione: 0,
        accordi: [
          {
            modalita: 'corpo',
            nome: 'Sviluppo',
            valoreCentesimi: 3000000,
            rate: [
              { descrizione: 'Alla firma', percentuale: 30, dataPrevista: '2027-01-15' },
              { descrizione: 'Fine trimestre', percentuale: 40, dataPrevista: '2027-03-31' },
              { descrizione: 'Collaudo', percentuale: 30, condizione: 'milestone', milestoneId: milestone[1]._id },
            ],
          },
          { modalita: 'canone', nome: 'Assistenza', dal: '2027-01-01', canone: { importoCentesimi: 150000, periodicita: 'mensile', anticipato: true } },
        ],
      };
      for (const chi of ['tito', 'carlo', 'cora']) expect((await salva(chi, piano)).status).toBe(403);
      expect((await salva('pino', piano)).status).toBe(404);
      expect((await salva('paola', { ...piano, versione: 1 })).status).toBe(409);
      const altra = new mongoose.Types.ObjectId().toHexString();
      const conAltra = structuredClone(piano);
      conAltra.accordi[0].rate![2].milestoneId = altra;
      expect((await salva('paola', conAltra)).status).toBe(400);

      const r = await salva('paola', piano);
      expect(r.status).toBe(200);
      expect(r.body.piano).toMatchObject({ stato: 'bozza', versione: 1 });
      const [corpo, canone] = r.body.piano.accordi as { _id: string }[];
      const rate = r.body.rate as Rata[];
      expect(rate.filter((x) => x.accordoId === corpo._id).map((x) => [x.numero, x.importoCentesimi, x.condizione])).toEqual([
        [1, 900000, 'data'],
        [2, 1200000, 'data'],
        [3, 900000, 'milestone'],
      ]);
      // Canone anticipato dal 1° gennaio 2027: una rata per mese fino a 12 mesi da oggi.
      const delCanone = rate.filter((x) => x.accordoId === canone._id);
      const attese = Array.from({ length: 24 }, (_, k) => new Date(Date.UTC(2027, k, 1))).filter((d) => d <= new Date(Date.now() + 366 * 86_400_000));
      expect(delCanone.length).toBeGreaterThan(0);
      expect(delCanone.length).toBeLessThanOrEqual(attese.length);
      expect(delCanone[0]).toMatchObject({ numero: 1, importoCentesimi: 150000, condizione: 'canone', dataPrevista: '2027-01-01T00:00:00.000Z' });
      expect(r.body.totali[0]).toMatchObject({ valoreCentesimi: 3000000, rateCentesimi: 3000000 });
      expect(r.body.problemi).toEqual([]);
    });

    it('il TL legge rate e date senza importi; il commerciale del cliente con gli importi', async () => {
      const t = await get('tito');
      expect(t.body.rate.length).toBeGreaterThan(3);
      expect(chiavi(t.body).filter((k) => /centesimi/i.test(k))).toEqual([]);
      expect(t.body.totali).toBeUndefined();
      expect(t.body.problemi).toBeUndefined();
      expect(t.body.piano.accordi[1].canone).toEqual({ periodicita: 'mensile', anticipato: true });
      expect((await get('cora')).body.rate[0].importoCentesimi).toBe(900000);
      expect((await get('ugo')).status).toBe(404);
    });

    it('le rate devono fare il valore per confermare; la conferma è del PM con la versione giusta', async () => {
      let b = (await get('paola')).body;
      const storta = await salva('paola', { versione: b.piano.versione, accordi: accordiDa(b, (a, rate) => { if (a.modalita === 'corpo') rate[1].percentuale = 35; }) });
      expect(storta.status).toBe(200);
      expect(storta.body.problemi).toEqual(['Sviluppo: le rate fanno 28.500,00 € su un valore di 30.000,00 €']);
      expect((await conferma('paola', storta.body.piano.versione)).status).toBe(400);
      b = (await salva('paola', { versione: storta.body.piano.versione, accordi: accordiDa(storta.body, (a, rate) => { if (a.modalita === 'corpo') rate[1].percentuale = 40; }) })).body;
      expect(b.problemi).toEqual([]);
      // Le rate rimandate tengono il loro numero.
      expect(b.rate.filter((r: Rata) => r.accordoId === b.piano.accordi[0]._id).map((r: Rata) => r.numero)).toEqual([1, 2, 3]);
      expect((await conferma('tito', b.piano.versione)).status).toBe(403);
      expect((await conferma('paola', b.piano.versione - 1)).status).toBe(409);
      const c = await conferma('paola', b.piano.versione);
      expect(c.status).toBe(200);
      expect(c.body.piano.stato).toBe('confermato');
      expect(c.body.permessi).toMatchObject({ modifica: true, conferma: false });
      expect((await conferma('paola', c.body.piano.versione)).status).toBe(409);
    });

    it('confermato: lo correggono anche i controller; deve restare coerente', async () => {
      let b = (await get('carlo')).body;
      expect(b.permessi.modifica).toBe(true);
      const rotto = await salva('paola', { versione: b.piano.versione, accordi: accordiDa(b, (a, rate) => { if (a.modalita === 'corpo') rate.pop(); }) });
      expect(rotto.status).toBe(400);
      expect(rotto.body.message).toMatch(/confermato e deve restare coerente/);
      // Il canone finisce a fine giugno: restano sei rate.
      const r = await salva('carlo', { versione: b.piano.versione, accordi: accordiDa(b, (a) => { if (a.modalita === 'canone') a.al = '2027-06-30'; }) });
      expect(r.status).toBe(200);
      b = r.body;
      const delCanone = b.rate.filter((x: Rata) => x.accordoId === b.piano.accordi[1]._id);
      expect(delCanone.map((x: Rata) => x.numero)).toEqual([1, 2, 3, 4, 5, 6]);
      expect((await get('tito')).body.permessi.modifica).toBe(false);
    });

    it('una rata del canone si toglie con il motivo, resta tolta e si ripristina', async () => {
      const b = (await get('carlo')).body;
      const sesta = (b.rate as Rata[]).find((x) => x.accordoId === b.piano.accordi[1]._id && x.numero === 6)!;
      const annulla = (chi: string, body: object = { motivo: 'Il cliente disdice da giugno' }) => api().post(`/api/fatturazione/rate/${sesta._id}/annulla`).set('Cookie', cookie[chi]).send(body);
      expect((await annulla('tito')).status).toBe(403);
      expect((await annulla('carlo', {})).status).toBe(400);
      const r = await annulla('carlo');
      expect(r.status).toBe(200);
      expect((r.body.rate as Rata[]).find((x) => x._id === sesta._id)).toMatchObject({ stato: 'annullata', annullamento: { motivo: 'Il cliente disdice da giugno' } });
      expect((await annulla('carlo')).status).toBe(409);
      // Un nuovo salvataggio rigenera il canone ma non tocca la rata tolta.
      const dopo = await salva('paola', { versione: r.body.piano.versione, accordi: accordiDa(r.body) });
      expect((dopo.body.rate as Rata[]).find((x) => x._id === sesta._id)!.stato).toBe('annullata');
      const rip = await api().post(`/api/fatturazione/rate/${sesta._id}/ripristina`).set('Cookie', cookie.paola);
      expect((rip.body.rate as Rata[]).find((x) => x._id === sesta._id)!.stato).toBe('prevista');
    });

    it('elenco dei piani: valore solo a chi vede gli euro', async () => {
      const voce = (r: request.Response) => (r.body as { progetto: { codice: string }; piano: unknown; rate: unknown }[]).find((v) => v.progetto.codice === 'PORT');
      const p = await api().get('/api/fatturazione/piani').set('Cookie', cookie.paola);
      expect(voce(p)).toMatchObject({ progetto: { codice: 'PORT', cliente: 'Acme S.p.A.' }, piano: { stato: 'confermato', valoreCentesimi: 3000000 }, rate: { previste: 9, daFatturare: 0, fatturate: 0 } });
      const t = await api().get('/api/fatturazione/piani').set('Cookie', cookie.tito);
      expect(voce(t)!.piano).toEqual({ stato: 'confermato', accordi: [{ modalita: 'corpo', nome: 'Sviluppo' }, { modalita: 'canone', nome: 'Assistenza' }] });
      const pino = (await api().get('/api/fatturazione/piani').set('Cookie', cookie.pino)).body as { progetto: { codice: string }; piano: unknown }[];
      expect(pino.map((v) => [v.progetto.codice, v.piano])).toEqual([['ALTRO', null]]);
      expect((await api().get('/api/fatturazione/piani').set('Cookie', cookie.rita)).status).toBe(403);
    });

    it('nello Storico piano e rate con il progetto', async () => {
      const voci = async (collezione: string) =>
        (await api().get(`/api/consuntivazione/storico?collezione=${collezione}`).set('Cookie', cookie.carlo)).body.voci as { documento: string; operazione: string }[];
      const piano = await voci('piani_fatturazione');
      expect(new Set(piano.map((v) => v.documento))).toEqual(new Set(['PORT · piano di fatturazione']));
      expect(piano.map((v) => v.operazione)).toEqual(expect.arrayContaining(['creazione', 'modifica', 'stato: confermato']));
      const rate = await voci('rate_fatturazione');
      expect(rate.map((v) => [v.documento, v.operazione]).sort()).toEqual([
        ['PORT · Assistenza, rata 6', 'stato: annullata'],
        ['PORT · Assistenza, rata 6', 'stato: prevista'],
      ]);
    });
  });
  describe('G3 — ciclo delle rate e Da fatturare', () => {
    let progetto: string;
    type Rata = {
      _id: string;
      accordoId: string;
      numero: number;
      stato: string;
      condizione: string;
      versione: number;
      importoCentesimi?: number;
      pronta?: { perche: string } | null;
      fattura?: { numero: string; importoCentesimi: number; nota: string | null } | null;
      storni?: { motivo: string }[];
      azioni?: Record<string, boolean>;
    };
    const piano = async (chi = 'paola') => (await api().get(`/api/fatturazione/progetti/${progetto}/piano`).set('Cookie', cookie[chi])).body as { piano: { accordi: { _id: string; nome: string }[] }; rate: Rata[]; milestone: { _id: string; numero: number }[] };
    const rata = async (accordo: number, numero: number) => {
      const b = await piano();
      return b.rate.find((r) => r.accordoId === b.piano.accordi[accordo]._id && r.numero === numero)!;
    };
    const post = (chi: string, u: string, body: object = {}) => api().post(`/api/fatturazione${u}`).set('Cookie', cookie[chi]).send(body);
    const elenco = async (chi: string, q = '') => api().get(`/api/fatturazione/rate${q}`).set('Cookie', cookie[chi]);
    const oggi = new Date().toISOString().slice(0, 10);

    beforeAll(async () => {
      progetto = String((await db.collection('progetti').findOne({ codice: 'PORT' }))!._id);
    });

    it('il lavoro notturno rende da fatturare le rate a data e dei canoni arrivate alla data', async () => {
      const job = app.get(MaturazioneJob);
      const r = await job.esegui('test', new Date('2027-02-01T10:00:00Z'));
      expect(r).toEqual({ piani: 1, mature: 3 });
      expect((await job.esegui('test', new Date('2027-02-01T10:00:00Z')))!.mature).toBe(0);
      const b = await piano();
      const stati = b.rate.map((x) => [b.piano.accordi.findIndex((a) => a._id === x.accordoId), x.numero, x.stato, x.pronta?.perche ?? null]);
      expect(stati.filter((x) => x[2] === 'daFatturare')).toEqual([
        [0, 1, 'daFatturare', 'data'],
        [1, 1, 'daFatturare', 'canone'],
        [1, 2, 'daFatturare', 'canone'],
      ]);
      expect((await rata(0, 1)).azioni).toEqual({ viaLibera: false, fattura: true, storno: false, togli: true });
      // Il TL non vede né fatture né azioni.
      const t = (await piano('tito')).rate[0] as Rata;
      expect(t.fattura).toBeUndefined();
      expect(t.azioni).toBeUndefined();
      expect(t.pronta).toMatchObject({ perche: 'data' });
    });

    it('via libera del PM a una rata prevista', async () => {
      const r2 = await rata(0, 2);
      expect((await post('tito', `/rate/${r2._id}/pronta`, { versione: r2.versione })).status).toBe(404);
      expect((await post('carlo', `/rate/${r2._id}/pronta`, { versione: r2.versione })).status).toBe(403);
      expect((await post('paola', `/rate/${r2._id}/pronta`, { versione: r2.versione - 1 })).status).toBe(409);
      const r = await post('paola', `/rate/${r2._id}/pronta`, { versione: r2.versione });
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ stato: 'daFatturare', pronta: { perche: 'viaLibera' }, permessi: { fattura: true } });
      expect((await post('paola', `/rate/${r2._id}/pronta`, { versione: r.body.versione })).status).toBe(409);
    });

    it('la milestone raggiunta rende da fatturare la rata legata; riportata a pianificata la ritira', async () => {
      const m2 = (await piano()).milestone.find((m) => m.numero === 2)!;
      expect((await post('paola', `/milestone/${m2._id}/annulla`, { motivo: 'X' })).status).toBe(409);
      expect((await post('paola', `/milestone/${m2._id}/raggiunta`, { dataEffettiva: oggi })).status).toBe(200);
      expect(await rata(0, 3)).toMatchObject({ stato: 'daFatturare', pronta: { perche: 'milestone' } });
      expect((await post('paola', `/milestone/${m2._id}/ripristina`)).status).toBe(200);
      expect(await rata(0, 3)).toMatchObject({ stato: 'prevista', pronta: null });
      expect((await post('paola', `/milestone/${m2._id}/raggiunta`, { dataEffettiva: oggi })).status).toBe(200);
      expect((await rata(0, 3)).stato).toBe('daFatturare');
    });

    it('elenco Da fatturare: solo a chi vede gli euro, con i filtri', async () => {
      const p = await elenco('paola');
      expect(p.status).toBe(200);
      const righe = p.body.righe as { progetto: { codice: string }; accordo: { nome: string }; numero: number; condizioneTesto: string }[];
      // Per data di riferimento: la rata della milestone (senza data prevista) conta dal via libera, cioè da oggi.
      expect(righe.map((r) => [r.accordo.nome, r.numero])).toEqual([
        ['Sviluppo', 3],
        ['Assistenza', 1],
        ['Sviluppo', 1],
        ['Assistenza', 2],
        ['Sviluppo', 2],
      ]);
      expect(righe[0].condizioneTesto).toBe('Milestone raggiunta: M2 Collaudo');
      expect(p.body.totali).toEqual({ rate: 5, importoCentesimi: 3000000 + 300000, fatturatoCentesimi: 0 });
      expect((await elenco('cora')).body.totali.rate).toBe(5);
      expect((await elenco('tito')).body.righe).toEqual([]);
      expect((await elenco('ugo')).body.righe).toEqual([]);
      expect((await elenco('rita')).status).toBe(403);
      expect((await elenco('paola', '?modalita=canone')).body.totali.rate).toBe(2);
      expect((await elenco('paola', '?mese=2027-01')).body.righe.map((r: { numero: number }) => r.numero)).toEqual([1, 1]);
      expect((await elenco('paola', '?testo=assist')).body.totali.rate).toBe(2);
      expect((await elenco('paola', '?stato=tutte')).body.totali.rate).toBe(9);
      expect((await elenco('paola', '?mese=2027-13')).status).toBe(400);
    });

    it('fattura emessa: riferimenti, importo diverso solo con nota, mai data futura', async () => {
      const r1 = await rata(0, 1);
      const u = `/rate/${r1._id}/fatturata`;
      const domani = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
      expect((await post('tito', u, { versione: r1.versione, data: oggi, numero: 'FT/1' })).status).toBe(404);
      expect((await post('carlo', u, { versione: r1.versione, data: domani, numero: 'FT/1' })).status).toBe(400);
      expect((await post('carlo', u, { versione: r1.versione, data: oggi, numero: 'FT/1', importoCentesimi: 850000 })).status).toBe(400);
      const r = await post('carlo', u, { versione: r1.versione, data: oggi, numero: 'FT/1', importoCentesimi: 850000, nota: 'Sconto concordato' });
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ stato: 'fatturata', fattura: { numero: 'FT/1', importoCentesimi: 850000, nota: 'Sconto concordato' }, permessi: { storno: true } });
      expect((await post('carlo', u, { versione: r.body.versione, data: oggi, numero: 'FT/1' })).status).toBe(409);
      // Anche il PM del progetto segna le fatture.
      const r2 = await rata(0, 2);
      expect((await post('paola', `/rate/${r2._id}/fatturata`, { versione: r2.versione, data: oggi, numero: 'FT/2' })).body.fattura.importoCentesimi).toBe(1200000);
    });

    it('più rate su una fattura: tutte o nessuna', async () => {
      const [c1, c2, s1] = [await rata(1, 1), await rata(1, 2), await rata(0, 1)];
      const tutte = (rate: Rata[], numero = 'FT/3') => post('carlo', '/rate/fatturate', { rate: rate.map((r) => ({ id: r._id, versione: r.versione })), data: oggi, numero });
      expect((await tutte([c1, s1])).status).toBe(409);
      expect((await rata(1, 1)).stato).toBe('daFatturare');
      expect((await tutte([c1, c1])).status).toBe(400);
      expect((await post('tito', '/rate/fatturate', { rate: [{ id: c1._id, versione: c1.versione }], data: oggi, numero: 'X' })).status).toBe(404);
      const r = await tutte([c1, c2]);
      expect(r.status).toBe(200);
      expect(r.body).toEqual({ fatturate: 2 });
      expect((await rata(1, 2)).fattura).toMatchObject({ numero: 'FT/3', importoCentesimi: 150000 });
    });

    it('storno: la rata torna da fatturare e la fattura resta negli storni; da fatturare si toglie', async () => {
      const c2 = await rata(1, 2);
      expect((await post('carlo', `/rate/${c2._id}/storno`, { versione: c2.versione })).status).toBe(400);
      const r = await post('carlo', `/rate/${c2._id}/storno`, { versione: c2.versione, motivo: 'Nota di credito NC/1' });
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ stato: 'daFatturare', fattura: null, storni: [{ motivo: 'Nota di credito NC/1', fattura: { numero: 'FT/3' } }] });
      expect((await post('carlo', `/rate/${c2._id}/storno`, { versione: r.body.versione, motivo: 'X' })).status).toBe(409);
      const t = await post('carlo', `/rate/${c2._id}/annulla`, { motivo: 'Il cliente non rinnova' });
      expect(t.status).toBe(200);
      expect((await rata(1, 2)).stato).toBe('annullata');
    });

    it('la milestone con una rata già fatturata non torna pianificata', async () => {
      const r3 = await rata(0, 3);
      expect((await post('sara', `/rate/${r3._id}/fatturata`, { versione: r3.versione, data: oggi, numero: 'FT/4' })).status).toBe(200);
      const m2 = (await piano()).milestone.find((m) => m.numero === 2)!;
      const r = await post('paola', `/milestone/${m2._id}/ripristina`);
      expect(r.status).toBe(409);
      expect(r.body.message).toMatch(/già fatturate/);
    });

    it('file Excel e CSV dell\'elenco', async () => {
      const c = await api().get('/api/fatturazione/rate?stato=fatturata&formato=csv').set('Cookie', cookie.carlo);
      expect(c.status).toBe(200);
      expect(c.headers['content-type']).toMatch(/text\/csv/);
      const testo = c.text;
      for (const x of ['FT/1', 'FT/2', 'FT/3', 'FT/4', 'Fatturata', 'Totale']) expect(testo).toContain(x);
      const x = await api().get('/api/fatturazione/rate?formato=xlsx').set('Cookie', cookie.carlo).buffer(true);
      expect(x.status).toBe(200);
      expect(x.headers['content-type']).toMatch(/spreadsheetml/);
    });

    it('nello Storico i passaggi del ciclo, con l\'utente tecnico del lavoro notturno', async () => {
      const voci = (await api().get('/api/consuntivazione/storico?collezione=rate_fatturazione').set('Cookie', cookie.carlo)).body.voci as { documento: string; operazione: string; utente: string }[];
      const ops = voci.map((v) => v.operazione);
      for (const op of ['stato: daFatturare', 'stato: fatturata', 'storno', 'stato: prevista', 'stato: annullata']) expect(ops).toContain(op);
      expect(voci.filter((v) => v.utente === 'sistema:fatturazione').map((v) => v.documento).sort((a, b) => a.localeCompare(b))).toEqual(['PORT · Assistenza, rata 1', 'PORT · Assistenza, rata 2', 'PORT · Sviluppo, rata 1']);
    });
  });
  describe('G4 — consuntivo mensile e ricavo maturato', () => {
    let cons: string;
    let port: string;
    const att: Record<string, mongoose.Types.ObjectId> = {};
    const get = (chi: string, u: string) => api().get(`/api/fatturazione${u}`).set('Cookie', cookie[chi]);
    const periodo = (azione: 'chiusura' | 'riapertura', body: object) => api().post(`/api/consuntivazione/periodi/202610/${azione}`).set('Cookie', cookie.carlo).send(body);
    type Accordo = { nome: string; modalita: string; maturatoCentesimi: number | null; fatturatoCentesimi: number | null; daEmettereCentesimi: number | null; anticipatoCentesimi: number | null; avanzamento: number | null; giornate: number | null; avvisi: string[]; pacchetto: { consumate: number; residue: number; consumoPercento: number } | null; dettaglio: { ruolo: string | null; giornate: number; importoCentesimi: number | null }[] | null };
    type Riga = { codice: string | null; nome: string; progetti: number; accordi: Accordo[] | null; maturatoCentesimi: number | null; giornate: number | null; avvisi: string[] };
    const riga = (righe: Riga[], codice: string) => righe.find((r) => r.codice === codice)!;
    const accordo = (r: Riga, nome: string) => r.accordi!.find((a) => a.nome === nome)!;

    beforeAll(async () => {
      const ruolo = async (codice: string, descrizione: string) => (await db.collection('ruoli').insertOne({ codice, descrizione, attivo: true })).insertedId;
      const svs = await ruolo('SVS', 'Sviluppatore senior');
      const pm = await ruolo('PMR', 'Project manager');
      const ts = await ruolo('TS', 'Tester');
      const dal = new Date('2020-01-01');
      await db.collection('risorse').updateOne({ _id: risorsa.rita }, { $set: { storicoRuoli: [{ ruoloId: svs, dal }] } });
      await db.collection('risorse').updateOne({ _id: risorsa.pino }, { $set: { storicoRuoli: [{ ruoloId: pm, dal }] } });
      await db.collection('risorse').updateOne({ _id: risorsa.sara }, { $set: { storicoRuoli: [{ ruoloId: ts, dal }] } });
      // Il PM non ha tariffa nell'accordo: listino standard 650 € meno lo sconto del 20% = 520 €.
      await db.collection('listino_vendita').insertOne({ ruoloId: pm, clienteId: null, centesimiGiorno: 65000, validoDal: dal, validoAl: null }, { bypassDocumentValidation: true });
      const portDoc = (await db.collection('progetti').findOne({ codice: 'PORT' }))!;
      port = String(portDoc._id);
      const id = (
        await db.collection('progetti').insertOne({ ...portDoc, _id: undefined, codice: 'CONS', titolo: 'Evolutive', percentualeCompletamento: 0, approvatori: [{ risorsaId: risorsa.paola, profilo: 'PM' }] })
      ).insertedId;
      cons = String(id);
      for (const codice of ['CA1', 'CA2']) {
        att[codice] = (await db.collection('attivita').insertOne({ progettoId: id, codice, descrizione: `Attività ${codice}`, stato: 'attiva', stimaGiorni: 10, percentualeCompletamento: 0, risorseAssegnateIds: [] })).insertedId;
      }
      // Ottobre 2026: rita (SVS) 18,5 giornate su CA1, pino (PM) 4 su CA1 e 17 su CA2 (pacchetto), sara (TS, senza
      // tariffa) mezza giornata su CA1; una riga solo inviata di rita non conta.
      const giornate: { r: mongoose.Types.ObjectId; giorno: number; righe: { a: string; minuti: number; stato?: string }[] }[] = [];
      for (let g = 1; g <= 18; g++) giornate.push({ r: risorsa.rita, giorno: g, righe: [{ a: 'CA1', minuti: 480 }] });
      giornate.push({ r: risorsa.rita, giorno: 19, righe: [{ a: 'CA1', minuti: 240 }, { a: 'CA1', minuti: 240, stato: 'inviata' }] });
      for (let g = 1; g <= 4; g++) giornate.push({ r: risorsa.pino, giorno: g, righe: [{ a: 'CA1', minuti: 480 }] });
      for (let g = 5; g <= 21; g++) giornate.push({ r: risorsa.pino, giorno: g, righe: [{ a: 'CA2', minuti: 480 }] });
      giornate.push({ r: risorsa.sara, giorno: 2, righe: [{ a: 'CA1', minuti: 240 }] });
      await db.collection('consuntivi').insertMany(
        giornate.map((x) => ({
          risorsaId: x.r,
          data: new Date(Date.UTC(2026, 9, x.giorno)),
          mese: '202610',
          versione: 1,
          righe: x.righe.map((y) => ({ _id: new mongoose.Types.ObjectId(), progettoId: id, attivitaId: att[y.a], centroCostoId: portDoc.centroCostoId, tipologiaId: new mongoose.Types.ObjectId(), tipologiaCodice: 'ORDINARIA', minuti: y.minuti, stato: y.stato ?? 'approvata' })),
        })),
        { bypassDocumentValidation: true },
      );
      // PORT, a corpo 30.000 €: 20% dal 20 settembre, 55% dal 20 novembre.
      await db.collection('progetti').updateOne({ _id: portDoc._id }, { $set: { percentualeCompletamento: 55 } });
      await db.collection('avanzamenti').insertMany([
        { progettoId: portDoc._id, valorePrecedente: 0, valoreNuovo: 20, il: new Date('2026-09-20T10:00:00Z'), da: 'x' },
        { progettoId: portDoc._id, valorePrecedente: 20, valoreNuovo: 55, il: new Date('2026-11-20T10:00:00Z'), da: 'x' },
      ]);
      const piano = await api()
        .put(`/api/fatturazione/progetti/${cons}/piano`)
        .set('Cookie', cookie.paola)
        .send({
          versione: 0,
          accordi: [
            { modalita: 'consuntivo', nome: 'Evolutive', valoreCentesimi: 2000000, tariffe: [{ ruoloId: String(svs), centesimiGiorno: 38000 }], scontoPercento: 20, attivitaIds: [String(att.CA1)], dal: '2026-01-01' },
            {
              modalita: 'pacchetto',
              nome: 'Assistenza',
              valoreCentesimi: 1000000,
              giornateAcquistate: 20,
              attivitaIds: [String(att.CA2)],
              rate: [{ numero: null, descrizione: 'Alla firma', percentuale: 100, importoCentesimi: null, dataPrevista: '2026-12-01', condizione: 'data', milestoneId: null }],
            },
          ],
        });
      expect(piano.status).toBe(200);
      const conf = await api().post(`/api/fatturazione/progetti/${cons}/piano/conferma`).set('Cookie', cookie.paola).send({ versione: piano.body.piano.versione });
      expect(conf.status).toBe(200);
    });

    it('mese aperto: maturato calcolato al momento per accordo', async () => {
      const r = await get('paola', '/maturato?mese=2026-10');
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ mese: '2026-10', nome: 'ottobre 2026', chiuso: false, salvato: false, raggruppa: 'progetto', vedeEuro: true });
      expect(r.body.al).toBe('2026-10-31T00:00:00.000Z');
      const c = riga(r.body.righe, 'CONS');
      const ev = accordo(c, 'Evolutive');
      expect(ev).toMatchObject({ modalita: 'consuntivo', giornate: 23, maturatoCentesimi: 911000, fatturatoCentesimi: 0, daEmettereCentesimi: 911000 });
      expect(ev.dettaglio!.map((x) => [x.ruolo, x.giornate, x.importoCentesimi])).toEqual(
        expect.arrayContaining([
          ['Sviluppatore senior', 18.5, 703000],
          ['Project manager', 4, 208000],
          ['Tester', 0.5, null],
        ]),
      );
      expect(ev.avvisi).toEqual(['Tester: giornate senza tariffa di vendita, non valorizzate']);
      const as = accordo(c, 'Assistenza');
      expect(as).toMatchObject({ giornate: 17, maturatoCentesimi: 850000, pacchetto: { consumate: 17, residue: 3, consumoPercento: 85 }, avvisi: ['Pacchetto consumato al 85%'] });
      // PORT a corpo al 20% di fine ottobre; novembre al 55%.
      expect(accordo(riga(r.body.righe, 'PORT'), 'Sviluppo')).toMatchObject({ avanzamento: 20, maturatoCentesimi: 600000, fatturatoCentesimi: 0, daEmettereCentesimi: 600000 });
      const nov = await get('paola', '/maturato?mese=2026-11');
      expect(accordo(riga(nov.body.righe, 'PORT'), 'Sviluppo')).toMatchObject({ avanzamento: 55, maturatoCentesimi: 1650000 });
      expect((await get('paola', '/maturato?mese=2099-01')).status).toBe(400);
      expect((await get('paola', '/maturato?raggruppa=boh')).status).toBe(400);
    });

    it('alla chiusura del mese nasce la rata del consuntivo e si salva il SAL interno', async () => {
      const c = await periodo('chiusura', { forzata: true, motivazione: 'Riga di rita da rivedere' });
      expect(c.status).toBe(200);
      const piano = (await get('paola', `/progetti/${cons}/piano`)).body as { rate: { numero: number; condizione: string; stato: string; importoCentesimi: number; descrizione: string; pronta: { perche: string } }[] };
      const rata = piano.rate.find((x) => x.condizione === 'consuntivo')!;
      expect(rata).toMatchObject({ numero: 1, stato: 'daFatturare', importoCentesimi: 911000, descrizione: 'Consuntivo di ottobre 2026', pronta: { perche: 'consuntivo' } });
      const salvate = await db.collection('maturato_mensile').find({ mese: '2026-10' }).toArray();
      expect(salvate.filter((x) => String(x.progettoId) === cons).map((x) => [x.nome, x.maturatoCentesimi])).toEqual(
        expect.arrayContaining([
          ['Evolutive', 911000],
          ['Assistenza', 850000],
        ]),
      );
      const r = await get('paola', '/maturato?mese=2026-10');
      expect(r.body).toMatchObject({ chiuso: true, salvato: true });
      expect(accordo(riga(r.body.righe, 'CONS'), 'Evolutive')).toMatchObject({ maturatoCentesimi: 911000, avvisi: ['Tester: giornate senza tariffa di vendita, non valorizzate'] });
      // Il SAL salvato non cambia se cambiano i dati.
      await db.collection('progetti').updateOne({ codice: 'PORT' }, { $set: { titolo: 'Portale ordini' } });
      await db.collection('avanzamenti').insertOne({ progettoId: new mongoose.Types.ObjectId(port), valorePrecedente: 55, valoreNuovo: 55, il: new Date('2026-10-10T10:00:00Z'), da: 'x' });
      expect(accordo(riga((await get('paola', '/maturato?mese=2026-10')).body.righe, 'PORT'), 'Sviluppo').maturatoCentesimi).toBe(600000);
      await db.collection('avanzamenti').deleteOne({ il: new Date('2026-10-10T10:00:00Z') });
    });

    it('riaprendo il mese rata e SAL interno si tolgono e si rifanno; con la rata fatturata non si riapre', async () => {
      expect((await periodo('riapertura', { motivazione: 'Correzione ore' })).status).toBe(200);
      expect(await db.collection('rate_fatturazione').countDocuments({ condizione: 'consuntivo' })).toBe(0);
      expect(await db.collection('maturato_mensile').countDocuments({ mese: '2026-10' })).toBe(0);
      expect((await get('paola', '/maturato?mese=2026-10')).body).toMatchObject({ chiuso: false, salvato: false });
      expect((await periodo('chiusura', { forzata: true, motivazione: 'Di nuovo' })).status).toBe(200);
      const rata = (await db.collection('rate_fatturazione').findOne({ condizione: 'consuntivo' }))!;
      expect(rata).toMatchObject({ numero: 1, importoCentesimi: 911000 });
      const f = await api()
        .post(`/api/fatturazione/rate/${String(rata._id)}/fatturata`)
        .set('Cookie', cookie.carlo)
        .send({ versione: rata.versione, data: '2026-11-05', numero: 'FT/CONS/10' });
      expect(f.status).toBe(200);
      const r = await periodo('riapertura', { motivazione: 'Altra correzione' });
      expect(r.status).toBe(409);
      expect(r.body.message).toMatch(/già fatturate/);
      expect(await db.collection('periodi').findOne({ mese: '202610' })).toMatchObject({ stato: 'chiuso' });
      // Novembre (aperto): la rata di ottobre è fatturata il 5 novembre.
      const nov = await get('paola', '/maturato?mese=2026-11');
      expect(accordo(riga(nov.body.righe, 'CONS'), 'Evolutive')).toMatchObject({ maturatoCentesimi: 911000, fatturatoCentesimi: 911000, daEmettereCentesimi: 0 });
    });

    it('raggruppamenti, visibilità e file', async () => {
      const cl = await get('carlo', '/maturato?mese=2026-10&raggruppa=cliente');
      expect(cl.body.righe).toHaveLength(1);
      expect(cl.body.righe[0]).toMatchObject({ codice: 'ACME', nome: 'Acme S.p.A.', progetti: 2, maturatoCentesimi: 911000 + 850000 + 600000, accordi: null });
      expect(cl.body.totali.maturatoCentesimi).toBe(2361000);
      const cc = await get('carlo', '/maturato?mese=2026-10&raggruppa=centroCosto');
      expect(cc.body.righe[0]).toMatchObject({ codice: 'CDC-FAT', progetti: 2 });
      // tito (TL di PORT) vede PORT senza importi; CONS no.
      const t = await get('tito', '/maturato?mese=2026-10');
      expect(t.body.vedeEuro).toBe(false);
      expect(t.body.righe.map((x: Riga) => x.codice)).toEqual(['PORT']);
      expect(t.body.righe[0]).toMatchObject({ maturatoCentesimi: null });
      expect(t.body.totali.maturatoCentesimi).toBeNull();
      expect((await get('ugo', '/maturato?mese=2026-10')).body.righe).toEqual([]);
      expect((await get('rita', '/maturato')).status).toBe(403);
      const csv = await get('carlo', '/maturato?mese=2026-10&formato=csv');
      expect(csv.status).toBe(200);
      for (const x of ['Ricavo maturato di ottobre 2026', 'SAL interno salvato', 'CONS', 'Evolutive', 'Pacchetto consumato al 85%', 'Totale']) expect(csv.text).toContain(x);
    });

    it('riepilogo del progetto e rendiconto del mese', async () => {
      const r = await get('paola', `/progetti/${cons}/maturato?mese=2026-10`);
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ chiuso: true, salvato: true, consuntivo: true, totali: { maturatoCentesimi: 1761000 } });
      // La rata del pacchetto (1° dicembre) è maturata alla conferma del piano.
      expect(r.body.rate).toEqual({ valoreCentesimi: 3000000, previsteCentesimi: 0, daFatturareCentesimi: 1000000, fatturateCentesimi: 911000 });
      expect((await get('tito', `/progetti/${port}/maturato?mese=2026-10`)).body).toMatchObject({ vedeEuro: false, rate: null, totali: { maturatoCentesimi: null } });
      expect((await get('ugo', `/progetti/${cons}/maturato`)).status).toBe(404);
      const x = await get('paola', `/progetti/${cons}/rendiconto?mese=2026-10&formato=csv`);
      expect(x.status).toBe(200);
      for (const t of ['Rendiconto di ottobre 2026', 'Evolutive', 'Sviluppatore senior', 'Project manager;4;520;2080', 'Tester;0,5;;', 'Totale;;23;;9110']) expect(x.text).toContain(t);
      const xl = await get('paola', `/progetti/${cons}/rendiconto?mese=2026-10`).buffer(true);
      expect(xl.headers['content-type']).toMatch(/spreadsheetml/);
      expect((await get('tito', `/progetti/${port}/rendiconto?mese=2026-10`)).status).toBe(404);
      expect((await get('paola', `/progetti/${port}/rendiconto?mese=2026-10`)).status).toBe(404);
      expect((await get('paola', `/progetti/${cons}/rendiconto`)).status).toBe(400);
    });
  });
  describe('G5 — SAL per il cliente', () => {
    let prog: string;
    let r1: string;
    let r2: string;
    const att: Record<string, mongoose.Types.ObjectId> = {};
    const req = (chi: string, metodo: 'get' | 'post' | 'put' | 'delete', u: string, body?: object) => {
      const r = api()[metodo](`/api/fatturazione${u}`).set('Cookie', cookie[chi]);
      return body ? r.send(body) : r;
    };
    type Sal = {
      _id: string;
      numero: number;
      stato: string;
      versione: number;
      data: string;
      percentualeComplessiva: number;
      avanzamento: { attivitaId: string; codice: string; percentuale: number }[];
      milestone: { numero: number; statoAlSal: string; inRitardo: boolean }[];
      importi: { maturatoCentesimi: number; fatturatoCentesimi: number } | null;
      rate: { _id: string; numero: number; scelta: boolean }[] | null;
      permessi: Record<string, boolean>;
      sostituisce: { numero: number } | null;
    };
    const rata = async (id: string) => (await db.collection('rate_fatturazione').findOne({ _id: new mongoose.Types.ObjectId(id) }))!;
    const oggi = new Date().toISOString().slice(0, 10);

    beforeAll(async () => {
      const portDoc = (await db.collection('progetti').findOne({ codice: 'PORT' }))!;
      const id = (await db.collection('progetti').insertOne({ ...portDoc, _id: undefined, codice: 'SALX', titolo: 'Gestionale magazzino', percentualeCompletamento: 25, approvatori: [{ risorsaId: risorsa.paola, profilo: 'PM' }] })).insertedId;
      prog = String(id);
      for (const [codice, perc, stato] of [['S1', 30, 'attiva'], ['S2', 0, 'attiva'], ['S0', 100, 'chiusa']] as const) {
        att[codice] = (await db.collection('attivita').insertOne({ progettoId: id, codice, descrizione: `Attività ${codice}`, stato, stimaGiorni: 10, percentualeCompletamento: perc, risorseAssegnateIds: [] })).insertedId;
      }
      const m = (numero: number, nome: string, prevista: string, stato: string, effettiva: string | null) => ({
        progettoId: id,
        numero,
        nome,
        descrizione: null,
        attivitaIds: [],
        dataPrevista: new Date(`${prevista}T00:00:00Z`),
        dataEffettiva: effettiva ? new Date(`${effettiva}T00:00:00Z`) : null,
        stato,
        annullamento: null,
        versione: 1,
      });
      await db.collection('milestone_progetto').insertMany([
        m(1, 'Analisi', '2026-11-10', 'raggiunta', '2026-11-12'),
        m(2, 'Primo rilascio', '2026-12-01', 'pianificata', null),
        m(3, 'Collaudo', '2027-03-01', 'pianificata', null),
        m(4, 'Formazione', '2027-01-15', 'annullata', null),
      ]);
      const piano = await api()
        .put(`/api/fatturazione/progetti/${prog}/piano`)
        .set('Cookie', cookie.paola)
        .send({
          versione: 0,
          accordi: [
            {
              modalita: 'corpo',
              nome: 'Sviluppo',
              valoreCentesimi: 1000000,
              rate: [
                { numero: null, descrizione: 'Primo SAL', percentuale: 40, importoCentesimi: null, dataPrevista: null, condizione: 'sal', milestoneId: null },
                { numero: null, descrizione: 'Secondo SAL', percentuale: 60, importoCentesimi: null, dataPrevista: '2027-04-30', condizione: 'sal', milestoneId: null },
              ],
            },
          ],
        });
      expect(piano.status).toBe(200);
      expect((await api().post(`/api/fatturazione/progetti/${prog}/piano/conferma`).set('Cookie', cookie.paola).send({ versione: piano.body.piano.versione })).status).toBe(200);
      const rate = await db.collection('rate_fatturazione').find({ progettoId: id }).sort({ numero: 1 }).toArray();
      [r1, r2] = rate.map((r) => String(r._id));
      expect(rate.map((r) => [r.condizione, r.stato, r.salId])).toEqual([
        ['sal', 'prevista', null],
        ['sal', 'prevista', null],
      ]);
    });

    it('il PM prepara la bozza proposta dalle percentuali; un solo SAL aperto', async () => {
      expect((await req('carlo', 'post', `/progetti/${prog}/sal`, {})).status).toBe(403);
      expect((await req('tito', 'post', `/progetti/${prog}/sal`, {})).status).toBe(404);
      const r = await req('paola', 'post', `/progetti/${prog}/sal`, { data: '2026-12-10' });
      expect(r.status).toBe(201);
      const s = r.body as Sal;
      expect(s).toMatchObject({ numero: 1, stato: 'bozza', data: '2026-12-10T00:00:00.000Z', percentualeComplessiva: 25, importi: null, sostituisce: null });
      expect(s.avanzamento.map((a) => [a.codice, a.percentuale])).toEqual([
        ['S1', 30],
        ['S2', 0],
      ]);
      expect(s.milestone.map((m) => [m.numero, m.statoAlSal, m.inRitardo])).toEqual([
        [1, 'raggiunta', false],
        [2, 'prossima', true],
        [3, 'prossima', false],
      ]);
      expect(s.rate!.map((x) => [x.numero, x.scelta])).toEqual([
        [1, false],
        [2, false],
      ]);
      expect(s.permessi).toMatchObject({ modifica: true, invio: true, esito: false, elimina: true });
      expect((await req('paola', 'post', `/progetti/${prog}/sal`, {})).status).toBe(409);
      expect((await req('paola', 'get', `/progetti/${prog}/sal`)).body.permessi).toEqual({ crea: false });
      expect((await req('carlo', 'get', `/sal/${s._id}`)).body.permessi).toMatchObject({ modifica: false, vedeEuro: true });
    });

    it('bozza: avanzamento correggibile, importi facoltativi, rate da sbloccare', async () => {
      const s = (await req('paola', 'get', `/progetti/${prog}/sal`)).body.righe[0] as { _id: string };
      const v = (await req('paola', 'get', `/sal/${s._id}`)).body as Sal;
      const corpoSal = (x: object = {}) => ({
        versione: v.versione,
        data: '2026-12-10',
        avanzamento: [
          { attivitaId: String(att.S1), percentuale: 35 },
          { attivitaId: String(att.S2), percentuale: 10 },
        ],
        percentualeComplessiva: 30,
        mostraImporti: true,
        note: 'Primo rilascio in test',
        rate: [r1],
        ...x,
      });
      expect((await req('paola', 'put', `/sal/${s._id}`, corpoSal({ versione: v.versione + 1 }))).status).toBe(409);
      expect((await req('paola', 'put', `/sal/${s._id}`, corpoSal({ avanzamento: [{ attivitaId: String(new mongoose.Types.ObjectId()), percentuale: 1 }] }))).status).toBe(400);
      const altra = (await db.collection('rate_fatturazione').findOne({ progettoId: { $ne: new mongoose.Types.ObjectId(prog) } }))!;
      expect((await req('paola', 'put', `/sal/${s._id}`, corpoSal({ rate: [String(altra._id)] }))).status).toBe(400);
      expect((await req('carlo', 'put', `/sal/${s._id}`, corpoSal())).status).toBe(403);
      const r = await req('paola', 'put', `/sal/${s._id}`, corpoSal());
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ percentualeComplessiva: 30, mostraImporti: true, importi: { maturatoCentesimi: 250000, fatturatoCentesimi: 0 } });
      expect(r.body.rate.map((x: { numero: number; scelta: boolean }) => [x.numero, x.scelta])).toEqual([
        [1, true],
        [2, false],
      ]);
      expect(String((await rata(r1)).salId)).toBe(s._id);
      // Word della bozza: niente costi; gli importi perché scelti.
      const w = await req('paola', 'get', `/sal/${s._id}/esporta?formato=docx`).buffer(true).parse((res, cb) => {
        const parti: Buffer[] = [];
        res.on('data', (c: Buffer) => parti.push(c));
        res.on('end', () => cb(null, Buffer.concat(parti)));
      });
      expect(w.status).toBe(200);
      expect(w.headers['content-disposition']).toContain('SAL-SALX-1.docx');
      const xml = await (await JSZip.loadAsync(w.body as Buffer)).file('word/document.xml')!.async('string');
      for (const t of ['Stato avanzamento lavori n. 1', 'Progetto: SALX', 'Analisi', 'Primo rilascio', 'In ritardo', '35%', 'Valore maturato alla data del SAL: 2.500,00 €', 'Primo rilascio in test']) expect(xml).toContain(t);
      expect(xml).not.toMatch(/cost|margin/i);
    });

    it('invio, contestazione con il motivo e nuovo SAL che lo sostituisce', async () => {
      const id = (await req('paola', 'get', `/progetti/${prog}/sal`)).body.righe[0]._id as string;
      let v = (await req('paola', 'get', `/sal/${id}`)).body as Sal;
      const domani = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
      expect((await req('paola', 'post', `/sal/${id}/invio`, { versione: v.versione, data: domani })).status).toBe(400);
      const inv = await req('paola', 'post', `/sal/${id}/invio`, { versione: v.versione });
      expect(inv.status).toBe(200);
      expect(inv.body).toMatchObject({ stato: 'inviato', permessi: { modifica: false, esito: true }, importi: { maturatoCentesimi: 250000 } });
      // Dall'invio milestone e importi sono fotografati: un cambio dopo non li tocca.
      await db.collection('milestone_progetto').updateOne({ progettoId: new mongoose.Types.ObjectId(prog), numero: 2 }, { $set: { stato: 'raggiunta', dataEffettiva: new Date('2026-12-05T00:00:00Z') } });
      v = (await req('paola', 'get', `/sal/${id}`)).body;
      expect(v.milestone.find((m) => m.numero === 2)).toMatchObject({ statoAlSal: 'prossima', inRitardo: true });
      expect((await req('paola', 'put', `/sal/${id}`, { versione: v.versione, data: '2026-12-10', avanzamento: [] })).status).toBe(409);
      expect((await req('paola', 'post', `/sal/${id}/esito`, { versione: v.versione, esito: 'contestato' })).status).toBe(400);
      const c = await req('paola', 'post', `/sal/${id}/esito`, { versione: v.versione, esito: 'contestato', data: oggi, motivo: 'Manca il secondo modulo' });
      expect(c.status).toBe(200);
      expect(c.body).toMatchObject({ stato: 'contestato', esito: { motivo: 'Manca il secondo modulo' }, permessi: { nuovo: true } });
      expect((await rata(r1)).salId).toBeNull();
      const n = await req('paola', 'post', `/sal/${id}/nuovo`);
      expect(n.status).toBe(201);
      expect(n.body).toMatchObject({ numero: 2, stato: 'bozza', percentualeComplessiva: 30, mostraImporti: true, sostituisce: { numero: 1 } });
      expect(n.body.milestone.find((m: { numero: number }) => m.numero === 2)).toMatchObject({ statoAlSal: 'raggiunta' });
      expect(n.body.rate.filter((x: { scelta: boolean }) => x.scelta).map((x: { numero: number }) => x.numero)).toEqual([1]);
      expect((await req('paola', 'post', `/sal/${id}/nuovo`)).status).toBe(409);
      expect((await req('paola', 'get', `/sal/${id}`)).body.sostituitoDa).toMatchObject({ numero: 2 });
    });

    it('approvazione: diventa da fatturare solo la rata scelta', async () => {
      const id = (await req('paola', 'get', `/progetti/${prog}/sal`)).body.righe[0]._id as string;
      let v = (await req('paola', 'get', `/sal/${id}`)).body as Sal;
      v = (await req('paola', 'post', `/sal/${id}/invio`, { versione: v.versione })).body;
      const a = await req('paola', 'post', `/sal/${id}/esito`, { versione: v.versione, esito: 'approvato', riferimento: 'Mail del referente' });
      expect(a.status).toBe(200);
      expect(a.body).toMatchObject({ stato: 'approvato', esito: { riferimento: 'Mail del referente', motivo: null } });
      expect(await rata(r1)).toMatchObject({ stato: 'daFatturare', pronta: { perche: 'sal' } });
      expect(await rata(r2)).toMatchObject({ stato: 'prevista', salId: null });
      expect((await req('paola', 'get', `/progetti/${prog}/sal`)).body.permessi).toEqual({ crea: true });
    });

    it('bozza tolta, elenco e storico', async () => {
      const b = await req('paola', 'post', `/progetti/${prog}/sal`, {});
      expect(b.body.numero).toBe(3);
      expect((await req('carlo', 'delete', `/sal/${b.body._id}`)).status).toBe(403);
      expect((await req('paola', 'delete', `/sal/${b.body._id}`)).status).toBe(200);
      const e = await req('carlo', 'get', '/sal');
      expect(e.body.righe.filter((x: { progetto: { codice: string } }) => x.progetto.codice === 'SALX').map((x: { numero: number; stato: string }) => [x.numero, x.stato])).toEqual([
        [2, 'approvato'],
        [1, 'contestato'],
      ]);
      expect((await req('carlo', 'get', '/sal?stato=approvato')).body.righe).toHaveLength(1);
      expect((await req('tito', 'get', '/sal')).body.righe.map((x: { progetto: { codice: string } }) => x.progetto.codice)).not.toContain('SALX');
      const voci = (await api().get('/api/consuntivazione/storico?collezione=sal').set('Cookie', cookie.carlo)).body.voci as { documento: string; operazione: string }[];
      expect(voci.map((x) => x.documento)).toContain('SALX · SAL n. 1');
      for (const op of ['creazione', 'modifica', 'stato: inviato', 'stato: contestato', 'stato: approvato', 'cancellazione']) expect(voci.map((x) => x.operazione)).toContain(op);
    });
  });
  describe('G6 — previsione', () => {
    type Cella = { importoCentesimi: number; stimatoCentesimi: number; registratoCentesimi: number };
    type Riga = { codice: string | null; nome: string; mesi: Cella[]; senzaDataCentesimi: number; fatturatoCentesimi: number; previstoCentesimi: number };
    type Previsione = { corrente: string; mesi: { mese: string; tipo: string }[]; righe: Riga[]; totali: { mesi: Cella[]; fatturatoCentesimi: number; previstoCentesimi: number; stimatoCentesimi: number; senzaDataCentesimi: number } };
    const get = (chi: string, q = '') => api().get(`/api/fatturazione/previsione${q}`).set('Cookie', cookie[chi]);
    const corrente = new Date().toISOString().slice(0, 7);
    const sposta = (n: number) => new Date(Date.UTC(+corrente.slice(0, 4), +corrente.slice(5, 7) - 1 + n, 1)).toISOString().slice(0, 7);
    // Media degli ultimi tre mesi: conta l'ottobre 2026 (911.000) solo finché è uno dei tre mesi prima di quello in corso.
    const mediaCons = [sposta(-3), sposta(-2), sposta(-1)].includes('2026-10') ? Math.round(911000 / 3) : 0;
    let allocato: number;
    let cons: mongoose.Types.ObjectId;

    beforeAll(async () => {
      // rita (SVS, 380 € al giorno nell'accordo Evolutive) è allocata al 50% su CONS il mese prossimo.
      cons = (await db.collection('progetti').findOne({ codice: 'CONS' }))!._id;
      const prossimo = sposta(1).replace('-', '');
      await db.collection('risorse').updateOne({ _id: risorsa.rita }, { $set: { planned: [{ mese: prossimo, progettoId: cons, percentualeAllocazione: 50 }] } });
      const r = (await db.collection('risorse').findOne({ _id: risorsa.rita }))!;
      const minuti = minutiPianificati(50, giorniLavorativi(prossimo, r.dataIngresso, r.dataUscita), r.oreContrattualiGiorno ?? 8);
      allocato = Math.round((minuti / 60 / 8) * 38000);
    });

    it('24 mesi: fatturato registrato, rate alla loro data, consuntivi stimati, rate senza data a parte', async () => {
      const r = await get('paola');
      expect(r.status).toBe(200);
      const p = r.body as Previsione;
      expect(p.corrente).toBe(corrente);
      expect(p.mesi).toHaveLength(24);
      expect(p.mesi[11]).toEqual({ mese: sposta(-1), tipo: 'fatturato' });
      expect(p.mesi[12]).toEqual({ mese: corrente, tipo: 'previsto' });
      const i = (m: string) => p.mesi.findIndex((x) => x.mese === m);
      const riga = (c: string) => p.righe.find((x) => x.codice === c)!;
      // SALX: la rata del SAL approvato non ha data; la seconda è ad aprile 2027.
      const salx = riga('SALX');
      expect(salx.senzaDataCentesimi).toBe(400000);
      expect(salx.mesi[i('2027-04' < corrente ? corrente : '2027-04')].importoCentesimi).toBe(600000);
      expect(salx.previstoCentesimi).toBe(600000);
      // CONS: ottobre fatturato a novembre; pacchetto da fatturare e consuntivo stimato nel mese in corso; il mese
      // prossimo dalle allocazioni, quello dopo dalla media degli ultimi tre mesi.
      const c = riga('CONS');
      if (i('2026-11') >= 0 && i('2026-11') < 12) expect(c.mesi[i('2026-11')]).toMatchObject({ importoCentesimi: 911000, stimatoCentesimi: 0 });
      expect(c.mesi[12]).toEqual({ importoCentesimi: 1000000 + mediaCons, stimatoCentesimi: mediaCons, registratoCentesimi: 0 });
      expect(c.mesi[13]).toEqual({ importoCentesimi: allocato, stimatoCentesimi: allocato, registratoCentesimi: 0 });
      expect(c.mesi[14].stimatoCentesimi).toBe(mediaCons);
      // PORT: le fatture emesse in questo mese contano nel mese in corso.
      expect(riga('PORT').mesi[12].registratoCentesimi).toBe(850000 + 1200000 + 900000 + 150000);
      // Totali di colonna e di riga coincidono.
      for (let k = 0; k < 24; k++) expect(p.totali.mesi[k].importoCentesimi).toBe(p.righe.reduce((t, x) => t + x.mesi[k].importoCentesimi, 0));
      expect(p.totali.previstoCentesimi).toBe(p.totali.mesi.slice(12).reduce((t, x) => t + x.importoCentesimi, 0));
      expect(p.totali.fatturatoCentesimi).toBe(p.totali.mesi.slice(0, 12).reduce((t, x) => t + x.importoCentesimi, 0));
      expect(p.totali.stimatoCentesimi).toBe(allocato + mediaCons * 11);
    });

    it('periodi a scelta: tutto passato, tutto futuro, fino a 36 mesi', async () => {
      const base = (await get('carlo')).body as Previsione;
      // I 12 mesi passati da soli: solo fatturato, gli stessi della vista di base.
      const passato = (await get('carlo', `?da=${sposta(-12)}&mesi=12`)).body as Previsione & { da: string; quanti: number };
      expect(passato).toMatchObject({ da: sposta(-12), quanti: 12 });
      expect(passato.mesi.every((m) => m.tipo === 'fatturato')).toBe(true);
      expect(passato.totali).toMatchObject({ fatturatoCentesimi: base.totali.fatturatoCentesimi, previstoCentesimi: 0, stimatoCentesimi: 0 });
      // Dal mese in corso per 36 mesi: solo previsto; i primi 12 come nella vista di base.
      const futuro = (await get('carlo', `?da=${corrente}&mesi=36`)).body as Previsione;
      expect(futuro.mesi).toHaveLength(36);
      expect(futuro.mesi.every((m) => m.tipo === 'previsto')).toBe(true);
      expect(futuro.totali.mesi.slice(0, 12).map((c) => c.importoCentesimi)).toEqual(base.totali.mesi.slice(12).map((c) => c.importoCentesimi));
      expect(futuro.totali.fatturatoCentesimi).toBe(0);
      expect((await get('carlo', '?mesi=37')).status).toBe(400);
      expect((await get('carlo', '?da=2026-13')).status).toBe(400);
      const csv = await get('carlo', `?da=${corrente}&mesi=3&formato=csv`);
      expect(csv.text).toContain('Previsto da');
      expect(csv.text).not.toContain('Fatturato registrato da');
    });

    it('raggruppamenti, visibilità e file con gli stessi totali', async () => {
      const per = (await get('carlo')).body as Previsione;
      const cl = (await get('carlo', '?raggruppa=cliente')).body as Previsione;
      expect(cl.righe).toHaveLength(1);
      expect(cl.righe[0]).toMatchObject({ codice: 'ACME', previstoCentesimi: per.totali.previstoCentesimi, senzaDataCentesimi: per.totali.senzaDataCentesimi });
      expect((await get('carlo', '?raggruppa=centroCosto')).body.righe[0].codice).toBe('CDC-FAT');
      expect((await get('tito')).body.righe).toEqual([]);
      expect((await get('rita')).status).toBe(403);
      expect((await get('carlo', '?raggruppa=boh')).status).toBe(400);
      const csv = await get('carlo', '?formato=csv');
      expect(csv.status).toBe(200);
      const totale = csv.text.split('\n').find((l) => l.startsWith('Totale'))!.split(';');
      const euro = (c: number) => (c / 100).toLocaleString('it-IT', { useGrouping: false, maximumFractionDigits: 2 });
      expect(totale.at(-2)).toBe(euro(per.totali.previstoCentesimi));
      expect(totale.at(-3)).toBe(euro(per.totali.fatturatoCentesimi));
      expect(csv.text).toContain('consuntivi stimati');
      const x = await get('carlo', '?formato=xlsx').buffer(true);
      expect(x.headers['content-type']).toMatch(/spreadsheetml/);
    });
  });
  describe('G7 — il TL non vede mai importi', () => {
    /** Valori diversi da zero in campi di importo (…Centesimi, centesimiGiorno), dovunque nella risposta. */
    const importi = (x: unknown, via = ''): string[] => {
      if (Array.isArray(x)) return x.flatMap((y, i) => importi(y, `${via}[${i}]`));
      if (x && typeof x === 'object') {
        return Object.entries(x).flatMap(([k, v]) =>
          /centesimi/i.test(k) && typeof v === 'number' && v !== 0 ? [`${via}.${k}=${v}`] : importi(v, `${via}.${k}`),
        );
      }
      return [];
    };
    let port: string;
    let sal: string;

    beforeAll(async () => {
      port = String((await db.collection('progetti').findOne({ codice: 'PORT' }))!._id);
      // paola (PM di PORT) prepara un SAL che mostra gli importi al cliente.
      const b = await api().post(`/api/fatturazione/progetti/${port}/sal`).set('Cookie', cookie.paola).send({});
      expect(b.status).toBe(201);
      sal = b.body._id;
      const att = (await db.collection('attivita').find({ progettoId: new mongoose.Types.ObjectId(port) }).toArray()).map((a) => ({ attivitaId: String(a._id), percentuale: 50 }));
      const s = await api()
        .put(`/api/fatturazione/sal/${sal}`)
        .set('Cookie', cookie.paola)
        .send({ versione: b.body.versione, data: new Date().toISOString().slice(0, 10), avanzamento: att, percentualeComplessiva: 55, mostraImporti: true, note: null, rate: [] });
      expect(s.status).toBe(200);
      expect(s.body.importi.maturatoCentesimi).toBeGreaterThan(0);
    });

    it('nelle risposte delle API', async () => {
      const mese = new Date().toISOString().slice(0, 7);
      const percorsi = [
        '/piani',
        `/progetti/${port}/piano`,
        `/progetti/${port}/milestone`,
        '/rate?stato=tutte',
        `/maturato?mese=${mese}`,
        '/maturato?mese=2026-10',
        '/maturato?mese=2026-10&raggruppa=cliente',
        `/progetti/${port}/maturato?mese=2026-10`,
        `/progetti/${port}/maturato`,
        '/sal',
        `/progetti/${port}/sal`,
        `/sal/${sal}`,
        '/previsione',
        '/previsione?raggruppa=cliente',
      ];
      for (const u of percorsi) {
        const r = await api().get(`/api/fatturazione${u}`).set('Cookie', cookie.tito);
        expect(r.status, u).toBe(200);
        expect(importi(r.body), u).toEqual([]);
        expect(JSON.stringify(r.body), u).not.toContain('€');
      }
      // Lo stesso SAL visto dal PM ha gli importi: la differenza è solo di chi legge.
      expect(importi((await api().get(`/api/fatturazione/sal/${sal}`).set('Cookie', cookie.paola)).body)).not.toEqual([]);
    });

    it('nei file', async () => {
      for (const u of ['/rate?formato=csv', '/maturato?mese=2026-10&formato=csv', '/previsione?formato=csv']) {
        const r = await api().get(`/api/fatturazione${u}`).set('Cookie', cookie.tito);
        expect(r.status, u).toBe(200);
        const righe = r.text.split('\n').slice(1);
        // Nessuna cifra diversa da zero nelle colonne in euro: le righe dati sono vuote o hanno solo testo e giornate.
        expect(righe.filter((x) => x.startsWith('PORT') || x.startsWith('ACME')).join('\n'), u).not.toMatch(/€/);
      }
      expect((await api().get('/api/fatturazione/rate?formato=csv').set('Cookie', cookie.tito)).text).not.toContain('PORT');
      expect((await api().get('/api/fatturazione/previsione?formato=csv').set('Cookie', cookie.tito)).text).not.toContain('PORT');
      const maturato = (await api().get('/api/fatturazione/maturato?mese=2026-10&formato=csv').set('Cookie', cookie.tito)).text;
      const riga = maturato.split('\n').find((x) => x.startsWith('PORT'))!;
      // Progetto; accordo; modalità; avanzamento; giornate; poi le quattro colonne in euro vuote.
      expect(riga.split(';').slice(5, 9)).toEqual(['', '', '', '']);
      expect((await api().get(`/api/fatturazione/progetti/${port}/rendiconto?mese=2026-10`).set('Cookie', cookie.tito)).status).toBe(404);
      const w = await api()
        .get(`/api/fatturazione/sal/${sal}/esporta?formato=docx`)
        .set('Cookie', cookie.tito)
        .buffer(true)
        .parse((res, cb) => {
          const parti: Buffer[] = [];
          res.on('data', (c: Buffer) => parti.push(c));
          res.on('end', () => cb(null, Buffer.concat(parti)));
        });
      expect(w.status).toBe(200);
      const xml = await (await JSZip.loadAsync(w.body as Buffer)).file('word/document.xml')!.async('string');
      expect(xml).toContain('Stato avanzamento lavori');
      expect(xml).not.toContain('€');
      expect(xml).not.toContain('Valore maturato');
    });
  });
});
