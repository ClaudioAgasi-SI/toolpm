/**
 * Test di integrazione della fase 7 (Richieste evolutive) contro un MongoDB vero (replica set).
 * H0: migrazione 013 (collection, validatori, indici, parametro "richieste"), parametro modificabile dal
 *     controller con i controlli, permesso delle sezioni in /api/auth/me.
 * H1: registrazione con numero per tipo, chi registra (anche le risorse del progetto), elenchi con visibilità,
 *     filtri e contatori, pagina, modifica con versione, storico.
 * H2: passaggi di stato per tipo e per profilo, presa in carico che crea l'attività del progetto, risorse e stima,
 *     chiusura e riapertura dell'attività, ore consuntivate, attività bloccata nelle Anagrafiche.
 * H3: stima della CR (giornate al TL, importi al PM), invio del preventivo con le tariffe fotografate, approvazione
 *     del PMSenior sotto il margine minimo, Word, esito del cliente, riapertura con la versione precedente.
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
    { nome: 'tito', abilitazione: 'TL', ruoli: ['risorsa'], risorsa: true },
    { nome: 'pino', abilitazione: 'PM', ruoli: ['risorsa'], risorsa: true },
    { nome: 'sara', abilitazione: 'PMSenior', ruoli: ['risorsa'], risorsa: true },
    { nome: 'carlo', abilitazione: null, ruoli: ['risorsa', 'controller'], risorsa: false },
    { nome: 'rita', abilitazione: null, ruoli: ['risorsa'], risorsa: true },
    { nome: 'ugo', abilitazione: null, ruoli: ['risorsa'], risorsa: true },
    { nome: 'ada', abilitazione: null, ruoli: ['admin'], risorsa: false },
  ];
  const risorsa: Record<string, mongoose.Types.ObjectId> = {};
  const utente: Record<string, mongoose.Types.ObjectId> = {};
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
      const risorsaId = p.risorsa
        ? (await db.collection('risorse').insertOne({ cognome: p.nome.toUpperCase(), nome: p.nome, email: `${p.nome}@prova.it` })).insertedId
        : undefined;
      if (risorsaId) risorsa[p.nome] = risorsaId;
      utente[p.nome] = (await db.collection('utenti').insertOne({
        email: `${p.nome}@prova.it`,
        passwordHash: hash,
        abilitazione: p.abilitazione,
        ruoli: p.ruoli,
        attivo: true,
        deveCambiarePassword: false,
        ...(risorsaId ? { risorsaId } : {}),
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

  describe('H1 — registrazione, elenchi e pagina', () => {
    let port: string;
    let altro: string;
    let chiuso: string;
    const post = (chi: string, body: object) => api().post('/api/richieste').set('Cookie', cookie[chi]).send(body);
    const get = (chi: string, path: string) => api().get(`/api/richieste${path}`).set('Cookie', cookie[chi]);
    const patch = (chi: string, id: string, body: object) => api().patch(`/api/richieste/${id}`).set('Cookie', cookie[chi]).send(body);
    const nuova = (tipo: string, progettoId: string, extra: object = {}) => ({ tipo, progettoId, titolo: `Richiesta ${tipo}`, priorita: 'media', origine: 'mail', ...extra });

    beforeAll(async () => {
      const cliente = (await db.collection('clienti').insertOne({ codice: 'ACME', ragioneSociale: 'Acme S.p.A.', attivo: true })).insertedId;
      const centro = (await db.collection('centri_costo').insertOne({ codice: 'CDC-RIC', descrizione: 'Richieste', attivo: true })).insertedId;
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
      const aid = (await db.collection('progetti').insertOne({ ...base, clienteId: null, codice: 'ALTRO', titolo: 'Altro', approvatori: [{ risorsaId: risorsa.pino, profilo: 'PM' }] })).insertedId;
      const cid = (await db.collection('progetti').insertOne({ ...base, codice: 'VECCHIO', titolo: 'Chiuso', stato: 'chiuso', approvatori: [{ risorsaId: risorsa.paola, profilo: 'PM' }] })).insertedId;
      port = pid.toHexString();
      altro = aid.toHexString();
      chiuso = cid.toHexString();
      // rita lavora su PORT (assegnata a un'attività); ugo su nessun progetto.
      await db.collection('attivita').insertOne({ progettoId: pid, codice: 'SVIL', descrizione: 'Sviluppo', stato: 'attiva', stimaGiorni: 10, percentualeCompletamento: 0, risorseAssegnateIds: [risorsa.rita] });
      // cora è responsabile di un'offerta del cliente ACME.
      await db.collection('offerte').insertOne({ numero: 'OFF-2026-9001', clienteId: cliente, titolo: 'Portale', tipo: 'corpo', stato: 'vinta', responsabile: { utenteId: utente.cora } }, { bypassDocumentValidation: true });
    });

    it('progetti registrabili: per ruolo, mai i chiusi (decisione 4)', async () => {
      const codici = async (chi: string) => ((await get(chi, '/progetti')).body as { codice: string }[]).map((p) => p.codice);
      expect(await codici('paola')).toEqual(['PORT']);
      expect(await codici('tito')).toEqual(['PORT']);
      expect(await codici('rita')).toEqual(['PORT']);
      expect(await codici('cora')).toEqual(['PORT']);
      expect(await codici('pino')).toEqual(['ALTRO']);
      expect(await codici('sara')).toEqual(['ALTRO', 'PORT']);
      expect(await codici('ugo')).toEqual([]);
      expect(await codici('carlo')).toEqual([]);
      expect((await get('ada', '/progetti')).status).toBe(403);
      expect(((await get('paola', '/progetti')).body as { cliente: string }[])[0].cliente).toBe('Acme S.p.A.');
    });

    it('registra con numero per tipo e anno; controlli e permessi', async () => {
      const anno = new Date().getFullYear();
      const bf1 = await post('rita', nuova('bf', port, { richiedente: { nome: 'Mario Bianchi' }, link: [{ url: 'https://x.it/mail' }] }));
      expect(bf1.status).toBe(201);
      expect(bf1.body).toMatchObject({ numero: `BF-${anno}-0001`, tipo: 'bugFixing', stato: 'nuova', progetto: { codice: 'PORT' }, cliente: { nome: 'Acme S.p.A.' }, autore: 'RITA rita' });
      expect((await post('tito', nuova('bugFixing', port))).body.numero).toBe(`BF-${anno}-0002`);
      expect((await post('paola', nuova('cr', port))).body.numero).toBe(`CR-${anno}-0001`);
      expect((await post('cora', nuova('re', port))).body.numero).toBe(`RE-${anno}-0001`);
      expect((await post('pino', nuova('as', altro, { priorita: 'bloccante' }))).body.numero).toBe(`AS-${anno}-0001`);

      expect((await post('ugo', nuova('bf', port))).status).toBe(403);
      expect((await post('pino', nuova('bf', port))).status).toBe(403);
      expect((await post('paola', nuova('bf', chiuso))).status).toBe(409);
      expect((await post('paola', nuova('anomalia', port))).status).toBe(400);
      expect((await post('paola', { ...nuova('bf', port), titolo: '' })).status).toBe(400);
      expect((await post('paola', nuova('bf', '6740a1c2e1f0a1b2c3d4e101'))).status).toBe(404);
      expect((await post('ada', nuova('bf', port))).status).toBe(403);
    });

    it('elenchi: ognuno vede le sue, con filtri e contatori', async () => {
      const numeri = async (chi: string, q = '') => ((await get(chi, `?${q}`)).body as { righe: { numero: string }[] }).righe.map((r) => r.numero.slice(0, 2)).sort();
      expect(await numeri('paola')).toEqual(['BF', 'BF', 'CR', 'RE']);
      expect(await numeri('tito')).toEqual(['BF', 'BF', 'CR', 'RE']);
      expect(await numeri('cora')).toEqual(['BF', 'BF', 'CR', 'RE']);
      expect(await numeri('pino')).toEqual(['AS']);
      expect(await numeri('sara')).toEqual(['AS', 'BF', 'BF', 'CR', 'RE']);
      expect(await numeri('carlo')).toEqual(['AS', 'BF', 'BF', 'CR', 'RE']);
      // La risorsa vede solo le richieste che ha registrato (o su cui è assegnata).
      expect(await numeri('rita')).toEqual(['BF']);
      expect(await numeri('ugo')).toEqual([]);

      const bf = (await get('paola', '?tipo=bf')).body;
      expect(bf.totale).toBe(2);
      expect(bf.contatori.nuova).toBe(2);
      expect(bf.aperte).toBe(2);
      expect(bf.permessi.registra).toBe(true);
      expect(bf.righe[0]).toMatchObject({ progetto: { codice: 'PORT' }, cliente: 'Acme S.p.A.', priorita: 'media', stato: 'nuova' });
      expect((await get('ugo', '?tipo=bf')).body.permessi.registra).toBe(false);
      expect((await get('paola', '?testo=bianchi')).body.totale).toBe(1);
      // Elenco unico (decisione 2): più tipi insieme, contatori sui tipi scelti.
      const bfCr = (await get('paola', '?tipo=bf,cr')).body;
      expect(bfCr.totale).toBe(3);
      expect(bfCr.contatori.nuova).toBe(3);
      expect((await get('paola', '?stato=chiuse')).body.totale).toBe(0);
      expect((await get('paola', '?tipo=bf&perPagina=1&pagina=2')).body.righe).toHaveLength(1);
      expect((await get('paola', '?stato=boh')).status).toBe(400);
      expect((await get('ada', '')).status).toBe(403);
    });

    it('pagina: 404 a chi non la vede; modifica con versione e storico', async () => {
      const elenco = (await get('rita', '?tipo=bf')).body.righe as { _id: string }[];
      const id = elenco[0]._id;
      expect((await get('ugo', `/${id}`)).status).toBe(404);
      expect((await get('pino', `/${id}`)).status).toBe(404);
      const r = (await get('rita', `/${id}`)).body;
      expect(r.permessi).toMatchObject({ modifica: true, gestisce: false });
      expect(r.link).toEqual([{ url: 'https://x.it/mail', descrizione: null }]);

      // Chi l'ha registrata la corregge finché è nuova; tipo e progetto non cambiano.
      const m = await patch('rita', id, { versione: r.versione, priorita: 'alta', descrizione: 'Con lo sconto di riga' });
      expect(m.status).toBe(200);
      expect(m.body).toMatchObject({ priorita: 'alta', descrizione: 'Con lo sconto di riga', versione: r.versione + 1 });
      expect((await patch('rita', id, { versione: r.versione, priorita: 'bassa' })).status).toBe(409);
      expect((await patch('paola', id, { versione: r.versione + 1, tipo: 'cr' })).status).toBe(400);
      expect((await patch('paola', id, { versione: r.versione + 1, desiderataIl: '2000-01-01' })).status).toBe(400);
      expect((await patch('cora', id, { versione: r.versione + 1, priorita: 'bassa' })).status).toBe(403);
      expect((await patch('tito', id, { versione: r.versione + 1, priorita: 'bloccante' })).status).toBe(200);

      const storico = (await get('rita', `/${id}/storico`)).body as { operazione: string; nomeUtente: string; dopo: Record<string, unknown> }[];
      expect(storico.map((v) => v.operazione)).toEqual(['modifica', 'modifica', 'creazione']);
      expect(storico[0]).toMatchObject({ nomeUtente: 'TITO tito', dopo: { priorita: 'bloccante' } });
      expect(storico[2].nomeUtente).toBe('RITA rita');

      // Dallo Storico generale l'etichetta è "numero · titolo".
      const generale = (await api().get('/api/consuntivazione/storico?collezione=richieste').set('Cookie', cookie.carlo)).body.voci as { documento: string }[];
      expect(generale[0].documento).toMatch(/^BF-\d{4}-0001 · Richiesta bf$/);
    });
  });

  describe('H2 — ciclo di vita e lavorazione', () => {
    let port: string;
    const post = (chi: string, path: string, body: object = {}) => api().post(`/api/richieste${path}`).set('Cookie', cookie[chi]).send(body);
    const get = (chi: string, path: string) => api().get(`/api/richieste${path}`).set('Cookie', cookie[chi]);
    const nuova = async (chi: string, tipo: string) =>
      (await post(chi, '', { tipo, progettoId: port, titolo: `Lavoro ${tipo}`, priorita: 'media', origine: 'telefono' })).body as { _id: string; numero: string };

    beforeAll(async () => {
      port = String((await db.collection('progetti').findOne({ codice: 'PORT' }))!._id);
    });

    it('BF: presa in carico con risorse e stima crea l\'attività; risolta, riaperta, chiusa', async () => {
      const bf = await nuova('tito', 'bugFixing');
      const r0 = (await get('tito', `/${bf._id}`)).body;
      expect(r0.azioni).toEqual(['prendiInCarico', 'annulla']);
      expect((await get('rita', `/${bf._id}`)).status).toBe(404);

      const az = (chi: string, azione: string, body: object = {}) => post(chi, `/${bf._id}/azioni/${azione}`, body);
      expect((await az('tito', 'prendiInCarico', { assegnatariIds: [] })).status).toBe(400);
      expect((await az('rita', 'prendiInCarico', { assegnatariIds: [String(risorsa.rita)] })).status).toBe(404);
      expect((await az('cora', 'prendiInCarico', { assegnatariIds: [String(risorsa.rita)] })).status).toBe(403);
      expect((await az('tito', 'risolta')).status).toBe(409);
      const presa = await az('tito', 'prendiInCarico', { assegnatariIds: [String(risorsa.rita)], stimaGiorni: 1.5, previstaIl: '2030-01-10' });
      expect(presa.status).toBe(200);
      expect(presa.body).toMatchObject({ stato: 'inLavorazione', stimaGiorni: 1.5, assegnati: [{ nome: 'RITA rita' }], azioni: ['risolta', 'annulla'] });
      expect(presa.body.lavorazione).toMatchObject({ attivita: { codice: bf.numero, stato: 'attiva', stimaGiorni: 1.5 }, giornate: 0 });
      const att = await db.collection('attivita').findOne({ _id: new mongoose.Types.ObjectId(String(presa.body.attivitaId)) });
      expect(att).toMatchObject({ codice: bf.numero, descrizione: 'Lavoro bugFixing', stato: 'attiva', stimaGiorni: 1.5, richiestaId: new mongoose.Types.ObjectId(bf._id) });
      expect(att!.risorseAssegnateIds.map(String)).toEqual([String(risorsa.rita)]);
      // Assegnata, rita ora la vede.
      expect((await get('rita', `/${bf._id}`)).status).toBe(200);

      // Ore consuntivate sull'attività: giornate a tutti, costo solo a chi vede gli euro.
      await db.collection('consuntivi').insertOne(
        { risorsaId: risorsa.rita, data: new Date('2030-01-02'), righe: [{ _id: new mongoose.Types.ObjectId(), progettoId: att!.progettoId, attivitaId: att!._id, minuti: 240, stato: 'approvata', costoCentesimi: 12000 }, { _id: new mongoose.Types.ObjectId(), progettoId: att!.progettoId, attivitaId: att!._id, minuti: 480, stato: 'inviata', costoCentesimi: null }] },
        { bypassDocumentValidation: true },
      );
      expect((await get('paola', `/${bf._id}`)).body.lavorazione).toMatchObject({ giornate: 1.5, giornateApprovate: 0.5, costoCentesimi: 12000 });
      expect((await get('tito', `/${bf._id}`)).body.lavorazione.costoCentesimi).toBeUndefined();

      // Il titolo passa all'attività; nelle Anagrafiche descrizione, stato e risorse non si cambiano.
      const v = (await get('tito', `/${bf._id}`)).body.versione;
      await api().patch(`/api/richieste/${bf._id}`).set('Cookie', cookie.tito).send({ versione: v, titolo: 'Lavoro BF rinominato' });
      expect((await db.collection('attivita').findOne({ _id: att!._id }))!.descrizione).toBe('Lavoro BF rinominato');
      const anag = (path: string, body: object, metodo: 'put' | 'patch' = 'put') =>
        api()[metodo](`/api/comuni/progetti/${port}/attivita/${String(att!._id)}${path}`).set('Cookie', cookie.sara).send(body);
      expect((await anag('', { stato: 'chiusa' })).status).toBe(409);
      expect((await anag('', { descrizione: 'Altro' })).status).toBe(409);
      expect((await anag('/risorse', { risorseAssegnateIds: [] })).status).toBe(409);

      // Risorse e stima dopo la presa in carico: aggiornano anche l'attività.
      const lav = await api().patch(`/api/richieste/${bf._id}/lavorazione`).set('Cookie', cookie.tito).send({ assegnatariIds: [String(risorsa.rita), String(risorsa.ugo)], stimaGiorni: 3 });
      expect(lav.status).toBe(200);
      const att2 = await db.collection('attivita').findOne({ _id: att!._id });
      expect(att2!.stimaGiorni).toBe(3);
      expect(att2!.risorseAssegnateIds).toHaveLength(2);
      expect((await api().patch(`/api/richieste/${bf._id}/lavorazione`).set('Cookie', cookie.cora).send({ stimaGiorni: 4 })).status).toBe(403);

      expect((await az('tito', 'risolta')).body).toMatchObject({ stato: 'risolta', azioni: ['riapri', 'annulla'] });
      expect((await get('paola', `/${bf._id}`)).body.azioni).toEqual(['riapri', 'chiudi', 'annulla']);
      expect((await az('tito', 'chiudi')).status).toBe(403);
      expect((await az('tito', 'riapri')).status).toBe(400);
      expect((await az('tito', 'riapri', { motivo: 'Il cliente vede ancora il totale sbagliato' })).body.stato).toBe('inLavorazione');
      await az('tito', 'risolta');
      const chiusa = await az('paola', 'chiudi', { motivo: 'Confermato dal cliente' });
      expect(chiusa.body).toMatchObject({ stato: 'chiusa', azioni: [], chiusura: { motivo: 'Confermato dal cliente' }, permessi: { modifica: false, lavorazione: false } });
      expect((await db.collection('attivita').findOne({ _id: att!._id }))!.stato).toBe('chiusa');

      const storico = (await get('paola', `/${bf._id}/storico`)).body as { operazione: string }[];
      expect(storico.map((x) => x.operazione)).toEqual([
        'richiesta: chiudi',
        'richiesta: risolta',
        'richiesta: riapri',
        'richiesta: risolta',
        'richiesta: lavorazione',
        'modifica',
        'richiesta: prendiInCarico',
        'creazione',
      ]);
      const r = await db.collection('richieste').findOne({ _id: new mongoose.Types.ObjectId(bf._id) });
      expect((r!.eventi as { tipo: string }[]).map((e) => e.tipo)).toEqual(['creazione', 'prendiInCarico', 'risolta', 'riapri', 'risolta', 'chiudi']);
    });

    it('assistenza attende il cliente; CR passa dalla stima; annullare chiude l\'attività', async () => {
      const as = await nuova('paola', 'assistenza');
      const az = (id: string, azione: string, body: object = {}) => post('paola', `/${id}/azioni/${azione}`, body);
      await az(as._id, 'prendiInCarico', { assegnatariIds: [String(risorsa.tito)] });
      expect((await az(as._id, 'attesaCliente', { motivo: 'Servono i log' })).body.azioni).toEqual(['ripresa', 'annulla']);
      expect((await az(as._id, 'ripresa')).body.stato).toBe('inLavorazione');
      expect((await az(as._id, 'annulla')).status).toBe(400);
      const annullata = await az(as._id, 'annulla', { motivo: 'Doppione di un altro ticket' });
      expect(annullata.body).toMatchObject({ stato: 'annullata', annullamento: { motivo: 'Doppione di un altro ticket' } });
      expect((await db.collection('attivita').findOne({ _id: new mongoose.Types.ObjectId(String(annullata.body.attivitaId)) }))!.stato).toBe('chiusa');

      const cr = await nuova('paola', 'cr');
      expect((await az(cr._id, 'prendiInCarico', { assegnatariIds: [String(risorsa.tito)] })).status).toBe(409);
      expect((await az(cr._id, 'avviaStima')).body.stato).toBe('inStima');
      expect((await az(as._id, 'sospendi')).status).toBe(400);
    });

    it('propone la chiusura delle risolte da più di 30 giorni', async () => {
      const re = await nuova('paola', 'evolutiva');
      await post('paola', `/${re._id}/azioni/prendiInCarico`, { assegnatariIds: [String(risorsa.rita)] });
      await post('paola', `/${re._id}/azioni/risolta`);
      expect((await get('paola', `/${re._id}`)).body.daChiudere).toBe(false);
      await db.collection('richieste').updateOne({ _id: new mongoose.Types.ObjectId(re._id) }, { $set: { risoltaIl: new Date(Date.now() - 31 * 86_400_000) } });
      expect((await get('paola', `/${re._id}`)).body.daChiudere).toBe(true);
      const riga = ((await get('paola', '?tipo=re&stato=risolta')).body.righe as { numero: string; daChiudere: boolean }[]).find((x) => x.numero === re.numero);
      expect(riga!.daChiudere).toBe(true);
      expect(((await get('paola', '/risorse')).body as { nome: string }[]).map((x) => x.nome)).toContain('RITA rita');
    });
  });

  describe('H3 — stima e preventivo delle CR', () => {
    let port: string;
    let svil: string;
    const post = (chi: string, path: string, body: object = {}) => api().post(`/api/richieste${path}`).set('Cookie', cookie[chi]).send(body);
    const put = (chi: string, path: string, body: object) => api().put(`/api/richieste${path}`).set('Cookie', cookie[chi]).send(body);
    const get = (chi: string, path: string) => api().get(`/api/richieste${path}`).set('Cookie', cookie[chi]);

    beforeAll(async () => {
      port = String((await db.collection('progetti').findOne({ codice: 'PORT' }))!._id);
      const ordinaria = await db.collection('tipologie_costo').findOne({ codice: 'ORDINARIA' });
      const id = (await db.collection('ruoli').insertOne({ codice: 'SVIL', descrizione: 'Sviluppatore', attivo: true })).insertedId;
      svil = id.toHexString();
      // Costo 30 €/h (240 €/giorno di 8 ore), vendita 450 €/giorno.
      await db.collection('tariffe_standard').insertOne({ ruoloId: id, tipologiaId: ordinaria!._id, validoDal: new Date('2020-01-01'), validoAl: null, centesimiOra: 3000 });
      await db.collection('listino_vendita').insertOne({ ruoloId: id, clienteId: null, validoDal: new Date('2020-01-01'), validoAl: null, centesimiGiorno: 45000 });
    });

    it('stima, preventivo, rifiuto, nuova versione sotto il margine, approvazione del PMSenior, esito e presa in carico', async () => {
      const cr = (await post('paola', '', { tipo: 'cr', progettoId: port, titolo: 'Export ordini in Excel', descrizione: 'Un pulsante per scaricare gli ordini', priorita: 'media', origine: 'mail' })).body as { _id: string; numero: string };
      expect((await post('tito', `/${cr._id}/azioni/avviaStima`)).body).toMatchObject({ stato: 'inStima', permessi: { stima: true, stimaCompleta: false, word: false } });
      const v = () => get('paola', `/${cr._id}`).then((x) => x.body.versione as number);
      expect(((await get('paola', '/ruoli')).body as { codice: string }[]).map((x) => x.codice)).toContain('SVIL');

      // Il TL scrive le giornate, non contingenza né importi; non vede euro.
      const gruppi = [{ nome: 'Sviluppo', voci: [{ ruoloId: svil, giorni: 10 }] }];
      expect((await put('tito', `/${cr._id}/stima`, { versione: await v(), gruppi, contingenzaPercento: 10 })).status).toBe(403);
      const tl = await put('tito', `/${cr._id}/stima`, { versione: await v(), gruppi });
      expect(tl.status).toBe(200);
      expect(tl.body.totali).toEqual({ perRuolo: [{ ruoloId: svil, giorni: 10, giorniConContingenza: 10 }], perGruppo: [{ nome: 'Sviluppo', giorni: 10, giorniConContingenza: 10 }], giorni: 10, giorniConContingenza: 10 });
      expect(tl.body.scontoPercento).toBeUndefined();
      expect((await put('tito', `/${cr._id}/stima`, { versione: 1, gruppi })).status).toBe(409);
      expect((await put('tito', `/${cr._id}/stima`, { versione: await v(), gruppi: [{ nome: 'X', voci: [{ ruoloId: svil, giorni: 1.3 }] }] })).status).toBe(400);
      expect((await post('tito', `/${cr._id}/azioni/inviaPreventivo`)).status).toBe(403);

      // Il PM: contingenza 10% → 11 gg, costo 2.640 €, prezzo da listino 4.950 €, margine 46,7%.
      const pm = await put('paola', `/${cr._id}/stima`, { versione: await v(), contingenzaPercento: 10, scontoPercento: 0, condizioni: 'Consegna entro 10 giorni lavorativi.' });
      expect(pm.body.totali).toMatchObject({ giorniConContingenza: 11, costoCentesimi: 264000, prezzoCentesimi: 495000, margineCentesimi: 231000, marginePercento: 46.7 });
      expect(pm.body.sottoMargineMinimo).toBe(false);

      // Sopra il margine minimo il PM manda da solo: tariffe fotografate.
      const inviata = await post('paola', `/${cr._id}/azioni/inviaPreventivo`);
      expect(inviata.body).toMatchObject({ stato: 'preventivoInviato', permessi: { word: true }, preventivo: { numero: 1, approvazioneInterna: { nota: null } } });
      expect(inviata.body.preventivo.inviatoIl).toBeTruthy();
      expect((await put('paola', `/${cr._id}/stima`, { versione: await v(), scontoPercento: 5 })).status).toBe(409);
      await db.collection('listino_vendita').updateOne({ ruoloId: new mongoose.Types.ObjectId(svil) }, { $set: { centesimiGiorno: 99900 } });
      expect((await get('paola', `/${cr._id}`)).body.stima.totali.prezzoCentesimi).toBe(495000);
      await db.collection('listino_vendita').updateOne({ ruoloId: new mongoose.Types.ObjectId(svil) }, { $set: { centesimiGiorno: 45000 } });

      const word = await api().get(`/api/richieste/${cr._id}/preventivo.docx`).set('Cookie', cookie.paola).buffer(true).parse((res, cb) => {
        const parti: Buffer[] = [];
        res.on('data', (c: Buffer) => parti.push(c));
        res.on('end', () => cb(null, Buffer.concat(parti)));
      });
      expect(word.status).toBe(200);
      expect(String(word.headers['content-disposition'])).toContain(`${cr.numero}.docx`);
      const { default: JSZip } = await import('jszip');
      const xml = await (await JSZip.loadAsync(word.body as Buffer)).file('word/document.xml')!.async('string');
      expect(xml).toContain('4.950,00 €');
      expect(xml).toContain('Consegna entro 10 giorni lavorativi.');
      expect(xml).not.toContain('2.640');
      expect((await api().get(`/api/richieste/${cr._id}/preventivo.docx`).set('Cookie', cookie.tito)).status).toBe(403);

      // Il cliente rifiuta (motivo obbligatorio); il PM riapre la stima: la versione 1 resta.
      expect((await post('cora', `/${cr._id}/azioni/rifiutata`)).status).toBe(400);
      expect((await post('cora', `/${cr._id}/azioni/rifiutata`, { motivo: 'Troppo caro' })).body).toMatchObject({ stato: 'rifiutata', preventivo: { esitoCliente: { esito: 'rifiutata', motivo: 'Troppo caro' } } });
      expect((await post('tito', `/${cr._id}/azioni/riapriStima`, { motivo: 'Rivediamo il prezzo' })).status).toBe(403);
      const riaperta = await post('paola', `/${cr._id}/azioni/riapriStima`, { motivo: 'Rivediamo il prezzo' });
      expect(riaperta.body).toMatchObject({ stato: 'inStima', preventivo: { numero: 2, esitoCliente: null, precedenti: [{ numero: 1, giorni: 11, prezzoCentesimi: 495000, esito: 'rifiutata', motivo: 'Rivediamo il prezzo' }] } });
      expect((await get('tito', `/${cr._id}`)).body.preventivo.precedenti[0].prezzoCentesimi).toBeUndefined();

      // Prezzo a corpo 3.000 €: margine 12%, sotto il 25% → al PMSenior.
      const sotto = await put('paola', `/${cr._id}/stima`, { versione: await v(), prezzoACorpoCentesimi: 300000 });
      expect(sotto.body).toMatchObject({ sottoMargineMinimo: true, totali: { prezzoCentesimi: 300000, marginePercento: 12 } });
      expect((await post('paola', `/${cr._id}/azioni/inviaPreventivo`)).body).toMatchObject({ stato: 'inApprovazione', permessi: { word: false } });
      expect((await post('paola', `/${cr._id}/azioni/approvaStima`, { motivo: 'ok' })).status).toBe(403);
      expect((await post('sara', `/${cr._id}/azioni/approvaStima`)).status).toBe(400);
      const approvata = await post('sara', `/${cr._id}/azioni/approvaStima`, { motivo: 'Cliente strategico' });
      expect(approvata.body).toMatchObject({ stato: 'preventivoInviato', preventivo: { numero: 2, approvazioneInterna: { nota: 'Cliente strategico' } } });

      // Il commerciale registra l'approvazione del cliente: la stima diventa quella dell'attività.
      const ok = await post('cora', `/${cr._id}/azioni/accettata`, { riferimento: 'Mail del 10 gennaio' });
      expect(ok.body).toMatchObject({ stato: 'approvata', stimaGiorni: 11, preventivo: { esitoCliente: { esito: 'approvata', riferimento: 'Mail del 10 gennaio' } }, azioni: [] });
      const presa = await post('paola', `/${cr._id}/azioni/prendiInCarico`, { assegnatariIds: [String(risorsa.rita)] });
      expect(presa.body).toMatchObject({ stato: 'inLavorazione', lavorazione: { attivita: { stimaGiorni: 11 } } });

      const operazioni = ((await get('paola', `/${cr._id}/storico`)).body as { operazione: string }[]).map((x) => x.operazione).reverse();
      expect(operazioni).toEqual([
        'creazione',
        'richiesta: avviaStima',
        'richiesta: stima',
        'richiesta: stima',
        'richiesta: inviaPreventivo',
        'richiesta: rifiutata',
        'richiesta: riapriStima',
        'richiesta: stima',
        'richiesta: inviaPreventivo',
        'richiesta: approvaStima',
        'richiesta: accettata',
        'richiesta: prendiInCarico',
      ]);
    });

    it('la stima è solo delle CR; il PMSenior sotto il margine manda direttamente con la nota', async () => {
      const bf = (await post('paola', '', { tipo: 'bugFixing', progettoId: port, titolo: 'Bug', priorita: 'media', origine: 'mail' })).body as { _id: string; versione: number };
      expect((await put('paola', `/${bf._id}/stima`, { versione: bf.versione, gruppi: [] })).status).toBe(400);
      const cr = (await post('sara', '', { tipo: 'cr', progettoId: port, titolo: 'Piccola CR', priorita: 'bassa', origine: 'riunione' })).body as { _id: string };
      await post('sara', `/${cr._id}/azioni/avviaStima`);
      const ver = async () => (await get('sara', `/${cr._id}`)).body.versione as number;
      expect((await post('sara', `/${cr._id}/azioni/inviaPreventivo`)).status).toBe(400);
      await put('sara', `/${cr._id}/stima`, { versione: await ver(), gruppi: [{ nome: 'Lavoro', voci: [{ ruoloId: svil, giorni: 2 }] }], prezzoACorpoCentesimi: 50000 });
      expect((await post('sara', `/${cr._id}/azioni/inviaPreventivo`)).status).toBe(400);
      expect((await post('sara', `/${cr._id}/azioni/inviaPreventivo`, { motivo: 'Prezzo di favore concordato' })).body).toMatchObject({
        stato: 'preventivoInviato',
        preventivo: { approvazioneInterna: { nota: 'Prezzo di favore concordato' } },
      });
    });
  });
});