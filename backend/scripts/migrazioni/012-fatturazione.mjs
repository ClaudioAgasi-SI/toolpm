// Fatturazione e SAL (fase 6, blocco G0): milestone di progetto, piani di fatturazione, rate di fatturazione,
// SAL per il cliente, ricavo maturato dei mesi chiusi, parametro "fatturazione".
// Le rate stanno in "rate_fatturazione" perché "rate" è già del Pianificatore (scale di probabilità).
export const descrizione = 'Fatturazione: milestone_progetto, piani_fatturazione, rate_fatturazione, sal, maturato_mensile, parametro fatturazione';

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
const interoONull = { bsonType: ['int', 'long', 'null'] };
const numero = { bsonType: ['int', 'long', 'double', 'decimal'] };
const numeroONull = { bsonType: ['int', 'long', 'double', 'decimal', 'null'] };
const booleano = { bsonType: 'bool' };
const firma = { bsonType: ['object', 'null'], required: ['da', 'il'], properties: { da: testo, il: data, nota: testoONull, motivo: testoONull } };
const mese = { bsonType: 'string', pattern: '^\\d{4}-(0[1-9]|1[0-2])$' };

export const STATI_MILESTONE = ['pianificata', 'raggiunta', 'annullata'];
export const STATI_PIANO = ['bozza', 'confermato'];
export const MODALITA = ['corpo', 'consuntivo', 'pacchetto', 'canone'];
export const PERIODICITA = ['mensile', 'trimestrale', 'semestrale', 'annuale'];
export const STATI_RATA = ['prevista', 'daFatturare', 'fatturata', 'annullata'];
export const CONDIZIONI_RATA = ['data', 'viaLibera', 'consuntivo', 'canone', 'milestone', 'sal'];
export const STATI_SAL = ['bozza', 'inviato', 'approvato', 'contestato'];

