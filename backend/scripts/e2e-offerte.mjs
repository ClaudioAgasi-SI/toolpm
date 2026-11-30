// Aggiunge al database delle prove nel browser i dati della prova delle Offerte (fase 5, blocco F2).
//
// Uso (dalla cartella backend, DOPO scripts/e2e-prepara.mjs, sullo stesso database di prova):
//   MONGODB_URI="mongodb://localhost:27017/toolpm_e2e?directConnection=true" node scripts/e2e-offerte.mjs
//
// Dati: cliente PORT (Portale S.r.l.) senza listino proprio; i cinque ruoli dell'esempio "Portale ordini"
// dell'analisi con le tariffe inventate (costo €/h ordinario e vendita €/gg nel listino standard, dal 2020);
// cora commerciale e sara PMSenior (password Password-e2e-1). La prova e2e/offerte.py ricalcola i numeri dell'analisi.
import mongoose from 'mongoose';
import { cifraPassword } from './migrazione-dati/password.mjs';

const uri = process.env.MONGODB_URI;
if (!uri) throw new Error('Imposta MONGODB_URI (database di prova che finisce con _e2e)');
await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
const db = mongoose.connection.db;
if (!db.databaseName.endsWith('_e2e')) throw new Error(`Il database ${db.databaseName} non finisce con _e2e`);

const ora = new Date();
const traccia = { creatoIl: ora, creatoDa: 'e2e', modificatoIl: ora, modificatoDa: 'e2e' };
await db.collection('clienti').insertOne({ codice: 'PORT', ragioneSociale: 'Portale S.r.l.', attivo: true, ...traccia });

const ordinaria = await db.collection('tipologie_costo').findOne({ codice: 'ORDINARIA' });
const dal = new Date('2020-01-01T00:00:00Z');
for (const [codice, descrizione, costoOra, venditaGiorno] of [
  ['P-PM', 'Project manager', 4500, 60000],
  ['P-AN', 'Analista', 3800, 50000],
  ['P-SS', 'Sviluppatore senior', 3500, 48000],
  ['P-SJ', 'Sviluppatore junior', 2500, 35000],
  ['P-TE', 'Tester', 2800, 38000],
]) {
  const { insertedId } = await db.collection('ruoli').insertOne({ codice, descrizione, attivo: true, ...traccia });
  await db.collection('tariffe_standard').insertOne({ ruoloId: insertedId, tipologiaId: ordinaria._id, validoDal: dal, validoAl: null, centesimiOra: costoOra, ...traccia });
  await db.collection('listino_vendita').insertOne({ ruoloId: insertedId, clienteId: null, validoDal: dal, validoAl: null, centesimiGiorno: venditaGiorno, ...traccia });
}

const hash = await cifraPassword('Password-e2e-1');
for (const [nome, ruoli, abilitazione] of [
  ['cora', ['risorsa', 'commerciale'], null],
  ['sara', ['risorsa'], 'PMSenior'],
]) {
  await db.collection('utenti').insertOne({ email: `${nome}@prova.it`, passwordHash: hash, abilitazione, ruoli, attivo: true, deveCambiarePassword: false, ...traccia });
}
console.log('Dati delle offerte pronti: cliente PORT, ruoli P-*, cora commerciale, sara PMSenior.');
await mongoose.disconnect();
