/**
 * Test di integrazione della fase 5 (Offerte e preventivi) contro un MongoDB vero (replica set).
 * F0: migrazione 011 (collection, validatori, indici, parametro "offerte"), parametro modificabile dal controller,
 * ruolo globale commerciale assegnato dall'amministratore e permessi della sezione in /api/auth/me.
 * F1: listino di vendita (permessi, sovrapposizioni, storico) e tariffe applicabili alla data.
 * F2: creazione con numero progressivo (anche in parallelo), testata, stima dell'esempio "Portale ordini" al
 *     centesimo, versione e 409, stimatori senza euro, visibilità e storico.
 * F3: ciclo di vita completo (approvazione con i controlli e la fotografia delle tariffe, PMSenior che approva la sua,
 *     nota sotto il margine minimo, rifiuto, invio, revisione congelata, nuova revisione, scadenza, esito, ritiro).
 * F5: filtri dell'elenco, pipeline, Excel e CSV dell'elenco, Excel della stima, documento d'offerta in Word (riservatezza).
 * F4: dall'offerta vinta al progetto senza attività (anteprima, correzioni, creazione una volta sola anche in parallelo, scheda costi).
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
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import request from 'supertest';
import { cifraPassword } from '../src/auth/password.js';

const URI_BASE = process.env.MONGODB_URI_TEST;
const NOME_DB = `toolpm_test_${Date.now()}_off`;
const CARTELLA = join(import.meta.dirname, '../scripts/migrazioni');
const CONTESTO = () => ({ utente: 'sistema:test', ora: new Date() });

describe.skipIf(!URI_BASE)('Offerte (fase 5) con MongoDB vero', () => {
  let app: INestApplication;
  let client: mongoose.mongo.MongoClient;
  let db: mongoose.mongo.Db;
  const cookie: Record<string, string> = {};
  const utente: Record<string, mongoose.Types.ObjectId> = {};
  const PERSONE = [
    { nome: 'adele', abilitazione: null, ruoli: ['admin'] },
    { nome: 'cora', abilitazione: null, ruoli: ['risorsa'] },
    { nome: 'paola', abilitazione: 'PM', ruoli: ['risorsa'] },
    { nome: 'sara', abilitazione: 'PMSenior', ruoli: ['risorsa'] },
    { nome: 'tito', abilitazione: 'TL', ruoli: ['risorsa'] },
    { nome: 'carlo', abilitazione: null, ruoli: ['risorsa', 'controller'] },
  ];
  const api = () => request(app.getHttpServer());
  const come = (chi: string, url: string) => api().get(url).set('Cookie', cookie[chi]);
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
      utente[p.nome] = (
        await db.collection('utenti').insertOne({
          email: `${p.nome}@prova.it`,
          passwordHash: hash,
          abilitazione: p.abilitazione,
          ruoli: p.ruoli,
          attivo: true,
          deveCambiarePassword: false,
        })
      ).insertedId;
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

  describe('F0 — migrazione 011-offerte', () => {
    const offerta = (numero: string) => ({
      numero,
      clienteId: new mongoose.Types.ObjectId(),
      titolo: 'Portale ordini',
      tipo: 'corpo',
      stato: 'bozza',
      responsabile: { utenteId: new mongoose.Types.ObjectId() },
      stimatori: [],
      revisioneCorrente: 1,
      versione: 1,
    });

    it('crea le collection con validatori e indici', async () => {
      const nomi = (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name);
      expect(nomi).toEqual(expect.arrayContaining(['offerte', 'offerte_revisioni', 'listino_vendita', 'contatori']));
      await db.collection('offerte').insertOne(offerta('OFF-2026-0001'));
      await expect(db.collection('offerte').insertOne(offerta('OFF-2026-0001'))).rejects.toThrow(/duplicate key/);
      await expect(db.collection('offerte').insertOne(offerta('2026-1'))).rejects.toThrow(/validation/);
      await expect(db.collection('offerte').insertOne({ ...offerta('OFF-2026-0002'), tipo: 'canone' })).rejects.toThrow(/validation/);
      const offertaId = new mongoose.Types.ObjectId();
      const ruoloId = new mongoose.Types.ObjectId();
      const revisione = { offertaId, numero: 1, stato: 'bozza', gruppi: [{ _id: new mongoose.Types.ObjectId(), nome: 'Analisi', voci: [{ _id: new mongoose.Types.ObjectId(), ruoloId, giorni: 2.5 }] }], contingenzaPercento: 10, scontoPercento: 0, versione: 1 };
      await db.collection('offerte_revisioni').insertOne(revisione);
      await expect(db.collection('offerte_revisioni').insertOne({ ...revisione, _id: undefined, numero: 2, stato: 'boh' })).rejects.toThrow(/validation/);
      await expect(db.collection('offerte_revisioni').insertOne({ ...revisione, _id: undefined, numero: 3, contingenzaPercento: 120 })).rejects.toThrow(/validation/);
      await expect(db.collection('offerte_revisioni').insertOne({ ...revisione, _id: undefined })).rejects.toThrow(/duplicate key/);
      const voce = { ruoloId, clienteId: null, validoDal: new Date('2026-01-01'), validoAl: null, centesimiGiorno: 50000 };
      await db.collection('listino_vendita').insertOne(voce);
      await expect(db.collection('listino_vendita').insertOne({ ...voce, _id: undefined })).rejects.toThrow(/duplicate key/);
      await expect(db.collection('listino_vendita').insertOne({ ...voce, _id: undefined, validoDal: new Date('2027-01-01'), centesimiGiorno: -1 })).rejects.toThrow(/validation/);
      const indici = (await db.collection('progetti').indexes()).map((i) => JSON.stringify(i.key));
      expect(indici).toContain(JSON.stringify({ offertaId: 1 }));
      for (const c of ['offerte', 'offerte_revisioni', 'listino_vendita']) await db.collection(c).deleteMany({});
    });

    it('crea il parametro "offerte" senza toccarlo se esiste già, e si può rieseguire', async () => {
      const p = await db.collection('parametri').findOne({ chiave: 'offerte' });
      expect(p!.valore).toEqual({ margineMinimoPercento: 25, validitaGiorni: 60, motiviPerdita: ['Prezzo', 'Tempi', 'Concorrente', 'Rinuncia del cliente', 'Altro'] });
      await db.collection('parametri').updateOne({ chiave: 'offerte' }, { $set: { 'valore.margineMinimoPercento': 30 } });
      const m = await import(pathToFileURL(join(CARTELLA, '011-offerte.mjs')).href);
      const r = await m.esegui(db, CONTESTO());
      expect(r).toMatchObject({ validatori: ['offerte', 'offerte_revisioni', 'listino_vendita', 'contatori'], parametri: 0 });
      expect((await db.collection('parametri').findOne({ chiave: 'offerte' }))!.valore.margineMinimoPercento).toBe(30);
      await db.collection('parametri').updateOne({ chiave: 'offerte' }, { $set: { 'valore.margineMinimoPercento': 25 } });
    });
  });

  describe('F0 — parametro, ruolo commerciale, permessi', () => {
    it('il controller modifica il parametro "offerte" con i controlli', async () => {
      const put = (valore: unknown) => api().put('/api/parametri/offerte').set('Cookie', cookie.carlo).send({ valore });
      expect((await put({ margineMinimoPercento: 120, validitaGiorni: 60, motiviPerdita: ['Prezzo'] })).status).toBe(400);
      expect((await put({ margineMinimoPercento: 25, validitaGiorni: 0, motiviPerdita: ['Prezzo'] })).status).toBe(400);
      expect((await put({ margineMinimoPercento: 25, validitaGiorni: 60, motiviPerdita: [] })).status).toBe(400);
      expect((await put({ margineMinimoPercento: 20, validitaGiorni: 90, motiviPerdita: ['Prezzo', 'Altro'] })).status).toBe(200);
      expect((await api().put('/api/parametri/offerte').set('Cookie', cookie.paola).send({ valore: {} })).status).toBe(403);
    });

    it('l\'amministratore assegna il ruolo commerciale; i permessi della sezione arrivano al frontend', async () => {
      const r = await api().put(`/api/utenti/${utente.cora.toHexString()}`).set('Cookie', cookie.adele).send({ ruoli: ['risorsa', 'commerciale'] });
      expect(r.status).toBe(200);
      expect(r.body.ruoli).toEqual(['risorsa', 'commerciale']);
      expect((await api().put(`/api/utenti/${utente.cora.toHexString()}`).set('Cookie', cookie.adele).send({ ruoli: ['venditore'] })).status).toBe(400);
      await accedi('cora');
      const permessi = async (chi: string) => {
        const p = (await come(chi, '/api/auth/me')).body.permessi as Record<string, boolean>;
        return ['vedereOfferte', 'creareOfferte', 'vedereListino', 'gestireListino'].filter((k) => p[k]);
      };
      expect(await permessi('cora')).toEqual(['vedereOfferte', 'creareOfferte', 'vedereListino']);
      expect(await permessi('paola')).toEqual(['vedereOfferte', 'creareOfferte', 'vedereListino']);
      expect(await permessi('sara')).toEqual(['vedereOfferte', 'creareOfferte', 'vedereListino', 'gestireListino']);
      expect(await permessi('tito')).toEqual(['vedereOfferte']);
      expect(await permessi('carlo')).toEqual(['vedereOfferte', 'vedereListino', 'gestireListino']);
      expect(await permessi('adele')).toEqual([]);
    });
  });
  describe('F1 — listino di vendita', () => {
    const ruolo: Record<string, mongoose.Types.ObjectId> = {};
    const cliente: Record<string, mongoose.Types.ObjectId> = {};
    const invia = (chi: string, metodo: 'post' | 'put' | 'delete', url: string, corpo?: unknown) =>
      api()[metodo](url).set('Cookie', cookie[chi]).send(corpo as object);

    beforeAll(async () => {
      for (const [k, codice, descrizione] of [['svil', 'SVIL-SR', 'Sviluppatore senior'], ['pm', 'PM', 'Project manager'], ['tester', 'TEST', 'Tester']]) {
        ruolo[k] = (await db.collection('ruoli').insertOne({ codice, descrizione, attivo: true })).insertedId;
      }
      for (const [k, codice] of [['acme', 'ACME'], ['beta', 'BETA']]) {
        cliente[k] = (await db.collection('clienti').insertOne({ codice, ragioneSociale: `${codice} S.p.A.`, attivo: true })).insertedId;
      }
      const ordinaria = await db.collection('tipologie_costo').findOne({ codice: 'ORDINARIA' });
      const straord = await db.collection('tipologie_costo').findOne({ codice: 'STRAORDINARIA' });
      await db.collection('tariffe_standard').insertMany([
        { ruoloId: ruolo.svil, tipologiaId: ordinaria!._id, validoDal: new Date('2026-01-01'), validoAl: null, centesimiOra: 3500 },
        { ruoloId: ruolo.pm, tipologiaId: straord!._id, validoDal: new Date('2026-01-01'), validoAl: null, centesimiOra: 6000 },
      ]);
    });

    it('PMSenior e controller gestiscono il listino; commerciali e PM lo leggono; gli altri no', async () => {
      const voce = { ruoloId: ruolo.svil.toHexString(), clienteId: null, validoDal: '2026-01-01', validoAl: '2026-12-31', centesimiGiorno: 45000 };
      expect((await invia('cora', 'post', '/api/offerte/listino', voce)).status).toBe(403);
      expect((await invia('paola', 'post', '/api/offerte/listino', voce)).status).toBe(403);
      const r = await invia('sara', 'post', '/api/offerte/listino', voce);
      expect(r.status).toBe(201);
      expect(r.body).toMatchObject({ clienteId: null, centesimiGiorno: 45000 });
      expect((await invia('carlo', 'post', '/api/offerte/listino', { ...voce, ruoloId: ruolo.pm.toHexString(), validoAl: null, centesimiGiorno: 60000 })).status).toBe(201);
      for (const chi of ['cora', 'paola', 'sara', 'carlo']) expect((await come(chi, '/api/offerte/listino')).body).toHaveLength(2);
      expect((await come('tito', '/api/offerte/listino')).status).toBe(403);
      expect((await come('adele', '/api/offerte/listino')).status).toBe(403);
    });

    it('controlla dati e sovrapposizioni per ruolo e cliente; ruolo e cliente non cambiano', async () => {
      const base = { ruoloId: ruolo.svil.toHexString(), clienteId: null, validoDal: '2026-06-01', validoAl: null, centesimiGiorno: 47000 };
      const conflitto = await invia('sara', 'post', '/api/offerte/listino', base);
      expect(conflitto.status).toBe(409);
      expect(conflitto.body.message).toMatch(/sovrapposto.*listino standard/);
      expect((await invia('sara', 'post', '/api/offerte/listino', { ...base, validoDal: '2027-01-01' })).status).toBe(201);
      const acme = await invia('sara', 'post', '/api/offerte/listino', { ...base, clienteId: cliente.acme.toHexString(), validoAl: '2026-12-31', centesimiGiorno: 42000 });
      expect(acme.status).toBe(201);
      expect((await invia('sara', 'post', '/api/offerte/listino', { ...base, clienteId: cliente.acme.toHexString(), validoDal: '2026-12-01' })).status).toBe(409);
      expect((await invia('sara', 'post', '/api/offerte/listino', { ...base, validoDal: '2028-01-01', validoAl: '2027-12-31' })).status).toBe(400);
      expect((await invia('sara', 'post', '/api/offerte/listino', { ...base, validoDal: '2028-01-01', centesimiGiorno: 12.5 })).status).toBe(400);
      expect((await invia('sara', 'post', '/api/offerte/listino', { ...base, validoDal: '2028-01-01', clienteId: new mongoose.Types.ObjectId().toHexString() })).status).toBe(400);
      expect((await invia('sara', 'post', '/api/offerte/listino', { ...base, validoDal: '2028-01-01', ruoloId: new mongoose.Types.ObjectId().toHexString() })).status).toBe(400);
      const id = acme.body._id as string;
      expect((await invia('sara', 'put', `/api/offerte/listino/${id}`, { clienteId: cliente.beta.toHexString() })).status).toBe(409);
      expect((await invia('paola', 'put', `/api/offerte/listino/${id}`, { centesimiGiorno: 1 })).status).toBe(403);
      const m = await invia('carlo', 'put', `/api/offerte/listino/${id}`, { centesimiGiorno: 43000, clienteId: cliente.acme.toHexString() });
      expect(m.status).toBe(200);
      expect(m.body.centesimiGiorno).toBe(43000);
      expect((await come('paola', `/api/offerte/listino?cliente=${cliente.acme.toHexString()}`)).body).toHaveLength(1);
      expect((await come('paola', '/api/offerte/listino?cliente=standard')).body).toHaveLength(3);
      expect((await come('paola', `/api/offerte/listino?ruolo=${ruolo.svil.toHexString()}`)).body).toHaveLength(3);
      const storico = await db.collection('audit_log').find({ collezione: 'listino_vendita', documentoId: id }).toArray();
      expect(storico.map((v) => v.operazione as string).sort((a, b) => a.localeCompare(b))).toEqual(['creazione', 'modifica']);
      expect(storico.find((v) => v.operazione === 'modifica')).toMatchObject({ prima: { centesimiGiorno: 42000 }, dopo: { centesimiGiorno: 43000 } });
    });

    it('tariffe applicabili alla data: cliente, poi standard; costo giornaliero a chi legge il listino', async () => {
      const url = (c: string, d: string) => `/api/offerte/listino/applicabili?cliente=${c}&data=${d}`;
      const r = await come('sara', url(cliente.acme.toHexString(), '2026-07-15'));
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ data: '2026-07-15', clienteId: cliente.acme.toHexString(), oreGiorno: 8, senzaVendita: 1, senzaCosto: 2 });
      const per = (b: { ruoli: { ruoloCodice: string }[] }, c: string) => b.ruoli.find((x) => x.ruoloCodice === c) as Record<string, unknown>;
      expect(per(r.body, 'SVIL-SR')).toMatchObject({ vendita: { fonte: 'cliente', centesimiGiorno: 43000 }, costoPresente: true, costoCentesimiGiorno: 28000, costoValidoDal: '2026-01-01', costoValidoAl: null });
      expect(per(r.body, 'PM')).toMatchObject({ vendita: { fonte: 'standard', centesimiGiorno: 60000 }, costoPresente: false, costoCentesimiGiorno: null, costoValidoDal: null });
      expect(per(r.body, 'TEST')).toMatchObject({ vendita: { fonte: null, centesimiGiorno: null }, costoPresente: false });
      const beta = await come('cora', url(cliente.beta.toHexString(), '2027-02-01'));
      expect(per(beta.body, 'SVIL-SR')).toMatchObject({ vendita: { fonte: 'standard', centesimiGiorno: 47000 }, costoPresente: true, costoCentesimiGiorno: 28000 });
      expect(per((await come('paola', url(cliente.acme.toHexString(), '2026-07-15'))).body, 'SVIL-SR')).toMatchObject({ costoCentesimiGiorno: 28000 });
      expect((await come('paola', url('standard', '2026-07-15'))).body.clienteId).toBeNull();
      expect((await come('paola', url(new mongoose.Types.ObjectId().toHexString(), '2026-07-15'))).status).toBe(404);
      expect((await come('tito', url('standard', '2026-07-15'))).status).toBe(403);
    });

    it('cancella una voce con traccia nello storico', async () => {
      const voci = (await come('sara', `/api/offerte/listino?ruolo=${ruolo.pm.toHexString()}`)).body as { _id: string }[];
      expect((await invia('paola', 'delete', `/api/offerte/listino/${voci[0]._id}`)).status).toBe(403);
      expect((await invia('sara', 'delete', `/api/offerte/listino/${voci[0]._id}`)).status).toBe(204);
      expect((await invia('sara', 'delete', `/api/offerte/listino/${voci[0]._id}`)).status).toBe(404);
      expect(await db.collection('audit_log').countDocuments({ collezione: 'listino_vendita', operazione: 'cancellazione' })).toBe(1);
      const storico = await come('sara', '/api/consuntivazione/storico?collezione=listino_vendita');
      expect(storico.status).toBe(200);
      const documenti = (storico.body.voci ?? storico.body) as { documento: string; operazione: string }[];
      expect(documenti.find((v) => v.operazione === 'cancellazione')?.documento).toBe('PM · standard · dal 01/01/2026');
      expect(documenti.map((v) => v.documento)).toContain('SVIL-SR · ACME · dal 01/06/2026');
    });
  });
  describe('F2 — offerta e stima', () => {
    const ruolo: Record<string, string> = {};
    let cliente: string;
    const anno = new Date().getUTCFullYear();
    const invia = (chi: string, metodo: 'post' | 'put', url: string, corpo?: unknown) => api()[metodo](url).set('Cookie', cookie[chi]).send(corpo as object);
    // Tariffe inventate dell'esempio dell'analisi: costo €/h e vendita €/gg.
    const ESEMPIO: [string, string, number, number][] = [
      ['pm', 'P-PM', 4500, 60000],
      ['analista', 'P-AN', 3800, 50000],
      ['senior', 'P-SS', 3500, 48000],
      ['junior', 'P-SJ', 2500, 35000],
      ['tester', 'P-TE', 2800, 38000],
    ];
    const portale = () => [
      { nome: 'Analisi', voci: [{ ruoloId: ruolo.pm, giorni: 2 }, { ruoloId: ruolo.analista, giorni: 10 }] },
      { nome: 'Sviluppo', voci: [{ ruoloId: ruolo.senior, giorni: 20 }, { ruoloId: ruolo.junior, giorni: 30 }] },
      { nome: 'Collaudo', voci: [{ ruoloId: ruolo.tester, giorni: 8 }] },
    ];
    let offerta: { _id: string; numero: string; versione: number };

    beforeAll(async () => {
      cliente = (await db.collection('clienti').insertOne({ codice: 'PORT', ragioneSociale: 'Portale S.r.l.', attivo: true })).insertedId.toHexString();
      const ordinaria = await db.collection('tipologie_costo').findOne({ codice: 'ORDINARIA' });
      for (const [k, codice, costo, vendita] of ESEMPIO) {
        const id = (await db.collection('ruoli').insertOne({ codice, descrizione: codice, attivo: true })).insertedId;
        ruolo[k] = id.toHexString();
        await db.collection('tariffe_standard').insertOne({ ruoloId: id, tipologiaId: ordinaria!._id, validoDal: new Date('2020-01-01'), validoAl: null, centesimiOra: costo });
        await db.collection('listino_vendita').insertOne({ ruoloId: id, clienteId: null, validoDal: new Date('2020-01-01'), validoAl: null, centesimiGiorno: vendita });
      }
    });

    it('commerciali, PM e PMSenior creano offerte con numero progressivo; gli altri no', async () => {
      const base = { clienteId: cliente, titolo: 'Portale ordini', tipo: 'corpo' };
      expect((await invia('tito', 'post', '/api/offerte', base)).status).toBe(403);
      expect((await invia('carlo', 'post', '/api/offerte', base)).status).toBe(403);
      expect((await invia('cora', 'post', '/api/offerte', { ...base, clienteId: new mongoose.Types.ObjectId().toHexString() })).status).toBe(400);
      expect((await invia('cora', 'post', '/api/offerte', { ...base, tipo: 'altro' })).status).toBe(400);
      expect((await invia('cora', 'post', '/api/offerte', { ...base, responsabileId: utente.paola.toHexString() })).status).toBe(403);
      const r = await invia('cora', 'post', '/api/offerte', { ...base, stimatori: [utente.tito.toHexString()], scadenzaRisposta: '2026-12-15' });
      expect(r.status).toBe(201);
      const validita = ((await db.collection('parametri').findOne({ chiave: 'offerte' }))!.valore as { validitaGiorni: number }).validitaGiorni;
      expect(r.body).toMatchObject({ numero: `OFF-${anno}-0001`, stato: 'bozza', revisioneCorrente: 1, validitaGiorni: validita, responsabile: { utenteId: utente.cora.toHexString() }, stimatori: [utente.tito.toHexString()] });
      offerta = r.body;
      const rev = await db.collection('offerte_revisioni').findOne({ offertaId: new mongoose.Types.ObjectId(offerta._id) });
      expect(rev).toMatchObject({ numero: 1, stato: 'bozza', gruppi: [] });
    });

    it('nessun numero doppio con creazioni contemporanee', async () => {
      const risposte = await Promise.all(
        ['cora', 'paola', 'sara', 'cora', 'paola', 'sara'].map((chi, i) => invia(chi, 'post', '/api/offerte', { clienteId: cliente, titolo: `Parallela ${i}`, tipo: 'consuntivo' })),
      );
      expect(risposte.map((r) => r.status)).toEqual(Array(6).fill(201));
      const numeri = risposte.map((r) => r.body.numero as string);
      expect(new Set(numeri).size).toBe(6);
      expect(numeri.sort()).toEqual([2, 3, 4, 5, 6, 7].map((n) => `OFF-${anno}-000${n}`));
      expect((await db.collection('contatori').findOne({ _id: `offerte-${anno}` as never }))?.valore).toBe(7);
    });

    it('la stima "Portale ordini" dà i numeri dell\'analisi al centesimo', async () => {
      const url = `/api/offerte/${offerta._id}/revisioni/1`;
      let r = await invia('cora', 'put', url, { versione: 1, gruppi: portale(), contingenzaPercento: 10, scontoPercento: 5 });
      expect(r.status).toBe(200);
      expect(r.body.totali).toMatchObject({
        giorni: 70,
        giorniConContingenza: 77,
        costoCentesimi: 1886720,
        prezzoListinoCentesimi: 3227400,
        prezzoCalcolatoCentesimi: 3066030,
        prezzoCentesimi: 3066030,
        margineCentesimi: 1179310,
        marginePercento: 38.5,
        ruoliSenzaCosto: [],
        ruoliSenzaVendita: [],
      });
      expect(r.body.totali.perGruppo.map((g: { giorniConContingenza: number }) => g.giorniConContingenza)).toEqual([13.2, 55, 8.8]);
      const minimo = ((await db.collection('parametri').findOne({ chiave: 'offerte' }))!.valore as { margineMinimoPercento: number }).margineMinimoPercento;
      expect(r.body).toMatchObject({ versione: 2, sottoMargineMinimo: false, margineMinimoPercento: minimo });
      // Prezzo a corpo deciso dal responsabile.
      r = await invia('cora', 'put', url, { versione: 2, prezzoACorpoCentesimi: 3000000 });
      expect(r.body.totali).toMatchObject({ prezzoCentesimi: 3000000, margineCentesimi: 1113280, marginePercento: 37.1 });
      // Versione superata: 409, nulla cambia.
      expect((await invia('cora', 'put', url, { versione: 2, contingenzaPercento: 20 })).status).toBe(409);
      // Sotto il margine minimo l'avviso si accende.
      r = await invia('cora', 'put', url, { versione: 3, prezzoACorpoCentesimi: 2000000 });
      expect(r.body).toMatchObject({ sottoMargineMinimo: true });
      r = await invia('cora', 'put', url, { versione: 4, prezzoACorpoCentesimi: 3000000 });
      expect(r.body.versione).toBe(5);
      // Il dettaglio ricalcola con le tariffe di oggi e dà gli stessi numeri.
      const d = await come('cora', `/api/offerte/${offerta._id}`);
      expect(d.body.revisione.totali.costoCentesimi).toBe(1886720);
      expect(d.body.permessi).toEqual({ modifica: true, stima: true, vedeEuro: true, cambiaResponsabile: false, pmProgetto: false });
    });

    it('controlla i dati della stima', async () => {
      const url = `/api/offerte/${offerta._id}/revisioni/1`;
      expect((await invia('cora', 'put', url, { versione: 5, gruppi: [{ nome: 'X', voci: [{ ruoloId: ruolo.pm, giorni: 1.25 }] }] })).status).toBe(400);
      expect((await invia('cora', 'put', url, { versione: 5, gruppi: [{ nome: 'X', voci: [{ ruoloId: new mongoose.Types.ObjectId().toHexString(), giorni: 1 }] }] })).status).toBe(400);
      expect((await invia('cora', 'put', url, { versione: 5, scontoPercento: 120 })).status).toBe(400);
      expect((await invia('cora', 'put', `/api/offerte/${offerta._id}/revisioni/2`, { versione: 1 })).status).toBe(404);
      const consuntivo = (await come('cora', '/api/offerte?testo=Parallela 0')).body[0];
      expect((await invia('cora', 'put', `/api/offerte/${consuntivo._id}/revisioni/1`, { versione: 1, prezzoACorpoCentesimi: 100 })).status).toBe(400);
    });

    it('il TL stimatore cambia solo gruppi e voci e non vede euro in nessuna risposta', async () => {
      const url = `/api/offerte/${offerta._id}/revisioni/1`;
      // Nessun campo in euro, a qualunque profondità (centroCostoId è un id, non un importo).
      const VIETATI = /centesimi|sconto|margine|prezzo|^costo|vendita|ruoliSenza/i;
      const chiavi = (v: unknown): string[] =>
        Array.isArray(v) ? v.flatMap(chiavi) : v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => [k, ...chiavi(x)]) : [];
      const senzaEuro = (corpo: unknown) => expect(chiavi(corpo).filter((k) => VIETATI.test(k))).toEqual([]);
      const d = await come('tito', `/api/offerte/${offerta._id}`);
      expect(d.status).toBe(200);
      expect(d.body.permessi).toEqual({ modifica: false, stima: true, vedeEuro: false, cambiaResponsabile: false, pmProgetto: false });
      senzaEuro(d.body);
      expect(d.body.revisione.totali.giorniConContingenza).toBe(77);
      expect((await invia('tito', 'put', url, { versione: 5, scontoPercento: 0 })).status).toBe(403);
      expect((await invia('tito', 'put', `/api/offerte/${offerta._id}`, { versione: 1, titolo: 'X' })).status).toBe(403);
      const gruppi = portale();
      gruppi[2].voci[0].giorni = 10;
      const r = await invia('tito', 'put', url, { versione: 5, gruppi });
      expect(r.status).toBe(200);
      senzaEuro(r.body);
      expect(r.body.totali.giorni).toBe(72);
      const elenco = await come('tito', '/api/offerte');
      expect(elenco.body.map((o: { numero: string }) => o.numero)).toEqual([offerta.numero]);
      senzaEuro(elenco.body);
      expect((await come('tito', `/api/offerte/${offerta._id}/revisioni/1`)).body).not.toHaveProperty('scontoPercento');
    });

    it('visibilità: chi non è coinvolto non la trova; commerciali, PMSenior e controller sì', async () => {
      expect((await come('paola', `/api/offerte/${offerta._id}`)).status).toBe(404);
      expect((await come('adele', '/api/offerte')).status).toBe(403);
      for (const chi of ['sara', 'carlo']) {
        const d = await come(chi, `/api/offerte/${offerta._id}`);
        expect(d.status).toBe(200);
        expect(d.body.permessi.vedeEuro).toBe(true);
        expect(d.body.revisione.totali.costoCentesimi).toBeGreaterThan(0);
      }
      expect((await come('carlo', `/api/offerte/${offerta._id}`)).body.permessi.modifica).toBe(false);
      const tutte = await come('sara', '/api/offerte');
      expect(tutte.body).toHaveLength(7);
      expect(tutte.body.find((o: { numero: string }) => o.numero === offerta.numero)).toMatchObject({ giorniConContingenza: 79.2, prezzoCentesimi: 3000000 });
      // Paola vede solo le offerte di cui è responsabile.
      expect((await come('paola', '/api/offerte')).body).toHaveLength(2);
    });

    it('testata: modifica con versione, responsabile cambiato solo da un PMSenior', async () => {
      const url = `/api/offerte/${offerta._id}`;
      expect((await invia('cora', 'put', url, { versione: 1, responsabileId: utente.paola.toHexString() })).status).toBe(403);
      let r = await invia('cora', 'put', url, { versione: 1, titolo: 'Portale ordini B2B', scadenzaRisposta: '2026-12-20' });
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ titolo: 'Portale ordini B2B', versione: 2 });
      expect((await invia('cora', 'put', url, { versione: 1, titolo: 'Vecchia' })).status).toBe(409);
      expect((await invia('sara', 'put', url, { versione: 2, responsabileId: utente.tito.toHexString() })).status).toBe(400);
      r = await invia('sara', 'put', url, { versione: 2, responsabileId: utente.paola.toHexString() });
      expect(r.body).toMatchObject({ responsabile: { utenteId: utente.paola.toHexString() }, versione: 3 });
      const p = await come('paola', url);
      expect(p.body.permessi).toMatchObject({ modifica: true, vedeEuro: true });
      expect((await come('cora', url)).body.permessi).toMatchObject({ modifica: false, vedeEuro: false });
    });

    it('lo storico registra creazione, testata e modifiche della stima', async () => {
      const voci = await db.collection('audit_log').find({ collezione: { $in: ['offerte', 'offerte_revisioni'] } }).toArray();
      expect(voci.filter((v) => v.collezione === 'offerte' && v.operazione === 'creazione')).toHaveLength(7);
      const stima = voci.filter((v) => v.collezione === 'offerte_revisioni');
      expect(stima.some((v) => v.dopo?.contingenzaPercento === 10 && v.dopo?.scontoPercento === 5)).toBe(true);
      expect(stima.some((v) => v.dopo?.prezzoACorpoCentesimi === 3000000)).toBe(true);
      expect(voci.some((v) => v.collezione === 'offerte' && v.dopo?.titolo === 'Portale ordini B2B')).toBe(true);
      const persone = await come('cora', '/api/offerte/persone');
      expect(persone.body.find((p: { email: string }) => p.email === 'tito@prova.it')).toMatchObject({ puoEssereResponsabile: false });
      expect(persone.body.find((p: { email: string }) => p.email === 'cora@prova.it')).toMatchObject({ puoEssereResponsabile: true });
    });

    describe('F3 — ciclo di vita', () => {
      const url = () => `/api/offerte/${offerta._id}`;
      const dettaglio = async (chi = 'paola') => (await come(chi, url())).body;
      const versioneRev = async () => (await dettaglio()).revisione.versione as number;

      it('invio in approvazione: lo stimatore no; versione superata 409; stima vuota o senza tariffe 400 con i problemi', async () => {
        expect((await dettaglio()).azioni).toEqual(['inviaInApprovazione', 'ritira']);
        expect((await dettaglio('tito')).azioni).toEqual([]);
        expect((await invia('tito', 'post', `${url()}/revisioni/1/approvazione`, { versione: await versioneRev() })).status).toBe(403);
        expect((await invia('paola', 'post', `${url()}/revisioni/1/approvazione`, { versione: 1 })).status).toBe(409);
        // Un'offerta a consuntivo con un ruolo senza tariffe, poi una vuota.
        const altra = (await invia('paola', 'post', '/api/offerte', { clienteId: cliente, titolo: 'Senza tariffe', tipo: 'consuntivo' })).body;
        const tester = (await db.collection('ruoli').findOne({ codice: 'TEST' }))!._id.toHexString();
        const salvata = await invia('paola', 'put', `/api/offerte/${altra._id}/revisioni/1`, { versione: 1, gruppi: [{ nome: 'Test', voci: [{ ruoloId: tester, giorni: 3 }] }] });
        const r = await invia('paola', 'post', `/api/offerte/${altra._id}/revisioni/1/approvazione`, { versione: salvata.body.versione });
        expect(r.status).toBe(400);
        expect(r.body.problemi).toEqual(['Manca la tariffa di costo per: TEST.', 'Manca la tariffa di vendita per: TEST.']);
        const vuota = (await invia('paola', 'post', '/api/offerte', { clienteId: cliente, titolo: 'Vuota', tipo: 'corpo' })).body;
        const v = await invia('paola', 'post', `/api/offerte/${vuota._id}/revisioni/1/approvazione`, { versione: 1 });
        expect(v.body.problemi).toEqual(['La stima è vuota: servono giorni su almeno una voce.', 'Manca il prezzo a corpo.']);
        // Ritiro da bozza.
        const ritirata = await invia('paola', 'post', `/api/offerte/${vuota._id}/esito`, { stato: 'ritirata', nota: 'Cliente non più interessato' });
        expect(ritirata.body.offerta).toMatchObject({ stato: 'ritirata', esito: { stato: 'ritirata', nota: 'Cliente non più interessato' } });
        expect(ritirata.body.azioni).toEqual([]);
        expect((await invia('paola', 'put', `/api/offerte/${vuota._id}`, { versione: ritirata.body.offerta.versione, titolo: 'X' })).status).toBe(409);
      });

      it('sotto il margine minimo: invio, l\'autore non approva, nota obbligatoria, rifiuto con motivo torna in bozza', async () => {
        let v = await versioneRev();
        v = (await invia('paola', 'put', `${url()}/revisioni/1`, { versione: v, prezzoACorpoCentesimi: 2000000 })).body.versione;
        const r = await invia('paola', 'post', `${url()}/revisioni/1/approvazione`, { versione: v });
        expect(r.status).toBe(200);
        expect(r.body.offerta.stato).toBe('inApprovazione');
        expect(r.body.revisione).toMatchObject({ stato: 'inApprovazione', preparataDa: utente.paola.toHexString(), sottoMargineMinimo: true });
        expect(r.body.notaAzioni).toMatch(/PMSenior/);
        const rev = await db.collection('offerte_revisioni').findOne({ offertaId: new mongoose.Types.ObjectId(offerta._id), numero: 1 });
        expect(rev!.tariffe).toHaveLength(5);
        expect(rev!.dataRiferimento).toBeInstanceOf(Date);
        // Congelata: la stima non si modifica più, nemmeno dal responsabile.
        expect((await invia('paola', 'put', `${url()}/revisioni/1`, { versione: r.body.revisione.versione, contingenzaPercento: 0 })).status).toBe(409);
        // Paola (PM) non approva; sara sì, ma senza nota sotto il minimo è rifiutata.
        const vr = r.body.revisione.versione;
        expect((await invia('paola', 'post', `${url()}/revisioni/1/esito-approvazione`, { decisione: 'approva', versione: vr })).status).toBe(403);
        expect((await dettaglio('sara')).azioni).toEqual(['approva', 'respingi', 'ritira']);
        const senzaNota = await invia('sara', 'post', `${url()}/revisioni/1/esito-approvazione`, { decisione: 'approva', versione: vr });
        expect(senzaNota.status).toBe(400);
        expect(senzaNota.body.message).toMatch(/nota: obbligatoria/);
        expect((await invia('sara', 'post', `${url()}/revisioni/1/esito-approvazione`, { decisione: 'respingi', versione: vr })).status).toBe(400);
        const respinta = await invia('sara', 'post', `${url()}/revisioni/1/esito-approvazione`, { decisione: 'respingi', versione: vr, motivo: 'Prezzo troppo basso' });
        expect(respinta.status).toBe(200);
        expect(respinta.body.offerta.stato).toBe('bozza');
        expect(respinta.body.revisione).toMatchObject({ stato: 'bozza', preparataDa: null, rifiuto: { da: utente.sara.toHexString(), motivo: 'Prezzo troppo basso' } });
        expect((await db.collection('offerte_revisioni').findOne({ offertaId: new mongoose.Types.ObjectId(offerta._id), numero: 1 }))!.tariffe).toBeNull();
      });

      it('il PMSenior approva anche la revisione preparata da lui (decisione cambiata il 30/11/2026)', async () => {
        const sua = (await invia('sara', 'post', '/api/offerte', { clienteId: cliente, titolo: 'Di sara', tipo: 'corpo' })).body;
        const s1 = await invia('sara', 'put', `/api/offerte/${sua._id}/revisioni/1`, { versione: 1, gruppi: [{ nome: 'A', voci: [{ ruoloId: ruolo.pm, giorni: 5 }] }], prezzoACorpoCentesimi: 400000 });
        const inviata = await invia('sara', 'post', `/api/offerte/${sua._id}/revisioni/1/approvazione`, { versione: s1.body.versione });
        expect(inviata.body.azioni).toEqual(['approva', 'respingi', 'ritira']);
        expect(inviata.body.notaAzioni).toBeNull();
        const r = await invia('sara', 'post', `/api/offerte/${sua._id}/revisioni/1/esito-approvazione`, { decisione: 'approva', versione: inviata.body.revisione.versione });
        expect(r.status).toBe(200);
        expect(r.body.revisione).toMatchObject({ stato: 'approvata', preparataDa: utente.sara.toHexString(), approvazione: { da: utente.sara.toHexString() } });
        // Un PM resta senza approvazione, anche sulla sua.
        const dipaola = (await invia('paola', 'post', '/api/offerte', { clienteId: cliente, titolo: 'Di paola', tipo: 'corpo' })).body;
        const p1 = await invia('paola', 'put', `/api/offerte/${dipaola._id}/revisioni/1`, { versione: 1, gruppi: [{ nome: 'A', voci: [{ ruoloId: ruolo.pm, giorni: 5 }] }], prezzoACorpoCentesimi: 400000 });
        const pi = await invia('paola', 'post', `/api/offerte/${dipaola._id}/revisioni/1/approvazione`, { versione: p1.body.versione });
        expect((await invia('paola', 'post', `/api/offerte/${dipaola._id}/revisioni/1/esito-approvazione`, { decisione: 'approva', versione: pi.body.revisione.versione })).status).toBe(403);
      });

      it('approvata con le tariffe fotografate: un cambio di tariffe non la tocca; poi inviata e congelata', async () => {
        let v = await versioneRev();
        v = (await invia('paola', 'put', `${url()}/revisioni/1`, { versione: v, prezzoACorpoCentesimi: 3000000 })).body.versione;
        const inv = await invia('paola', 'post', `${url()}/revisioni/1/approvazione`, { versione: v });
        const costo = inv.body.revisione.totali.costoCentesimi as number;
        const ok = await invia('sara', 'post', `${url()}/revisioni/1/esito-approvazione`, { decisione: 'approva', versione: inv.body.revisione.versione });
        expect(ok.status).toBe(200);
        expect(ok.body.offerta.stato).toBe('approvata');
        expect(ok.body.revisione.approvazione).toMatchObject({ da: utente.sara.toHexString(), nota: null });
        expect(ok.body.azioni).toEqual(['segnaInviata', 'ritira']);
        expect((await dettaglio()).azioni).toEqual(['segnaInviata', 'ritira']);
        // Il costo del PM raddoppia: la revisione approvata resta com'era.
        await db.collection('tariffe_standard').updateOne({ ruoloId: new mongoose.Types.ObjectId(ruolo.pm) }, { $set: { centesimiOra: 9000 } });
        expect((await dettaglio()).revisione.totali.costoCentesimi).toBe(costo);
        await db.collection('tariffe_standard').updateOne({ ruoloId: new mongoose.Types.ObjectId(ruolo.pm) }, { $set: { centesimiOra: 4500 } });
        // Invio al cliente: non dal non responsabile, non nel futuro.
        expect((await invia('cora', 'post', `${url()}/invio`, {})).status).toBe(403);
        expect((await invia('paola', 'post', `${url()}/invio`, { data: '2999-01-01' })).status).toBe(400);
        const spedita = await invia('paola', 'post', `${url()}/invio`, { data: '2026-01-02' });
        expect(spedita.status).toBe(200);
        expect(spedita.body.offerta).toMatchObject({ stato: 'inviata', inviataIl: '2026-01-02T00:00:00.000Z', scaduta: true });
        expect(spedita.body.revisione).toMatchObject({ stato: 'inviata', inviataIl: '2026-01-02T00:00:00.000Z' });
        expect(spedita.body.azioni).toEqual(['nuovaRevisione', 'vinta', 'persa', 'ritira']);
        expect((await come('sara', '/api/offerte')).body.find((o: { _id: string }) => o._id === offerta._id)).toMatchObject({ scaduta: true });
      });

      it('nuova revisione: copia con gli stessi id, la precedente superata e non più modificabile', async () => {
        const prima = (await dettaglio()).revisione;
        const r = await invia('paola', 'post', `${url()}/revisioni`);
        expect(r.status).toBe(200);
        expect(r.body.offerta).toMatchObject({ stato: 'bozza', revisioneCorrente: 2, inviataIl: null, scaduta: false });
        expect(r.body.revisione).toMatchObject({ numero: 2, stato: 'bozza', prezzoACorpoCentesimi: 3000000, approvazione: null, rifiuto: null });
        expect(r.body.revisione.gruppi.map((g: { _id: string }) => g._id)).toEqual(prima.gruppi.map((g: { _id: string }) => g._id));
        expect(r.body.revisioni.map((x: { numero: number; stato: string }) => `${x.numero}:${x.stato}`)).toEqual(['1:superata', '2:bozza']);
        expect(r.body.revisioni[0]).toMatchObject({ prezzoCentesimi: 3000000, inviataIl: '2026-01-02T00:00:00.000Z' });
        expect((await invia('paola', 'put', `${url()}/revisioni/1`, { versione: 99, contingenzaPercento: 0 })).status).toBe(409);
        expect((await invia('paola', 'post', `${url()}/revisioni`)).status).toBe(409);
        // La vecchia revisione si legge ancora, con i suoi numeri.
        expect((await come('paola', `${url()}/revisioni/1`)).body).toMatchObject({ stato: 'superata', prezzoACorpoCentesimi: 3000000 });
      });

      it('esito: vinta o persa solo dopo l\'invio, persa con un motivo dei parametri; poi nessuna azione', async () => {
        expect((await invia('paola', 'post', `${url()}/esito`, { stato: 'vinta' })).status).toBe(400);
        const v = await versioneRev();
        const inv = await invia('paola', 'post', `${url()}/revisioni/2/approvazione`, { versione: v });
        await invia('sara', 'post', `${url()}/revisioni/2/esito-approvazione`, { decisione: 'approva', versione: inv.body.revisione.versione });
        await invia('paola', 'post', `${url()}/invio`, {});
        expect((await invia('tito', 'post', `${url()}/esito`, { stato: 'persa', motivo: 'Prezzo' })).status).toBe(403);
        expect((await invia('paola', 'post', `${url()}/esito`, { stato: 'persa', motivo: 'Antipatia' })).status).toBe(400);
        const persa = await invia('paola', 'post', `${url()}/esito`, { stato: 'persa', motivo: 'Prezzo', nota: 'Concorrente più basso' });
        expect(persa.status).toBe(200);
        expect(persa.body.offerta).toMatchObject({ stato: 'persa', esito: { stato: 'persa', motivo: 'Prezzo', nota: 'Concorrente più basso', da: utente.paola.toHexString() } });
        expect(persa.body.azioni).toEqual([]);
        expect(persa.body.motiviPerdita).toContain('Prezzo');
        expect((await invia('paola', 'post', `${url()}/esito`, { stato: 'ritirata' })).status).toBe(400);
      });

      it('ogni passaggio di stato è nello storico', async () => {
        const voci = await db.collection('audit_log').find({ collezione: 'offerte', documentoId: offerta._id }).sort({ il: 1, _id: 1 }).toArray();
        const passaggi = voci.filter((v) => String(v.operazione).startsWith('stato: ')).map((v) => v.operazione);
        expect(passaggi).toEqual([
          'stato: inApprovazione',
          'stato: bozza',
          'stato: inApprovazione',
          'stato: approvata',
          'stato: inviata',
          'stato: bozza',
          'stato: inApprovazione',
          'stato: approvata',
          'stato: inviata',
          'stato: persa',
        ]);
        expect(voci.find((v) => v.operazione === 'stato: bozza')?.dopo).toMatchObject({ motivo: 'Prezzo troppo basso' });
      });

      it('la pagina Storico mostra offerte e stime col numero (controller e PMSenior)', async () => {
        const r = await come('carlo', `/api/consuntivazione/storico?documento=${offerta._id}`);
        expect(r.status).toBe(200);
        const voci = r.body.voci as { collezione: string; documento: string; operazione: string }[];
        expect(voci.length).toBeGreaterThan(10);
        expect(new Set(voci.map((v) => v.documento))).toEqual(new Set([offerta.numero]));
        const stime = (await come('sara', '/api/consuntivazione/storico?collezione=offerte_revisioni')).body.voci as { documento: string }[];
        expect(stime.some((v) => v.documento === `${offerta.numero} rev 1`)).toBe(true);
        expect((await come('tito', '/api/consuntivazione/storico?collezione=offerte')).status).toBe(403);
      });
    });

    describe('F5 — elenco, pipeline ed esportazioni', () => {
      const binario = (res: request.Response, fatto: (e: Error | null, b: Buffer) => void) => {
        const parti: Buffer[] = [];
        res.on('data', (c: Buffer) => parti.push(c));
        res.on('end', () => fatto(null, Buffer.concat(parti)));
      };
      const scarica = (chi: string, url: string) => api().get(url).set('Cookie', cookie[chi]).buffer(true).parse(binario);
      const fogli = async (b: Buffer) => {
        const libro = new ExcelJS.Workbook();
        await libro.xlsx.load(b as never);
        return libro;
      };
      const testoXlsx = async (b: Buffer) => {
        const zip = await JSZip.loadAsync(b);
        return (await Promise.all(Object.values(zip.files).map((f) => f.async('string')))).join(' ');
      };
      const VIETATI_EURO = /Costo|Vendita|Prezzo|Margine/;

      it('filtri dell\'elenco: stato multiplo o aperte, tipo, responsabile, testo, periodo', async () => {
        const tutte = (await come('sara', '/api/offerte')).body as { stato: string; tipo: string; responsabile: { utenteId: string }; titolo: string }[];
        const aperte = (await come('sara', '/api/offerte?stato=aperte')).body as { stato: string }[];
        expect(aperte.length).toBe(tutte.filter((o) => ['bozza', 'inApprovazione', 'approvata', 'inviata'].includes(o.stato)).length);
        const vp = (await come('sara', '/api/offerte?stato=vinta,persa')).body as { stato: string }[];
        expect(vp.length).toBe(tutte.filter((o) => ['vinta', 'persa'].includes(o.stato)).length);
        expect(vp.length).toBeGreaterThan(0);
        const cons = (await come('sara', '/api/offerte?tipo=consuntivo')).body as { tipo: string }[];
        expect(cons.length).toBeGreaterThan(0);
        expect(cons.every((o) => o.tipo === 'consuntivo')).toBe(true);
        const diSara = (await come('sara', `/api/offerte?responsabile=${utente.sara.toHexString()}`)).body as { responsabile: { utenteId: string } }[];
        expect(diSara.length).toBe(tutte.filter((o) => o.responsabile.utenteId === utente.sara.toHexString()).length);
        expect((await come('sara', '/api/offerte?testo=parallela')).body).toHaveLength(6);
        expect((await come('sara', '/api/offerte?da=2999-01-01')).body).toHaveLength(0);
        const oggi = new Date().toISOString().slice(0, 10);
        expect((await come('sara', `/api/offerte?da=${oggi}&a=${oggi}`)).body).toHaveLength(tutte.length);
        expect((await come('sara', '/api/offerte?stato=boh')).status).toBe(400);
        expect((await come('sara', '/api/offerte?tipo=gratis')).status).toBe(400);
      });

      it('pipeline: valore aperto per stato e tasso di successo; chi non vede gli euro ha solo i numeri', async () => {
        const tutte = (await come('sara', '/api/offerte')).body as { stato: string; prezzoCentesimi: number | null }[];
        const p = (await come('sara', '/api/offerte/pipeline')).body;
        const conta = (st: string) => tutte.filter((o) => o.stato === st);
        const somma = (st: string) => conta(st).reduce((t, o) => t + (o.prezzoCentesimi ?? 0), 0);
        expect(p.perStato.map((x: { stato: string }) => x.stato)).toEqual(['bozza', 'inApprovazione', 'approvata', 'inviata']);
        for (const x of p.perStato as { stato: string; numero: number; valoreCentesimi: number }[]) {
          expect(x.numero).toBe(conta(x.stato).length);
          expect(x.valoreCentesimi).toBe(somma(x.stato));
        }
        const v = conta('vinta').length;
        const pe = conta('persa').length;
        expect(p.successo).toMatchObject({ vinte: v, perse: pe, ritirate: conta('ritirata').length, valoreVinteCentesimi: somma('vinta'), valorePerseCentesimi: somma('persa') });
        expect(p.successo.tassoNumeroPercento).toBe(Math.round((v / (v + pe)) * 1000) / 10);
        expect(p.valoriCompleti).toBe(true);
        // Il TL vede solo l'offerta dove stima, senza euro.
        const t = (await come('tito', '/api/offerte/pipeline')).body;
        expect(t.successo).toEqual({ vinte: 0, perse: 1, ritirate: 0, tassoNumeroPercento: 0 });
        expect(t.valoriCompleti).toBe(false);
        expect(JSON.stringify(t)).not.toMatch(/valore[A-Z]|Centesimi|tassoValore/);
        // Filtri anche sulla pipeline.
        expect((await come('sara', '/api/offerte/pipeline?stato=vinta')).body.aperte.numero).toBe(0);
      });

      it('Excel e CSV dell\'elenco: prezzi a chi li vede, il TL solo giorni', async () => {
        const x = await scarica('sara', '/api/offerte?formato=xlsx&stato=chiuse');
        expect(x.status).toBe(200);
        expect(x.headers['content-type']).toContain('spreadsheetml');
        expect(x.headers['content-disposition']).toMatch(/toolpm-offerte-\d{4}-\d{2}-\d{2}\.xlsx/);
        const libro = await fogli(x.body as Buffer);
        const foglio = libro.getWorksheet('Offerte')!;
        const testa = foglio.getRow(5).values as string[];
        expect(testa).toEqual(expect.arrayContaining(['Numero', 'Cliente', 'Stato', 'Responsabile', 'Esito', 'Giorni', 'Prezzo', 'Margine %']));
        expect(foglio.getRow(2).getCell(1).text).toMatch(/stato: Vinta, Persa, Ritirata/);
        const c = await scarica('tito', '/api/offerte?formato=csv');
        expect(c.status).toBe(200);
        const csv = (c.body as Buffer).toString('utf8');
        expect(csv).toContain(offerta.numero);
        expect(csv).toContain('Persa');
        // Nessuna colonna di importi ("Prezzo" può comparire solo come motivo di perdita).
        const colonne = csv.split('\r\n').find((r) => r.startsWith('Numero;'))!;
        expect(colonne).not.toMatch(VIETATI_EURO);
        expect(colonne.split(';')).toHaveLength(12);
      });

      it('Excel della stima: costi e margine al responsabile e ai PMSenior, solo giorni al TL', async () => {
        const url = `/api/offerte/${offerta._id}/revisioni/2/esporta?formato=xlsx`;
        const s = await scarica('sara', url);
        expect(s.status).toBe(200);
        expect(s.headers['content-disposition']).toContain(`stima-${offerta.numero}-rev2`);
        const libro = await fogli(s.body as Buffer);
        expect(libro.worksheets.map((w) => w.name)).toEqual(['Stima', 'Per ruolo', 'Prezzo e margine']);
        const t = await scarica('tito', url);
        expect(t.status).toBe(200);
        const testo = await testoXlsx(t.body as Buffer);
        expect(testo).not.toMatch(VIETATI_EURO);
        expect(testo).toContain('Con contingenza');
        expect((await scarica('paola', `/api/offerte/${offerta._id}/revisioni/2/esporta?formato=pdf`)).status).toBe(400);
      });

      it('documento d\'offerta in Word: dalla revisione inviata, senza costi né margini; non al TL né da una bozza', async () => {
        const w = await scarica('paola', `/api/offerte/${offerta._id}/revisioni/2/esporta?formato=docx`);
        expect(w.status).toBe(200);
        expect(w.headers['content-type']).toContain('wordprocessingml');
        expect(w.headers['content-disposition']).toContain(`${offerta.numero}-rev2.docx`);
        const xml = await (await JSZip.loadAsync(w.body as Buffer)).file('word/document.xml')!.async('string');
        expect(xml).toContain(`Offerta ${offerta.numero}`);
        expect(xml).toContain('Portale S.r.l.');
        expect(xml).toContain('30.000,00 €');
        for (const v of ['osto', 'argine', '19.852,80', '19.360,00']) expect(xml).not.toContain(v);
        expect((await scarica('tito', `/api/offerte/${offerta._id}/revisioni/2/esporta?formato=docx`)).status).toBe(403);
        const bozza = ((await come('sara', '/api/offerte?stato=bozza')).body as { _id: string }[])[0];
        expect((await scarica('sara', `/api/offerte/${bozza._id}/revisioni/1/esporta?formato=docx`)).status).toBe(409);
      });
    });

    describe('F4 — dall\'offerta vinta al progetto', () => {
      let centro: string;
      const risorsa: Record<string, string> = {};

      /** Offerta "Portale ordini" a corpo di cora (commerciale, senza risorsa) portata fino a vinta. */
      const offertaVinta = async (titolo: string) => {
        const o = (await invia('cora', 'post', '/api/offerte', { clienteId: cliente, titolo, tipo: 'corpo', descrizione: 'Portale B2B per gli ordini' })).body;
        const base = `/api/offerte/${o._id}`;
        const st = await invia('cora', 'put', `${base}/revisioni/1`, { versione: 1, gruppi: portale(), contingenzaPercento: 10, scontoPercento: 5, prezzoACorpoCentesimi: 3000000 });
        const inv = await invia('cora', 'post', `${base}/revisioni/1/approvazione`, { versione: st.body.versione });
        await invia('sara', 'post', `${base}/revisioni/1/esito-approvazione`, { decisione: 'approva', versione: inv.body.revisione.versione });
        await invia('cora', 'post', `${base}/invio`, {});
        expect((await come('cora', `${base}/progetto`)).status).toBe(409);
        const vinta = await invia('cora', 'post', `${base}/esito`, { stato: 'vinta' });
        expect(vinta.body.azioni).toEqual(['creaProgetto']);
        return { o, base };
      };

      beforeAll(async () => {
        centro = (await db.collection('centri_costo').insertOne({ codice: 'CDC-OFF', descrizione: 'Progetti dalle offerte', attivo: true })).insertedId.toHexString();
        for (const chi of ['paola', 'sara']) {
          const id = (await db.collection('risorse').insertOne({ cognome: chi.toUpperCase(), nome: chi, email: `${chi}@prova.it` })).insertedId;
          risorsa[chi] = id.toHexString();
          await db.collection('utenti').updateOne({ _id: utente[chi] }, { $set: { risorsaId: id } });
        }
      });

      it('anteprima: codice proposto, stime manageriali dell\'esempio, PM da scegliere, nessuna attività', async () => {
        const { o, base } = await offertaVinta('Portale ordini F4');
        expect((await come('paola', `${base}/progetto`)).status).toBe(404);
        expect((await come('tito', `${base}/progetto`)).status).toBe(404);
        const a = await come('cora', `${base}/progetto`);
        expect(a.status).toBe(200);
        expect(a.body.offerta).toMatchObject({ numero: o.numero, revisione: 1 });
        expect(a.body.proposta).toMatchObject({
          codice: `PORT-${o.numero.slice(4)}`,
          titolo: 'Portale ordini F4',
          descrizione: 'Portale B2B per gli ordini',
          clienteId: cliente,
          cliente: 'Portale S.r.l.',
          centroCostoId: null,
          pmRisorsaId: null,
          stime: { managerialeGiorni: 77, managerialeCentesimi: 1886720 },
        });
        expect(a.body.proposta).not.toHaveProperty('attivita');
        expect(a.body.pmPossibili.map((p: { risorsaId: string }) => p.risorsaId).sort()).toEqual([risorsa.paola, risorsa.sara].sort());
      });

      it('creazione con le correzioni dell\'anteprima, senza attività, una volta sola; offerta e progetto collegati', async () => {
        const { o, base } = await offertaVinta('Portale ordini F4 bis');
        const codice = `PORT-F4-${o.numero.slice(-4)}`;
        expect((await invia('tito', 'post', `${base}/progetto`, { codice, centroCostoId: centro, pmRisorsaId: risorsa.paola })).status).toBe(404);
        expect((await invia('cora', 'post', `${base}/progetto`, { codice, centroCostoId: centro })).status).toBe(400);
        expect((await invia('cora', 'post', `${base}/progetto`, { codice, pmRisorsaId: risorsa.paola })).status).toBe(400);
        expect((await invia('cora', 'post', `${base}/progetto`, { codice, centroCostoId: centro, pmRisorsaId: utente.tito.toHexString() })).status).toBe(400);
        expect((await invia('cora', 'post', `${base}/progetto`, { codice, centroCostoId: centro, pmRisorsaId: risorsa.paola, attivita: [{ codice: 'AN', descrizione: 'Analisi' }] })).status).toBe(400);
        const r = await invia('cora', 'post', `${base}/progetto`, { codice, centroCostoId: centro, pmRisorsaId: risorsa.paola, titolo: 'Portale ordini F4 bis' });
        expect(r.status).toBe(201);
        expect(r.body.progetto).toMatchObject({ codice, titolo: 'Portale ordini F4 bis' });
        expect(r.body.dettaglio.progetto).toMatchObject({ codice });
        expect(r.body.dettaglio.azioni).toEqual([]);
        const pid = new mongoose.Types.ObjectId(r.body.progetto._id as string);
        const p = await db.collection('progetti').findOne({ _id: pid });
        expect(p).toMatchObject({
          stato: 'inValutazione',
          clienteId: new mongoose.Types.ObjectId(cliente),
          centroCostoId: new mongoose.Types.ObjectId(centro),
          approvatori: [{ risorsaId: new mongoose.Types.ObjectId(risorsa.paola), profilo: 'PM' }],
          stime: { managerialeGiorni: 77, managerialeCentesimi: 1886720 },
          offertaId: new mongoose.Types.ObjectId(o._id as string),
          descrizione: 'Portale B2B per gli ordini',
        });
        expect(p!.stime.definitivaGiorni).toBeUndefined();
        // Nessuna attività: le definisce il PM dopo l'analisi (deciso il 09/12/2026).
        expect(await db.collection('attivita').countDocuments({ progettoId: pid })).toBe(0);
        expect((await db.collection('offerte').findOne({ _id: new mongoose.Types.ObjectId(o._id as string) }))!.progettoId).toEqual(pid);
        // Un secondo tentativo, o l'anteprima, sono rifiutati.
        expect((await invia('cora', 'post', `${base}/progetto`, { codice: `${codice}-X`, centroCostoId: centro, pmRisorsaId: risorsa.paola })).status).toBe(409);
        expect((await come('cora', `${base}/progetto`)).status).toBe(409);
        expect(await db.collection('progetti').countDocuments({ offertaId: new mongoose.Types.ObjectId(o._id as string) })).toBe(1);
        // Storico: progetto e collegamento sull'offerta.
        expect(await db.collection('audit_log').countDocuments({ collezione: 'progetti', documentoId: String(pid), operazione: 'creazione' })).toBe(1);
        expect(await db.collection('audit_log').countDocuments({ collezione: 'offerte', documentoId: o._id, operazione: 'progetto' })).toBe(1);
        // Fase 6 (G2, RF-02): con il progetto nasce la bozza del piano di fatturazione: a corpo, rata unica a fine lavori.
        const piano = await db.collection('piani_fatturazione').findOne({ progettoId: pid });
        expect(piano).toMatchObject({ stato: 'bozza', offertaId: new mongoose.Types.ObjectId(o._id as string), versione: 1 });
        expect(piano!.accordi).toEqual([expect.objectContaining({ modalita: 'corpo', nome: `Offerta ${o.numero}`, valoreCentesimi: 3000000 })]);
        const rate = await db.collection('rate_fatturazione').find({ pianoId: piano!._id }).toArray();
        expect(rate).toEqual([expect.objectContaining({ numero: 1, descrizione: 'A fine lavori', percentuale: 100, importoCentesimi: 3000000, condizione: 'viaLibera', stato: 'prevista' })]);
        expect(await db.collection('audit_log').countDocuments({ collezione: 'piani_fatturazione', documentoId: String(piano!._id), operazione: 'creazione' })).toBe(1);

        // Scheda costi del progetto: offerta con ricavo e margine previsti al PM; il TL non è approvatore.
        const scheda = await come('paola', `/api/consuntivazione/report/progetti/${String(pid)}`);
        expect(scheda.status).toBe(200);
        expect(scheda.body.offerta).toEqual({
          _id: o._id,
          numero: o.numero,
          titolo: 'Portale ordini F4 bis',
          revisione: 1,
          visibile: true,
          ricavoPrevistoCentesimi: 3000000,
          costoStimatoCentesimi: 1886720,
          marginePrevistoCentesimi: 1113280,
          marginePrevistoPercento: 37.1,
        });
        expect((await come('carlo', `/api/consuntivazione/report/progetti/${String(pid)}`)).body.offerta).toMatchObject({ numero: o.numero, visibile: true });

        // Paola, PM del progetto ed estranea all'offerta, la legge per intero ma non la modifica (deciso il 09/12/2026).
        const letta = await come('paola', base);
        expect(letta.status).toBe(200);
        expect(letta.body.permessi).toEqual({ modifica: false, stima: false, vedeEuro: true, cambiaResponsabile: false, pmProgetto: true });
        expect(letta.body.azioni).toEqual([]);
        expect(letta.body.revisione.totali.costoCentesimi).toBe(1886720);
        expect((await come('paola', `${base}/revisioni/1`)).status).toBe(200);
        expect((await come('paola', '/api/offerte')).body.find((x: { _id: string }) => x._id === o._id)).toMatchObject({ prezzoCentesimi: 3000000 });
        expect((await invia('paola', 'put', base, { versione: letta.body.offerta.versione, titolo: 'X' })).status).toBe(403);
        expect((await invia('paola', 'put', `${base}/revisioni/1`, { versione: 1 })).status).toBe(403);
        // Il TL resta fuori; un PM di un altro progetto pure.
        expect((await come('tito', base)).status).toBe(404);
      });

      it('due creazioni contemporanee: un solo progetto, l\'altra riceve 409', async () => {
        const { o, base } = await offertaVinta('Portale ordini F4 parallela');
        const corpo = (c: string) => ({ codice: c, centroCostoId: centro, pmRisorsaId: risorsa.sara });
        const risposte = await Promise.all([invia('cora', 'post', `${base}/progetto`, corpo(`PAR-A-${o.numero.slice(-4)}`)), invia('sara', 'post', `${base}/progetto`, corpo(`PAR-B-${o.numero.slice(-4)}`))]);
        expect(risposte.map((r) => r.status).sort((x, y) => x - y)).toEqual([201, 409]);
        expect(await db.collection('progetti').countDocuments({ offertaId: new mongoose.Types.ObjectId(o._id as string) })).toBe(1);
        expect(await db.collection('piani_fatturazione').countDocuments({ offertaId: new mongoose.Types.ObjectId(o._id as string) })).toBe(1);
        expect(await db.collection('progetti').countDocuments({ codice: { $in: [`PAR-A-${o.numero.slice(-4)}`, `PAR-B-${o.numero.slice(-4)}`] } })).toBe(1);
      });

      it('codice già usato: 409 senza toccare l\'offerta', async () => {
        const { o, base } = await offertaVinta('Portale ordini F4 codice');
        const esistente = (await db.collection('progetti').findOne({}))!.codice as string;
        expect((await invia('cora', 'post', `${base}/progetto`, { codice: esistente, centroCostoId: centro, pmRisorsaId: risorsa.paola })).status).toBe(409);
        expect((await db.collection('offerte').findOne({ _id: new mongoose.Types.ObjectId(o._id as string) }))!.progettoId).toBeNull();
        expect((await come('cora', base)).body.azioni).toEqual(['creaProgetto']);
      });
    });
  });
});
