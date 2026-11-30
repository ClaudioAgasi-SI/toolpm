import { confronta } from './confronto';
import type { Revisione } from './modelli';

const rev = (numero: number, gruppi: [string, string, number][], euro?: { costo: number; prezzo: number }): Revisione =>
  ({
    _id: `r${numero}`,
    offertaId: 'o',
    numero,
    stato: 'inviata',
    gruppi: gruppi.map(([id, nome]) => ({ _id: id, nome, voci: [] })),
    contingenzaPercento: 10,
    condizioni: null,
    dataRiferimento: null,
    preparataDa: null,
    approvazione: null,
    rifiuto: null,
    inviataIl: null,
    versione: 1,
    totali: {
      perGruppo: gruppi.map(([, nome, g]) => ({ nome, giorni: g, giorniConContingenza: g })),
      perRuolo: [{ ruoloId: 'pm', giorni: 1, giorniConContingenza: gruppi.reduce((s, [, , g]) => s + g, 0) }],
      giorni: 0,
      giorniConContingenza: gruppi.reduce((s, [, , g]) => s + g, 0),
      ...(euro ? { costoCentesimi: euro.costo, prezzoCentesimi: euro.prezzo, margineCentesimi: euro.prezzo - euro.costo, marginePercento: 10 } : {}),
    },
  }) as Revisione;

describe('confronto tra revisioni (F3)', () => {
  it('abbina i gruppi per id, anche rinominati; segna aggiunti e tolti', () => {
    const c = confronta(rev(1, [['g1', 'Analisi', 13.2], ['g2', 'Sviluppo', 55]]), rev(2, [['g1', 'Analisi funzionale', 15.4], ['g3', 'Collaudo', 8.8]]), (id) => id.toUpperCase());
    expect(c.gruppi).toEqual([
      { chiave: 'g1', nome: 'Analisi funzionale', a: 13.2, b: 15.4, differenza: 2.2 },
      { chiave: 'g2', nome: 'Sviluppo', a: 55, b: null, differenza: null },
      { chiave: 'g3', nome: 'Collaudo', a: null, b: 8.8, differenza: null },
    ]);
    expect(c.ruoli[0]).toMatchObject({ nome: 'PM', a: 68.2, differenza: -44 });
    expect(c.ruoli[0].b).toBeCloseTo(24.2);
    expect(c.totali).toHaveLength(1);
  });

  it('con gli euro aggiunge costo, prezzo e margine', () => {
    const c = confronta(rev(1, [['g1', 'A', 10]], { costo: 1000, prezzo: 2000 }), rev(2, [['g1', 'A', 12]], { costo: 1200, prezzo: 2100 }), (id) => id);
    expect(c.totali.map((r) => [r.chiave, r.differenza])).toEqual([
      ['giorni', 2],
      ['costo', 200],
      ['prezzo', 100],
      ['margine', -100],
      ['marginePercento', 0],
    ]);
  });
});
