/**
 * Test di integrazione della fase 7 (Richieste evolutive) contro un MongoDB vero (replica set).
 * H0: migrazione 013 (collection, validatori, indici, parametro "richieste"), parametro modificabile dal
 *     controller con i controlli, permesso delle sezioni in /api/auth/me.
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
const NOME_DB = `toolpm_test_${Date.now()}_ric`;
const CARTELLA = join(import.meta.dirname, '../scripts/migrazioni');
const CONTESTO = () => ({ utente: 'sistema:test', ora: new Date() });
const COLLECTION = ['richieste', 'sla_progetti', 'notifiche'];

describe.skipIf(!URI_BASE)('Richieste evolutive (fase 7) con MongoDB vero', () => {
  let app: INestApplication;
  let client: mongoose.mongo.MongoClient;
  let db: mongoose.mongo.Db;
  const cookie: Record<string, string> = {};
  const PERSONE = [
    { nome: 'cora', abilitazione: null, ruoli: ['risorsa', 'commerciale'], risorsa: false },
    { nome: 'paola', abilitazione: 'PM', ruoli: ['risorsa'], risorsa: true },
    { nome: 'carlo', abilitazione: null, ruoli: ['risorsa', 'controller'], risorsa: false },
    { nome: 'rita', abilitazione: null, ruoli: ['risorsa'], risorsa: true },
    { nome: 'ada', abilitazione: null, ruoli: ['admin'], risorsa: false },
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
      const risorsaId = p.risorsa ? new mongoose.Types.ObjectId() : undefined;
      await db.collection('utenti').insertOne({
        email: `${p.nome}@prova.it`,
        passwordHash: hash,
        abilitazione: p.abilitazione,
        ruoli: p.ruoli,
        attivo: true,
        deveCambiarePassword: false,
        ...(risorsaId ? { risorsaId } : {}),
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

  describe('H0 — migrazione 013-richieste', () => {
    const oid = () => new mongoose.Types.ObjectId();

    it('crea le collection con validatori e indici', async () => {
      const nomi = (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name);
      expect(nomi).toEqual(expect.arrayContaining(COLLECTION));

      const progettoId = oid();
      const richiesta = {
        numero: 'BF-2027-0001',
        tipo: 'bugFixing',
        progettoId,
        clienteId: null,
        titolo: 'Totale ordine errato',
        priorita: 'alta',
        stato: 'nuova',
        origine: 'mail',
        sistemaEsterno: null,
        riferimentoEsterno: null,
        ricevutaIl: new Date('2027-01-08'),
        assegnatariIds: [],
        attivitaId: null,
        eventi: [],
        link: [],
        versione: 1,
      };
      const r = db.collection('richieste');
      await r.insertOne(richiesta);
      await expect(r.insertOne({ ...richiesta, _id: undefined })).rejects.toThrow(/duplicate key/);
      await expect(r.insertOne({ ...richiesta, _id: undefined, numero: 'XX-2027-0002' })).rejects.toThrow(/validation/);
      await expect(r.insertOne({ ...richiesta, _id: undefined, numero: 'BF-2027-0003', tipo: 'anomalia' })).rejects.toThrow(/validation/);
      await expect(r.insertOne({ ...richiesta, _id: undefined, numero: 'BF-2027-0004', stato: 'sospesa' })).rejects.toThrow(/validation/);
      await expect(r.insertOne({ ...richiesta, _id: undefined, numero: 'BF-2027-0005', priorita: 'urgente' })).rejects.toThrow(/validation/);
      await expect(
        r.insertOne({ ...richiesta, _id: undefined, numero: 'BF-2027-0006', fatturazione: { modo: 'gratis', accordoId: null } }),
      ).rejects.toThrow(/validation/);

      // Riferimento esterno: unico per sistema, ma molte richieste senza riferimento.
      const esterna = { ...richiesta, _id: undefined, numero: 'AS-2027-0001', tipo: 'assistenza', origine: 'esterna', sistemaEsterno: 'helpdesk', riferimentoEsterno: 'T-55' };
      await r.insertOne(esterna);
      await expect(r.insertOne({ ...esterna, _id: undefined, numero: 'AS-2027-0002' })).rejects.toThrow(/duplicate key/);
      await r.insertOne({ ...richiesta, _id: undefined, numero: 'BF-2027-0007' });

      const sla = { progettoId, livelli: [{ priorita: 'alta', orePresaInCarico: 4, oreRisoluzione: 16 }], versione: 1 };
      await db.collection('sla_progetti').insertOne(sla);
      await expect(db.collection('sla_progetti').insertOne({ ...sla, _id: undefined })).rejects.toThrow(/duplicate key/);
      await expect(
        db.collection('sla_progetti').insertOne({ ...sla, _id: undefined, progettoId: oid(), livelli: [{ priorita: 'alta', orePresaInCarico: -1, oreRisoluzione: 16 }] }),
      ).rejects.toThrow(/validation/);

      const utenteId = oid();
      const notifica = { utenteId, testo: 'AS-2027-0001 in scadenza', link: '/richieste/as', chiave: 'sla:x:inScadenza', letta: false, creataIl: new Date() };
      await db.collection('notifiche').insertOne(notifica);
      await expect(db.collection('notifiche').insertOne({ ...notifica, _id: undefined })).rejects.toThrow(/duplicate key/);
      await db.collection('notifiche').insertOne({ ...notifica, _id: undefined, chiave: null });
      await db.collection('notifiche').insertOne({ ...notifica, _id: undefined, chiave: null });

      const indiciAttivita = (await db.collection('attivita').indexes()).map((i) => JSON.stringify(i.key));
      expect(indiciAttivita).toContain(JSON.stringify({ richiestaId: 1 }));
      for (const c of COLLECTION) await db.collection(c).deleteMany({});
    });

    it('crea il parametro "richieste" senza toccarlo se esiste già, e si può rieseguire', async () => {
      const p = await db.collection('parametri').findOne({ chiave: 'richieste' });
      expect(p!.valore).toEqual({ sogliaScadenzaPercento: 80, giorniPropostaChiusura: 30, oraInizio: 9, oraFine: 18 });
      await db.collection('parametri').updateOne({ chiave: 'richieste' }, { $set: { 'valore.giorniPropostaChiusura': 20 } });
      const m = await import(pathToFileURL(join(CARTELLA, '013-richieste.mjs')).href);
      const r = await m.esegui(db, CONTESTO());
      expect(r).toMatchObject({ validatori: COLLECTION, parametri: 0 });
      expect((await db.collection('parametri').findOne({ chiave: 'richieste' }))!.valore.giorniPropostaChiusura).toBe(20);
      await db.collection('parametri').updateOne({ chiave: 'richieste' }, { $set: { 'valore.giorniPropostaChiusura': 30 } });
    });
  });

  describe('H0 — parametro e permessi', () => {
    it('il controller modifica il parametro "richieste" con i controlli', async () => {
      const put = (valore: unknown, chi = 'carlo') => api().put('/api/parametri/richieste').set('Cookie', cookie[chi]).send({ valore });
      const buono = { sogliaScadenzaPercento: 80, giorniPropostaChiusura: 30, oraInizio: 9, oraFine: 18 };
      expect((await put({ ...buono, sogliaScadenzaPercento: 100 })).status).toBe(400);
      expect((await put({ ...buono, giorniPropostaChiusura: 0 })).status).toBe(400);
      expect((await put({ ...buono, oraInizio: 18, oraFine: 9 })).status).toBe(400);
      expect((await put({ ...buono, oraInizio: 8.5 })).status).toBe(400);
      expect((await put({ ...buono, sogliaScadenzaPercento: 75 })).status).toBe(200);
      expect((await put(buono, 'paola')).status).toBe(403);
      expect((await put(buono)).status).toBe(200);
    });

    it('il permesso delle sezioni arriva al frontend, anche alle risorse (decisione 4)', async () => {
      const vede = async (chi: string) => Boolean(((await api().get('/api/auth/me').set('Cookie', cookie[chi])).body.permessi as Record<string, boolean>).vedereRichieste);
      expect(await vede('cora')).toBe(true);
      expect(await vede('paola')).toBe(true);
      expect(await vede('carlo')).toBe(true);
      expect(await vede('rita')).toBe(true);
      expect(await vede('ada')).toBe(false);
    });
  });
});
