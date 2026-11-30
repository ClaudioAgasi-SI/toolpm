import mongoose from 'mongoose';
import { calcolaStima } from './calcoli.js';
import { gruppiPerCalcolo, leggiGruppi, ruoliDeiGruppi, vistaRevisione } from './stima.js';

const PM = new mongoose.Types.ObjectId().toHexString();
const SVIL = new mongoose.Types.ObjectId().toHexString();
const ruoli = new Set([PM, SVIL]);

describe('stima: gruppi e voci (F2)', () => {
  it('legge gruppi e voci, conserva gli _id validi e genera gli altri', () => {
    const id = new mongoose.Types.ObjectId().toHexString();
    const g = leggiGruppi(
      [
        { _id: id, nome: ' Analisi ', voci: [{ ruoloId: PM, giorni: 2, descrizione: '  ' }] },
        { nome: 'Sviluppo', voci: [{ _id: 'nuova', ruoloId: SVIL, giorni: 20.5, descrizione: 'Backend' }] },
      ],
      ruoli,
    );
    expect(g[0]._id.toHexString()).toBe(id);
    expect(g[0].nome).toBe('Analisi');
    expect(g[0].voci[0].descrizione).toBeNull();
    expect(g[1]._id).toBeInstanceOf(mongoose.Types.ObjectId);
    expect(g[1].voci[0]).toMatchObject({ giorni: 20.5, descrizione: 'Backend' });
    expect(ruoliDeiGruppi(g)).toEqual([PM, SVIL]);
  });

  it('rifiuta dati non validi', () => {
    expect(() => leggiGruppi('x', ruoli)).toThrow(/elenco/);
    expect(() => leggiGruppi([{ nome: '', voci: [] }], ruoli)).toThrow(/nome: obbligatorio/);
    expect(() => leggiGruppi([{ nome: 'A', voci: [{ ruoloId: new mongoose.Types.ObjectId().toHexString(), giorni: 1 }] }], ruoli)).toThrow(/ruolo inesistente/);
    expect(() => leggiGruppi([{ nome: 'A', voci: [{ ruoloId: PM, giorni: -1 }] }], ruoli)).toThrow(/giorni/);
    expect(() => leggiGruppi([{ nome: 'A', voci: [{ ruoloId: PM, giorni: 1.3 }] }], ruoli)).toThrow(/mezze giornate/);
    expect(() => leggiGruppi([{ nome: 'A', voci: [{ ruoloId: PM, giorni: '2' }] }], ruoli)).toThrow(/giorni/);
  });
});

describe('stima: vista con e senza euro (F2)', () => {
  const gruppi = leggiGruppi([{ nome: 'Analisi', voci: [{ ruoloId: PM, giorni: 10 }] }], ruoli);
  const totali = calcolaStima({
    tipo: 'consuntivo',
    gruppi: gruppiPerCalcolo(gruppi),
    contingenzaPercento: 10,
    scontoPercento: 5,
    oreGiorno: 8,
    tariffe: new Map([[PM, { costoCentesimiOra: 4500, venditaCentesimiGiorno: 60000 }]]),
  });
  const rev = {
    _id: new mongoose.Types.ObjectId(),
    offertaId: new mongoose.Types.ObjectId(),
    numero: 1,
    stato: 'bozza',
    gruppi,
    contingenzaPercento: 10,
    scontoPercento: 5,
    prezzoACorpoCentesimi: null,
    condizioni: null,
    dataRiferimento: null,
    preparataDa: null,
    versione: 3,
  };

  it('chi vede gli euro riceve importi, sconto e avviso del margine', () => {
    const v = vistaRevisione(rev, totali, true, 25);
    expect(v).toMatchObject({ scontoPercento: 5, versione: 3, sottoMargineMinimo: false, margineMinimoPercento: 25 });
    expect(v.totali).toMatchObject({ costoCentesimi: 396000, prezzoListinoCentesimi: 660000, prezzoCentesimi: 627000 });
    expect(vistaRevisione(rev, totali, true, 50)).toMatchObject({ sottoMargineMinimo: true });
  });

  it('chi non li vede riceve solo giorni: nessun campo in euro nella risposta', () => {
    const v = vistaRevisione(rev, totali, false, 25);
    const testo = JSON.stringify(v);
    for (const campo of ['scontoPercento', 'prezzo', 'costo', 'margine', 'vendita', 'Centesimi', 'ruoliSenza']) expect(testo).not.toContain(campo);
    expect(v.totali).toEqual({
      perRuolo: [{ ruoloId: PM, giorni: 10, giorniConContingenza: 11 }],
      perGruppo: [{ nome: 'Analisi', giorni: 10, giorniConContingenza: 11 }],
      giorni: 10,
      giorniConContingenza: 11,
    });
  });
});