const SCHEMI = {
  milestone_progetto: {
    bsonType: 'object',
    required: ['progettoId', 'numero', 'nome', 'dataPrevista', 'stato', 'versione'],
    properties: {
      progettoId: id,
      numero: intero,
      nome: testo,
      descrizione: testoONull,
      attivitaIds: { bsonType: 'array', items: id },
      dataPrevista: data,
      dataEffettiva: dataONull,
      stato: { enum: STATI_MILESTONE },
      annullamento: firma,
      versione: intero,
      ...TRACCIAMENTO,
    },
  },
  piani_fatturazione: {
    bsonType: 'object',
    required: ['progettoId', 'stato', 'accordi', 'versione'],
    properties: {
      progettoId: id,
      offertaId: idONull,
      stato: { enum: STATI_PIANO },
      conferma: firma,
      accordi: {
        bsonType: 'array',
        items: {
          bsonType: 'object',
          required: ['_id', 'modalita', 'nome'],
          properties: {
            _id: id,
            modalita: { enum: MODALITA },
            nome: testo,
            valoreCentesimi: interoONull,
            dal: dataONull,
            al: dataONull,
            tariffe: {
              bsonType: 'array',
              items: { bsonType: 'object', required: ['ruoloId', 'centesimiGiorno'], properties: { ruoloId: id, centesimiGiorno: { ...intero, minimum: 0 } } },
            },
            scontoPercento: { ...numeroONull, minimum: 0, maximum: 100 },
            attivitaIds: { bsonType: 'array', items: id },
            giornateAcquistate: numeroONull,
            tettoGiornate: numeroONull,
            tettoCentesimi: interoONull,
            canone: {
              bsonType: ['object', 'null'],
              required: ['importoCentesimi', 'periodicita', 'anticipato'],
              properties: { importoCentesimi: { ...intero, minimum: 0 }, periodicita: { enum: PERIODICITA }, anticipato: booleano },
            },
            note: testoONull,
          },
        },
      },
      versione: intero,
      ...TRACCIAMENTO,
    },
  },
  rate_fatturazione: {
    bsonType: 'object',
    required: ['progettoId', 'pianoId', 'accordoId', 'numero', 'importoCentesimi', 'condizione', 'stato', 'versione'],
    properties: {
      progettoId: id,
      pianoId: id,
      accordoId: id,
      numero: intero,
      descrizione: testoONull,
      importoCentesimi: { ...intero, minimum: 0 },
      percentuale: { ...numeroONull, minimum: 0, maximum: 100 },
      dataPrevista: dataONull,
      condizione: { enum: CONDIZIONI_RATA },
      milestoneId: idONull,
      salId: idONull,
      periodo: { bsonType: ['object', 'null'], required: ['dal', 'al'], properties: { dal: data, al: data } },
      dettaglio: { bsonType: ['array', 'null'], items: { bsonType: 'object' } },
      stato: { enum: STATI_RATA },
      pronta: { bsonType: ['object', 'null'], required: ['il', 'perche'], properties: { il: data, perche: { enum: CONDIZIONI_RATA }, da: testoONull } },
      fattura: {
        bsonType: ['object', 'null'],
        required: ['data', 'numero', 'importoCentesimi', 'da', 'il'],
        properties: { data, numero: testo, importoCentesimi: { ...intero, minimum: 0 }, nota: testoONull, da: testo, il: data },
      },
      storni: { bsonType: 'array', items: { bsonType: 'object' } },
      annullamento: firma,
      versione: intero,
      ...TRACCIAMENTO,
    },
  },
  sal: {
    bsonType: 'object',
    required: ['progettoId', 'numero', 'data', 'stato', 'versione'],
    properties: {
      progettoId: id,
      numero: intero,
      data,
      avanzamento: { bsonType: 'array', items: { bsonType: 'object', required: ['attivitaId', 'percentuale'], properties: { attivitaId: id, percentuale: { ...numero, minimum: 0, maximum: 100 } } } },
      percentualeComplessiva: { ...numeroONull, minimum: 0, maximum: 100 },
      milestone: { bsonType: 'array', items: { bsonType: 'object' } },
      mostraImporti: booleano,
      maturatoCentesimi: interoONull,
      fatturatoCentesimi: interoONull,
      note: testoONull,
      stato: { enum: STATI_SAL },
      inviatoIl: dataONull,
      esito: firma,
      sostituisce: idONull,
      versione: intero,
      ...TRACCIAMENTO,
    },
  },
  maturato_mensile: {
    bsonType: 'object',
    required: ['mese', 'progettoId', 'accordoId', 'maturatoCentesimi', 'fatturatoCentesimi', 'daEmettereCentesimi', 'anticipatoCentesimi'],
    properties: {
      mese,
      progettoId: id,
      accordoId: id,
      modalita: { enum: MODALITA },
      centroCostoId: idONull,
      clienteId: idONull,
      maturatoCentesimi: intero,
      fatturatoCentesimi: intero,
      daEmettereCentesimi: intero,
      anticipatoCentesimi: intero,
      avanzamento: numeroONull,
      giornate: numeroONull,
      calcolatoIl: dataONull,
      ...TRACCIAMENTO,
    },
  },
};

const INDICI = {
  milestone_progetto: [[{ progettoId: 1, numero: 1 }, { unique: true }], [{ stato: 1, dataPrevista: 1 }]],
  piani_fatturazione: [[{ progettoId: 1 }, { unique: true }], [{ offertaId: 1 }, { sparse: true }]],
  rate_fatturazione: [
    [{ pianoId: 1, accordoId: 1, numero: 1 }, { unique: true }],
    [{ stato: 1, dataPrevista: 1 }],
    [{ progettoId: 1 }],
    [{ milestoneId: 1 }, { sparse: true }],
    [{ salId: 1 }, { sparse: true }],
  ],
  sal: [[{ progettoId: 1, numero: 1 }, { unique: true }]],
  maturato_mensile: [[{ mese: 1, progettoId: 1, accordoId: 1 }, { unique: true }], [{ progettoId: 1, mese: 1 }]],
};

const PARAMETRO = {
  chiave: 'fatturazione',
  valore: { sogliaPacchettoPercento: 80, mesiCanoni: 12, avanzamentoVecchioGiorni: 31 },
  descrizione:
    'Fatturazione: soglia di consumo dei pacchetti per l\'avviso, mesi in avanti delle rate dei canoni, giorni dopo i quali un avanzamento non aggiornato viene segnalato',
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
