// Richieste evolutive (fase 7, blocco H0): richieste dei quattro tipi (CR, RE, BF, AS) in una sola collection
// (scelta tecnica T1), tabelle SLA per progetto, notifiche in ToolPM (T3), indice delle attività nate da una
// richiesta, parametro "richieste".
export const descrizione = 'Richieste evolutive: richieste, sla_progetti, notifiche, attivita.richiestaId, parametro richieste';

const TRACCIAMENTO = {
  creatoIl: { bsonType: 'date' },
  creatoDa: { bsonType: 'string' },
  modificatoIl: { bsonType: 'date' },
  modificatoDa: { bsonType: 'string' },
};
const testo = { bsonType: 'string', minLength: 1 };
const testoONull = { bsonType: ['string', 'null'] };
const id = { bsonType: 'objectId' };
const idONull = { bsonType: ['objectId', 'null'] };
const data = { bsonType: 'date' };
const dataONull = { bsonType: ['date', 'null'] };
const intero = { bsonType: ['int', 'long'] };
const numeroONull = { bsonType: ['int', 'long', 'double', 'decimal', 'null'] };
const booleano = { bsonType: 'bool' };
const firma = { bsonType: ['object', 'null'], required: ['da', 'il'], properties: { da: testo, il: data, nota: testoONull, motivo: testoONull } };

export const TIPI = ['cr', 'evolutiva', 'bugFixing', 'assistenza'];
/** Prefisso del numero per tipo (decisione 1): CR-2027-0001, RE-…, BF-…, AS-…. */
export const PREFISSI = { cr: 'CR', evolutiva: 'RE', bugFixing: 'BF', assistenza: 'AS' };
export const STATI = [
  'nuova',
  'inStima',
  'inApprovazione',
  'preventivoInviato',
  'approvata',
  'rifiutata',
  'inLavorazione',
  'inAttesaCliente',
  'risolta',
  'chiusa',
  'annullata',
];
export const PRIORITA = ['bloccante', 'alta', 'media', 'bassa'];
export const ORIGINI = ['mail', 'telefono', 'riunione', 'interna', 'esterna'];
export const MODI_FATTURAZIONE = ['preventivo', 'consuntivo', 'pacchetto', 'nonFatturata'];
export const STATI_SLA = ['inTempo', 'inScadenza', 'violato'];

const ore = { bsonType: ['int', 'long', 'double', 'decimal'], minimum: 0 };

const SCHEMI = {
  richieste: {
    bsonType: 'object',
    required: ['numero', 'tipo', 'progettoId', 'titolo', 'priorita', 'stato', 'origine', 'ricevutaIl', 'versione'],
    properties: {
      numero: { bsonType: 'string', pattern: '^(CR|RE|BF|AS)-\\d{4}-\\d{4,}$' },
      tipo: { enum: TIPI },
      progettoId: id,
      clienteId: idONull,
      titolo: testo,
      descrizione: testoONull,
      priorita: { enum: PRIORITA },
      stato: { enum: STATI },
      richiedente: {
        bsonType: ['object', 'null'],
        properties: { nome: testoONull, contatto: testoONull },
      },
      origine: { enum: ORIGINI },
      sistemaEsterno: testoONull,
      riferimentoEsterno: testoONull,
      ricevutaIl: data,
      desiderataIl: dataONull,
      previstaIl: dataONull,
      assegnatariIds: { bsonType: 'array', items: id },
      attivitaId: idONull,
      stimaGiorni: { ...numeroONull, minimum: 0 },
      // Stima e preventivo delle CR (H3), come gruppi e voci delle offerte; versioni rifiutate a parte (T2).
      stima: { bsonType: ['object', 'null'] },
      stimeRifiutate: { bsonType: 'array', items: { bsonType: 'object' } },
      approvazioneInterna: firma,
      esitoCliente: {
        bsonType: ['object', 'null'],
        required: ['esito', 'da', 'il'],
        properties: { esito: { enum: ['approvata', 'rifiutata'] }, data: dataONull, riferimento: testoONull, motivo: testoONull, da: testo, il: data },
      },
      fatturazione: {
        bsonType: ['object', 'null'],
        required: ['modo'],
        properties: { modo: { enum: MODI_FATTURAZIONE }, accordoId: idONull },
      },
      sla: {
        bsonType: ['object', 'null'],
        properties: {
          presaInCaricoEntro: dataONull,
          risoluzioneEntro: dataONull,
          presaInCaricoIl: dataONull,
          minutiSospesi: { ...intero, minimum: 0 },
          sospesaDal: dataONull,
          stato: { enum: STATI_SLA },
          violataIl: dataONull,
          avvisi: { bsonType: 'array', items: { bsonType: 'string' } },
        },
      },
      risoltaIl: dataONull,
      chiusura: firma,
      annullamento: firma,
      eventi: { bsonType: 'array', items: { bsonType: 'object', required: ['tipo', 'da', 'il'] } },
      link: { bsonType: 'array', items: { bsonType: 'object', required: ['url'], properties: { url: testo, descrizione: testoONull } } },
      versione: intero,
      ...TRACCIAMENTO,
    },
  },
  sla_progetti: {
    bsonType: 'object',
    required: ['progettoId', 'livelli', 'versione'],
    properties: {
      progettoId: id,
      livelli: {
        bsonType: 'array',
        items: {
          bsonType: 'object',
          required: ['priorita', 'orePresaInCarico', 'oreRisoluzione'],
          properties: { priorita: { enum: PRIORITA }, orePresaInCarico: ore, oreRisoluzione: ore },
        },
      },
      versione: intero,
      ...TRACCIAMENTO,
    },
  },
  notifiche: {
    bsonType: 'object',
    required: ['utenteId', 'testo', 'creataIl', 'letta'],
    properties: {
      utenteId: id,
      testo,
      link: testoONull,
      argomento: testoONull,
      chiave: testoONull,
      letta: booleano,
      creataIl: data,
      lettaIl: dataONull,
    },
  },
};

