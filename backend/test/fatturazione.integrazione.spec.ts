/**
 * Test di integrazione della fase 6 (Fatturazione e SAL) contro un MongoDB vero (replica set).
 * G0: migrazione 012 (collection, validatori, indici, parametro "fatturazione"), parametro modificabile dal
 *     controller con i controlli, permesso della sezione in /api/auth/me.
 * G1: milestone di progetto (chi le vede, chi le gestisce, ciclo, ritardo, versione, storico).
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
});
