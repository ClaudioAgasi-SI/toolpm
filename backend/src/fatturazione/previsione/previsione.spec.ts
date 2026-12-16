import { csv } from '../../consuntivazione/report/esporta.js';
import { chiudiRiga, esportazionePrevisione, leggiPeriodo, leggiRaggruppa, media, meseDellaRata, mesiPrevisione, spostaMese, totaliColonne } from './previsione.js';

const d = (s: string) => new Date(`${s}T00:00:00.000Z`);

describe('previsione (fase 6, G6)', () => {
  it('mesi: 12 passati e 12 dal mese in corso', () => {
    expect(spostaMese('2027-01', -1)).toBe('2026-12');
    expect(spostaMese('2026-12', 1)).toBe('2027-01');
    const m = mesiPrevisione('2026-12');
    expect(m.passati[0]).toBe('2025-12');
    expect(m.passati.at(-1)).toBe('2026-11');
    expect(m.futuri[0]).toBe('2026-12');
    expect(m.futuri.at(-1)).toBe('2027-11');
    // Periodi a scelta: tutto passato, a cavallo, tutto futuro.
    expect(mesiPrevisione('2026-12', '2025-01', 6)).toEqual({ passati: ['2025-01', '2025-02', '2025-03', '2025-04', '2025-05', '2025-06'], futuri: [] });
    expect(mesiPrevisione('2026-12', '2026-11', 3)).toEqual({ passati: ['2026-11'], futuri: ['2026-12', '2027-01'] });
    expect(mesiPrevisione('2026-12', '2027-06', 2)).toEqual({ passati: [], futuri: ['2027-06', '2027-07'] });
    expect(leggiPeriodo({}, '2026-12')).toEqual({ da: '2025-12', mesi: 24 });
    expect(leggiPeriodo({ da: '2027-01', mesi: '36' }, '2026-12')).toEqual({ da: '2027-01', mesi: 36 });
    expect(() => leggiPeriodo({ da: '2027-13' }, '2026-12')).toThrow(/da/);
    expect(() => leggiPeriodo({ mesi: '37' }, '2026-12')).toThrow(/mesi/);
    expect(() => leggiPeriodo({ mesi: '0' }, '2026-12')).toThrow(/mesi/);
    expect(leggiRaggruppa(undefined)).toBe('progetto');
    expect(() => leggiRaggruppa('boh')).toThrow(/raggruppa/);
  });

  it('mese della rata: data prevista o della milestone, in ritardo nel mese in corso, senza data a parte', () => {
    expect(meseDellaRata(d('2027-03-31'), null, '2026-12')).toBe('2027-03');
    expect(meseDellaRata(d('2026-10-15'), null, '2026-12')).toBe('2026-12');
    expect(meseDellaRata(null, d('2027-02-01'), '2026-12')).toBe('2027-02');
    expect(meseDellaRata(d('2027-05-01'), d('2027-02-01'), '2026-12')).toBe('2027-05');
    expect(meseDellaRata(null, null, '2026-12')).toBeNull();
  });

  it('media degli ultimi mesi', () => {
    expect(media([911000, 0, 455500])).toBe(455500);
    expect(media([])).toBe(0);
  });

  it('righe, totali e file coincidono', () => {
    const mesi = { passati: ['2026-11'], futuri: ['2026-12', '2027-01'] };
    const righe = [
      chiudiRiga(
        {
          chiave: 'a',
          codice: 'PORT',
          nome: 'Portale',
          mesi: [
            { importoCentesimi: 900000, stimatoCentesimi: 0, registratoCentesimi: 0 },
            { importoCentesimi: 1200000, stimatoCentesimi: 0, registratoCentesimi: 0 },
            { importoCentesimi: 300000, stimatoCentesimi: 300000, registratoCentesimi: 0 },
          ],
          senzaDataCentesimi: 500000,
        },
        1,
      ),
      chiudiRiga({ chiave: 'b', codice: 'CONS', nome: 'Evolutive', mesi: [{ importoCentesimi: 0, stimatoCentesimi: 0, registratoCentesimi: 0 }, { importoCentesimi: 100, stimatoCentesimi: 0, registratoCentesimi: 0 }, { importoCentesimi: 0, stimatoCentesimi: 0, registratoCentesimi: 0 }], senzaDataCentesimi: 0 }, 1),
    ];
    expect(righe[0]).toMatchObject({ fatturatoCentesimi: 900000, previstoCentesimi: 1500000 });
    expect(totaliColonne(righe, 3).map((c) => c.importoCentesimi)).toEqual([900000, 1200100, 300000]);
    const e = esportazionePrevisione(mesi, righe, 'progetto', ['Al 16/12/2026']);
    expect(e.fogli[0].colonne.map((c) => c.titolo)).toEqual(['Progetto', 'nov 26 fatt.', 'dic 26 prev.', 'gen 27 prev.', 'Fatturato', 'Previsto', 'Senza data']);
    expect(e.fogli[0].totale).toEqual(['Totale', 9000, 12001, 3000, 9000, 15001, 5000]);
    expect(csv(e).toString('utf8')).toContain('PORT — Portale');
  });
});
