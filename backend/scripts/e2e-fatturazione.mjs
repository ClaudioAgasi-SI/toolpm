// Aggiunge al database delle prove nel browser le ore approvate che servono alla prova della fatturazione
// (fase 6, blocco G4: rata del consuntivo e ricavo maturato).
//
// Uso (dalla cartella backend, DOPO scripts/e2e-prepara.mjs, sullo stesso database di prova):
//   MONGODB_URI="mongodb://localhost:27017/toolpm_e2e?directConnection=true" node scripts/e2e-fatturazione.mjs
//
// Dati, nel mese scorso (rispetto a oggi):
// - rita: 8 ore al giorno su ALFA › SVI nei primi 10 giorni lavorativi, approvate da pina (10 giornate);
// - tito: 4 ore al giorno su ALFA › TEST nei primi 4 giorni lavorativi, approvate da pina (2 giornate);
//   entrambi hanno il ruolo SVS: a 400 € al giorno fanno 12 giornate e 4.800,00 €;
// - avanzamento di ALFA: 0 → 30% il 15 del mese scorso (a corpo 30.000 € maturano 9.000,00 €).
// La prova e2e/fatturazione.py ricalcola gli stessi numeri.
import mongoose from 'mongoose';

const uri = process.env.MONGODB_URI;
if (!uri) throw new Error('Imposta MONGODB_URI (database di prova che finisce con _e2e)');
await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
const db = mongoose.connection.db;
if (!db.databaseName.endsWith('_e2e')) throw new Error(`Il database ${db.databaseName} non finisce con _e2e`);

const oggi = new Date(`${new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome' }).format(new Date())}T00:00:00Z`);
const inizio = new Date(Date.UTC(oggi.getUTCFullYear(), oggi.getUTCMonth() - 1, 1));
const lavorativi = [];
for (let d = new Date(inizio); d.getUTCMonth() === inizio.getUTCMonth(); d = new Date(d.getTime() + 86_400_000)) {
  if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) lavorativi.push(d);
}

const alfa = await db.collection('progetti').findOne({ codice: 'ALFA' });
const attivita = async (codice) => (await db.collection('attivita').findOne({ progettoId: alfa._id, codice }))._id;
const [svi, test] = await Promise.all([attivita('SVI'), attivita('TEST')]);
const ordinaria = await db.collection('tipologie_costo').findOne({ codice: 'ORDINARIA' });
const persona = async (nome) => {
  const u = await db.collection('utenti').findOne({ email: `${nome}@prova.it` });
  return { risorsaId: u.risorsaId, utente: String(u._id) };
};
const [rita, tito, pina] = await Promise.all(['rita', 'tito', 'pina'].map(persona));

const giornata = (chi, d, attivitaId, minuti) => ({
  risorsaId: chi.risorsaId,
  data: d,
  mese: d.toISOString().slice(0, 7).replace('-', ''),
  versione: 1,
  righe: [
    {
      _id: new mongoose.Types.ObjectId(),
      progettoId: alfa._id,
      attivitaId,
      centroCostoId: alfa.centroCostoId,
      tipologiaId: ordinaria._id,
      tipologiaCodice: 'ORDINARIA',
      minuti,
      nota: null,
      stato: 'approvata',
      fonteTariffa: null,
      tariffaId: null,
      tariffaCentesimiOra: null,
      costoCentesimi: null,
      approvazioneTL: null,
      approvazionePM: { da: pina.utente, il: new Date(d.getTime() + 86_400_000) },
      rifiuto: null,
      modificatoIl: new Date(),
      modificatoDa: 'sistema:e2e',
    },
  ],
  creatoIl: new Date(),
  creatoDa: 'sistema:e2e',
  modificatoIl: new Date(),
  modificatoDa: 'sistema:e2e',
});
await db.collection('consuntivi').insertMany([
  ...lavorativi.slice(0, 10).map((d) => giornata(rita, d, svi, 480)),
  ...lavorativi.slice(0, 4).map((d) => giornata(tito, d, test, 240)),
]);
const quindici = new Date(Date.UTC(inizio.getUTCFullYear(), inizio.getUTCMonth(), 15, 10));
await db.collection('avanzamenti').insertOne({ progettoId: alfa._id, valorePrecedente: 0, valoreNuovo: 30, il: quindici, da: pina.utente });
await db.collection('progetti').updateOne({ _id: alfa._id }, { $set: { percentualeCompletamento: 30 } });
console.log(`Ore della fatturazione aggiunte nel mese di ${inizio.toISOString().slice(0, 7)}: rita 10 giornate, tito 2`);
await mongoose.disconnect();
