import type { VistaPiano } from './modelli';
import { corpoDaForm, formDaVista, importoRataForm, nuovoAccordo, nuovaRata } from './piano-form';

const vista: VistaPiano = {
  progetto: { _id: 'p', codice: 'PORT', titolo: 'Portale', stato: 'inCorso' },
  permessi: { vedeEuro: true, modifica: true, conferma: true, annullaRata: true },
  offerta: null,
  piano: {
    _id: 'x',
    stato: 'bozza',
    conferma: null,
    versione: 3,
    accordi: [
      { _id: 'a1', modalita: 'corpo', nome: 'Sviluppo', valoreCentesimi: 3000000, dal: null, al: null, tariffe: [], scontoPercento: 0, attivitaIds: [], giornateAcquistate: null, tettoGiornate: null, tettoCentesimi: null, canone: null, note: null },
      { _id: 'a2', modalita: 'canone', nome: 'Assistenza', valoreCentesimi: null, dal: '2027-01-01T00:00:00.000Z', al: null, tariffe: [], scontoPercento: 0, attivitaIds: [], giornateAcquistate: null, tettoGiornate: null, tettoCentesimi: null, canone: { importoCentesimi: 150050, periodicita: 'mensile', anticipato: false }, note: null },
    ],
  },
  rate: [
    { _id: 'r1', accordoId: 'a1', numero: 1, descrizione: 'Firma', importoCentesimi: 900000, percentuale: 30, dataPrevista: '2027-01-15T00:00:00.000Z', condizione: 'data', milestoneId: null, periodo: null, stato: 'fatturata', annullamento: null, versione: 1 },
    { _id: 'r2', accordoId: 'a1', numero: 2, descrizione: null, importoCentesimi: 2100000, percentuale: null, dataPrevista: null, condizione: 'milestone', milestoneId: 'm1', periodo: null, stato: 'prevista', annullamento: null, versione: 1 },
    { _id: 'r3', accordoId: 'a2', numero: 1, descrizione: null, importoCentesimi: 150050, percentuale: null, dataPrevista: '2027-01-31T00:00:00.000Z', condizione: 'canone', milestoneId: null, periodo: null, stato: 'prevista', annullamento: null, versione: 1 },
  ],
  milestone: [],
};

describe('modulo del piano di fatturazione', () => {
  it('dalla vista al modulo: euro, date AAAA-MM-GG, solo le rate previste a mano', () => {
    const [corpo, canone] = formDaVista(vista);
    expect(corpo).toMatchObject({ _id: 'a1', valoreEuro: 30000 });
    expect(corpo.rate).toEqual([{ numero: 2, descrizione: '', tipo: 'importo', percentuale: null, importoEuro: 21000, dataPrevista: '', condizione: 'milestone', milestoneId: 'm1' }]);
    expect(canone).toMatchObject({ dal: '2027-01-01', canone: { importoEuro: 1500.5, periodicita: 'mensile', anticipato: false }, rate: [] });
  });

  it('dal modulo ai dati da salvare: centesimi, percentuale oppure importo, campi della modalità', () => {
    const corpo = nuovoAccordo('corpo');
    corpo.valoreEuro = 30000;
    corpo.rate = [
      { ...nuovaRata(), descrizione: ' Firma ', percentuale: 30, dataPrevista: '2027-01-15' },
      { ...nuovaRata(), tipo: 'importo', importoEuro: 21000.005, condizione: 'viaLibera' },
    ];
    const canone = nuovoAccordo('canone');
    canone.dal = '2027-01-01';
    canone.canone.importoEuro = 1500.5;
    const c = corpoDaForm(0, [corpo, canone]);
    expect(c.versione).toBe(0);
    expect(c.accordi[0]).toEqual({
      modalita: 'corpo',
      nome: 'Sviluppo',
      valoreCentesimi: 3000000,
      dal: null,
      al: null,
      scontoPercento: 0,
      attivitaIds: [],
      note: null,
      tariffe: [],
      rate: [
        { descrizione: 'Firma', percentuale: 30, condizione: 'data', dataPrevista: '2027-01-15' },
        { descrizione: null, importoCentesimi: 2100001, condizione: 'viaLibera', dataPrevista: null },
      ],
    });
    expect(c.accordi[1]).toMatchObject({ modalita: 'canone', dal: '2027-01-01', canone: { importoCentesimi: 150050, periodicita: 'mensile', anticipato: true } });
    expect(c.accordi[1]).not.toHaveProperty('rate');
  });

  it('importo mostrato di una rata in pagina', () => {
    expect(importoRataForm(30000, { tipo: 'percentuale', percentuale: 30, importoEuro: null })).toBe(900000);
    expect(importoRataForm(30000, { tipo: 'importo', percentuale: null, importoEuro: 1234.56 })).toBe(123456);
    expect(importoRataForm(null, { tipo: 'percentuale', percentuale: 30, importoEuro: null })).toBe(0);
  });
});