const INDICI = {
  richieste: [
    [{ numero: 1 }, { unique: true }],
    [{ tipo: 1, stato: 1, ricevutaIl: -1 }],
    [{ progettoId: 1, tipo: 1, stato: 1 }],
    [{ assegnatariIds: 1 }],
    [{ attivitaId: 1 }, { sparse: true }],
    // Un ticket importato due volte dal sistema esterno non si duplica (analisi, integrazione futura).
    [
      { sistemaEsterno: 1, riferimentoEsterno: 1 },
      { unique: true, partialFilterExpression: { sistemaEsterno: { $type: 'string' }, riferimentoEsterno: { $type: 'string' } } },
    ],
  ],
  sla_progetti: [[{ progettoId: 1 }, { unique: true }]],
  // "chiave" evita due notifiche uguali (per esempio lo stesso SLA in scadenza) allo stesso utente.
  notifiche: [
    [{ utenteId: 1, letta: 1, creataIl: -1 }],
    [{ utenteId: 1, chiave: 1 }, { unique: true, partialFilterExpression: { chiave: { $type: 'string' } } }],
  ],
  attivita: [[{ richiestaId: 1 }, { sparse: true }]],
};

const PARAMETRO = {
  chiave: 'richieste',
  valore: { sogliaScadenzaPercento: 80, giorniPropostaChiusura: 30, oraInizio: 9, oraFine: 18 },
  descrizione:
    'Richieste evolutive: percentuale di tempo SLA oltre la quale un ticket è "in scadenza", giorni da Risolta dopo i quali si propone la chiusura, orario lavorativo per gli SLA',
};

export async function esegui(db, { utente, ora }) {
  const esistenti = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
  const validatori = [];
  for (const [nome, schema] of Object.entries(SCHEMI)) {
    const opzioni = { validator: { $jsonSchema: schema }, validationLevel: 'strict', validationAction: 'error' };
    if (esistenti.has(nome)) await db.command({ collMod: nome, ...opzioni });
    else await db.createCollection(nome, opzioni);
    validatori.push(nome);
  }
  let indici = 0;
  for (const [nome, elenco] of Object.entries(INDICI)) {
    for (const [chiavi, opzioni] of elenco) {
      await db.collection(nome).createIndex(chiavi, opzioni ?? {});
      indici++;
    }
  }
  // Il parametro già presente (magari modificato) non viene toccato.
  const r = await db.collection('parametri').updateOne(
    { chiave: PARAMETRO.chiave },
    { $setOnInsert: { ...PARAMETRO, creatoIl: ora, creatoDa: utente, modificatoIl: ora, modificatoDa: utente } },
    { upsert: true },
  );
  return { validatori, indici, parametri: r.upsertedCount };
}
