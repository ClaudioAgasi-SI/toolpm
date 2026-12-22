import { BadRequestException, ConflictException } from '@nestjs/common';
import mongoose from 'mongoose';
import { azioniPossibili, controllaPassaggio, daChiudere, leggiAzione, leggiLavorazione } from './ciclo.js';

const TUTTO = { gestisce: true, chiude: true };
const TL = { gestisce: true, chiude: false };

describe('ciclo di vita delle richieste (H2)', () => {
  it('RE e BF si prendono in carico subito; la CR passa dalla stima e si prende in carico solo approvata', () => {
    expect(azioniPossibili('bugFixing', 'nuova', TUTTO)).toEqual(['prendiInCarico', 'annulla']);
    expect(azioniPossibili('evolutiva', 'nuova', TUTTO)).toEqual(['prendiInCarico', 'annulla']);
    expect(azioniPossibili('cr', 'nuova', TUTTO)).toEqual(['avviaStima', 'annulla']);
    expect(azioniPossibili('cr', 'approvata', TUTTO)).toEqual(['prendiInCarico', 'annulla']);
    expect(azioniPossibili('bugFixing', 'approvata', TUTTO)).toEqual(['annulla']);
  });

  it('solo l\'assistenza attende il cliente; risolta si chiude o si riapre', () => {
    expect(azioniPossibili('assistenza', 'inLavorazione', TUTTO)).toEqual(['attesaCliente', 'risolta', 'annulla']);
    expect(azioniPossibili('assistenza', 'inAttesaCliente', TUTTO)).toEqual(['ripresa', 'annulla']);
    expect(azioniPossibili('evolutiva', 'inLavorazione', TUTTO)).toEqual(['risolta', 'annulla']);
    expect(azioniPossibili('evolutiva', 'risolta', TUTTO)).toEqual(['riapri', 'chiudi', 'annulla']);
  });

  it('il TL non chiude (decisione 11); chi non gestisce non fa nulla; gli stati finali non hanno azioni', () => {
    expect(azioniPossibili('evolutiva', 'risolta', TL)).toEqual(['riapri', 'annulla']);
    expect(azioniPossibili('evolutiva', 'risolta', { gestisce: false, chiude: false })).toEqual([]);
    for (const st of ['chiusa', 'annullata'] as const) expect(azioniPossibili('cr', st, TUTTO)).toEqual([]);
    // Una CR rifiutata si può solo riaprire in stima (H3).
    expect(azioniPossibili('cr', 'rifiutata', TUTTO)).toEqual(['riapriStima']);
  });

  it('controlla stato e motivi', () => {
    expect(controllaPassaggio('risolta', 'bugFixing', 'inLavorazione', {})).toEqual({ a: 'risolta', motivo: null });
    expect(controllaPassaggio('chiudi', 'bugFixing', 'risolta', { motivo: ' Confermato dal cliente ' })).toEqual({ a: 'chiusa', motivo: 'Confermato dal cliente' });
    expect(() => controllaPassaggio('riapri', 'bugFixing', 'risolta', {})).toThrow(BadRequestException);
    expect(() => controllaPassaggio('annulla', 'bugFixing', 'nuova', { motivo: '' })).toThrow(BadRequestException);
    expect(() => controllaPassaggio('chiudi', 'bugFixing', 'inLavorazione', {})).toThrow(ConflictException);
    expect(() => controllaPassaggio('prendiInCarico', 'cr', 'nuova', {})).toThrow(ConflictException);
    expect(() => leggiAzione('sospendi')).toThrow(BadRequestException);
  });

  it('lavorazione: almeno una risorsa alla presa in carico, stima a mezze giornate', () => {
    const r = String(new mongoose.Types.ObjectId());
    const d = leggiLavorazione({ assegnatariIds: [r, r], stimaGiorni: 2.5, previstaIl: '2027-01-20' }, false);
    expect(d.assegnatariIds!.map(String)).toEqual([r]);
    expect(d).toMatchObject({ stimaGiorni: 2.5 });
    expect(leggiLavorazione({ assegnatariIds: [r] }, false)).toMatchObject({ stimaGiorni: null, previstaIl: null });
    expect(() => leggiLavorazione({ assegnatariIds: [] }, false)).toThrow(/almeno una/);
    expect(() => leggiLavorazione({ assegnatariIds: [r], stimaGiorni: 1.3 }, false)).toThrow(/mezze/);
    expect(leggiLavorazione({ stimaGiorni: null }, true)).toEqual({ stimaGiorni: null });
  });

  it('propone la chiusura delle risolte da 30 giorni', () => {
    const oggi = new Date('2027-03-01T10:00:00Z');
    expect(daChiudere('risolta', new Date('2027-01-30T10:00:00Z'), oggi, 30)).toBe(true);
    expect(daChiudere('risolta', new Date('2027-02-10T10:00:00Z'), oggi, 30)).toBe(false);
    expect(daChiudere('inLavorazione', new Date('2027-01-01'), oggi, 30)).toBe(false);
    expect(daChiudere('risolta', null, oggi, 30)).toBe(false);
  });

  it('CR (H3): il PM manda il preventivo, il PMSenior approva sotto il margine, il commerciale registra l\'esito', () => {
    const PM = { gestisce: true, chiude: true, preventivo: true };
    const PMSENIOR = { ...PM, pmSenior: true };
    const COMM = { gestisce: false, chiude: false, preventivo: true };
    expect(azioniPossibili('cr', 'inStima', PM)).toEqual(['inviaPreventivo', 'annulla']);
    expect(azioniPossibili('cr', 'inStima', TL)).toEqual(['annulla']);
    expect(azioniPossibili('cr', 'inApprovazione', PM)).toEqual(['annulla']);
    expect(azioniPossibili('cr', 'inApprovazione', PMSENIOR)).toEqual(['approvaStima', 'respingiStima', 'annulla']);
    expect(azioniPossibili('cr', 'preventivoInviato', COMM)).toEqual(['accettata', 'rifiutata']);
    expect(azioniPossibili('cr', 'preventivoInviato', PM)).toEqual(['accettata', 'rifiutata', 'riapriStima', 'annulla']);
    expect(azioniPossibili('evolutiva', 'inStima', PMSENIOR)).toEqual(['annulla']);
    expect(() => controllaPassaggio('rifiutata', 'cr', 'preventivoInviato', {})).toThrow(BadRequestException);
    expect(controllaPassaggio('accettata', 'cr', 'preventivoInviato', {})).toEqual({ a: 'approvata', motivo: null });
  });
});
