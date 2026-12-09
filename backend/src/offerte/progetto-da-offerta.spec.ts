import { attivitaProposte, codiceLibero, codiceProposto, leggiAttivita, stimeManageriali } from './progetto-da-offerta.js';

describe('dall\'offerta vinta al progetto: proposta (F4)', () => {
  it('codice dal cliente e dal numero dell\'offerta; libero se già usato', () => {
    expect(codiceProposto('PORT', 'OFF-2026-0001')).toBe('PORT-2026-0001');
    expect(codiceProposto('Città & Co', 'OFF-2026-0012')).toBe('CittaCo-2026-0012');
    expect(codiceProposto(null, 'OFF-2026-0001')).toBe('OFF-2026-0001');
    expect(codiceLibero('PORT-2026-0001', new Set())).toBe('PORT-2026-0001');
    expect(codiceLibero('PORT-2026-0001', new Set(['PORT-2026-0001', 'PORT-2026-0001-2']))).toBe('PORT-2026-0001-3');
  });

  it('un\'attività per gruppo con la stima del gruppo; codici dal nome, unici', () => {
    const totali = { perGruppo: [13.2, 55, 8.8, 1].map((g, i) => ({ nome: String(i), giorni: g, giorniConContingenza: g })) };
    expect(attivitaProposte([{ nome: 'Analisi' }, { nome: 'Sviluppo è finito' }, { nome: 'Analisi' }, { nome: '***' }], totali)).toEqual([
      { codice: 'ANALISI', descrizione: 'Analisi', stimaGiorni: 13.2 },
      { codice: 'SVILUPPOEFINITO', descrizione: 'Sviluppo è finito', stimaGiorni: 55 },
      { codice: 'A3', descrizione: 'Analisi', stimaGiorni: 8.8 },
      { codice: 'A4', descrizione: '***', stimaGiorni: 1 },
    ]);
  });

  it('stime manageriali: giorni con contingenza e costo stimato', () => {
    expect(stimeManageriali({ giorniConContingenza: 77, costoCentesimi: 1886720 })).toEqual({ managerialeGiorni: 77, managerialeCentesimi: 1886720 });
    expect(stimeManageriali({ giorniConContingenza: 5, costoCentesimi: null })).toEqual({ managerialeGiorni: 5 });
  });

  it('attività corrette in anteprima: stesse stime, codici validi e diversi', () => {
    const proposte = [
      { codice: 'ANALISI', descrizione: 'Analisi', stimaGiorni: 13.2 },
      { codice: 'SVILUPPO', descrizione: 'Sviluppo', stimaGiorni: 55 },
    ];
    expect(leggiAttivita(undefined, proposte)).toEqual(proposte);
    expect(leggiAttivita([{ codice: 'AN', descrizione: 'Analisi funzionale', stimaGiorni: 999 }, { codice: 'SV', descrizione: 'Sviluppo' }], proposte)).toEqual([
      { codice: 'AN', descrizione: 'Analisi funzionale', stimaGiorni: 13.2 },
      { codice: 'SV', descrizione: 'Sviluppo', stimaGiorni: 55 },
    ]);
    expect(() => leggiAttivita([{ codice: 'AN', descrizione: 'x' }], proposte)).toThrow(/servono 2/);
    expect(() => leggiAttivita([{ codice: 'AN', descrizione: 'x' }, { codice: 'an', descrizione: 'y' }], proposte)).toThrow(/già usato/);
    expect(() => leggiAttivita([{ codice: 'A N', descrizione: 'x' }, { codice: 'B', descrizione: 'y' }], proposte)).toThrow(/senza spazi/);
    expect(() => leggiAttivita([{ codice: 'A', descrizione: '' }, { codice: 'B', descrizione: 'y' }], proposte)).toThrow(/descrizione/);
  });
});
