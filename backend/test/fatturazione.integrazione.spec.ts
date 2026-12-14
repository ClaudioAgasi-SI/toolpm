/**
 * Test di integrazione della fase 6 (Fatturazione e SAL) contro un MongoDB vero (replica set).
 * G0: migrazione 012 (collection, validatori, indici, parametro "fatturazione"), parametro modificabile dal
 *     controller con i controlli, permesso della sezione in /api/auth/me.
 * G1: milestone di progetto (chi le vede, chi le gestisce, ciclo, ritardo, versione, storico).
 * G2: piano di fatturazione (accordi, rate a mano e dei canoni, importi nascosti al TL, conferma, correzioni,
 *     rate tolte e ripristinate, elenco, storico).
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
});
