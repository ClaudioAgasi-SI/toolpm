/**
 * Test di integrazione della fase 6 (Fatturazione e SAL) contro un MongoDB vero (replica set).
 * G0: migrazione 012 (collection, validatori, indici, parametro "fatturazione"), parametro modificabile dal
 *     controller con i controlli, permesso della sezione in /api/auth/me.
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
  ];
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
      await db.collection('utenti').insertOne({
        email: `${p.nome}@prova.it`,
        passwordHash: hash,
        abilitazione: p.abilitazione,
        ruoli: p.ruoli,
        attivo: true,
        deveCambiarePassword: false,
      });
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
});
