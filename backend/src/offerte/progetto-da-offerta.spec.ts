import { codiceLibero, codiceProposto, stimeManageriali } from './progetto-da-offerta.js';

describe('dall\'offerta vinta al progetto: proposta (F4)', () => {
  it('codice dal cliente e dal numero dell\'offerta; libero se già usato', () => {
    expect(codiceProposto('PORT', 'OFF-2026-0001')).toBe('PORT-2026-0001');
    expect(codiceProposto('Città & Co', 'OFF-2026-0012')).toBe('CittaCo-2026-0012');
    expect(codiceProposto(null, 'OFF-2026-0001')).toBe('OFF-2026-0001');
    expect(codiceLibero('PORT-2026-0001', new Set())).toBe('PORT-2026-0001');
    expect(codiceLibero('PORT-2026-0001', new Set(['PORT-2026-0001', 'PORT-2026-0001-2']))).toBe('PORT-2026-0001-3');
  });

  it('stime manageriali: giorni con contingenza e costo stimato', () => {
    expect(stimeManageriali({ giorniConContingenza: 77, costoCentesimi: 1886720 })).toEqual({ managerialeGiorni: 77, managerialeCentesimi: 1886720 });
    expect(stimeManageriali({ giorniConContingenza: 5, costoCentesimi: null })).toEqual({ managerialeGiorni: 5 });
  });
});
