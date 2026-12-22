import { BadRequestException } from '@nestjs/common';
import mongoose from 'mongoose';
import { chiaveContatore, leggiFiltri, leggiRichiesta, leggiTipo, numeroRichiesta, queryFiltri, STATI_APERTI } from './richiesta.js';

const OGGI = new Date(2027, 0, 10, 15, 30);
const base = { titolo: ' Totale errato ', priorita: 'alta', origine: 'mail' };

describe('richieste: tipi e numeri (decisione 1)', () => {
  it('numera per tipo e anno, con un contatore per tipo', () => {
    expect(numeroRichiesta('cr', 2027, 1)).toBe('CR-2027-0001');
    expect(numeroRichiesta('evolutiva', 2027, 12)).toBe('RE-2027-0012');
    expect(numeroRichiesta('bugFixing', 2027, 3)).toBe('BF-2027-0003');
    expect(numeroRichiesta('assistenza', 2027, 12345)).toBe('AS-2027-12345');
    expect(chiaveContatore('bugFixing', 2027)).toBe('richieste-BF-2027');
    expect(chiaveContatore('cr', 2027)).not.toBe(chiaveContatore('evolutiva', 2027));
  });

  it('legge il tipo come tipo o come percorso della sezione', () => {
    expect(leggiTipo('bf')).toBe('bugFixing');
    expect(leggiTipo('re')).toBe('evolutiva');
    expect(leggiTipo('assistenza')).toBe('assistenza');
    expect(leggiTipo(undefined)).toBeUndefined();
    expect(() => leggiTipo('anomalia')).toThrow(BadRequestException);
    expect(() => leggiTipo(undefined, true)).toThrow(BadRequestException);
  });
});

describe('richieste: dati in ingresso', () => {
  it('nuova: obbligatori titolo, priorità e origine; ricezione di base oggi', () => {
    const d = leggiRichiesta(base, OGGI);
    expect(d).toMatchObject({ titolo: 'Totale errato', priorita: 'alta', origine: 'mail', descrizione: null, richiedente: null, desiderataIl: null, link: [] });
    expect(d.ricevutaIl!.toISOString()).toBe('2027-01-10T00:00:00.000Z');
    for (const tolto of ['titolo', 'priorita', 'origine']) {
      const b: Record<string, unknown> = { ...base };
      delete b[tolto];
      expect(() => leggiRichiesta(b, OGGI)).toThrow(BadRequestException);
    }
  });

  it('origine "esterna" riservata all\'integrazione; priorità tra le quattro', () => {
    expect(() => leggiRichiesta({ ...base, origine: 'esterna' }, OGGI)).toThrow(/origine/);
    expect(() => leggiRichiesta({ ...base, priorita: 'urgente' }, OGGI)).toThrow(/priorita/);
  });

  it('date: ricezione mai futura, desiderata non prima della ricezione', () => {
    expect(() => leggiRichiesta({ ...base, ricevutaIl: '2027-01-11' }, OGGI)).toThrow(/futura/);
    expect(leggiRichiesta({ ...base, ricevutaIl: '2027-01-10' }, OGGI).ricevutaIl!.toISOString().slice(0, 10)).toBe('2027-01-10');
    expect(() => leggiRichiesta({ ...base, ricevutaIl: '2027-01-08', desiderataIl: '2027-01-07' }, OGGI)).toThrow(/desiderataIl/);
    expect(leggiRichiesta({ ...base, ricevutaIl: '2027-01-08', desiderataIl: '2027-01-08' }, OGGI).desiderataIl).toBeInstanceOf(Date);
  });

  it('richiedente vuoto = null; link solo web, file o cartelle di rete (decisione 15)', () => {
    expect(leggiRichiesta({ ...base, richiedente: { nome: ' ', contatto: '' } }, OGGI).richiedente).toBeNull();
    expect(leggiRichiesta({ ...base, richiedente: { nome: 'Mario' } }, OGGI).richiedente).toEqual({ nome: 'Mario', contatto: null });
    const link = leggiRichiesta(
      { ...base, link: [{ url: 'https://x.it/a' }, { url: 'file:///c:/doc.pdf', descrizione: 'Doc' }, { url: '\\\\server\\cartella' }] },
      OGGI,
    ).link!;
    expect(link).toHaveLength(3);
    expect(link[1]).toEqual({ url: 'file:///c:/doc.pdf', descrizione: 'Doc' });
    expect(() => leggiRichiesta({ ...base, link: [{ url: 'javascript:alert(1)' }] }, OGGI)).toThrow(/link 1/);
    expect(() => leggiRichiesta({ ...base, link: Array.from({ length: 21 }, () => ({ url: 'https://x.it' })) }, OGGI)).toThrow(/al massimo/);
  });

  it('modifica: solo i campi presenti; titolo non svuotabile', () => {
    expect(leggiRichiesta({ priorita: 'bassa' }, OGGI, true)).toEqual({ priorita: 'bassa' });
    expect(leggiRichiesta({ desiderataIl: null }, OGGI, true)).toEqual({ desiderataIl: null });
    expect(() => leggiRichiesta({ titolo: '' }, OGGI, true)).toThrow(/titolo/);
  });
});

describe('richieste: filtri', () => {
  it('stato aperte/chiuse o elenco; paginazione con limiti', () => {
    expect(leggiFiltri({ stato: 'aperte' }).stati).toEqual(STATI_APERTI);
    expect(leggiFiltri({ stato: 'chiuse' }).stati).toEqual(['chiusa', 'annullata', 'rifiutata']);
    expect(leggiFiltri({ stato: 'nuova,risolta' }).stati).toEqual(['nuova', 'risolta']);
    expect(() => leggiFiltri({ stato: 'sospesa' })).toThrow(BadRequestException);
    expect(leggiFiltri({})).toMatchObject({ pagina: 1, perPagina: 50 });
    expect(leggiFiltri({ pagina: '3', perPagina: '20' })).toMatchObject({ pagina: 3, perPagina: 20 });
    expect(() => leggiFiltri({ perPagina: '500' })).toThrow(BadRequestException);
    expect(() => leggiFiltri({ pagina: 'x' })).toThrow(BadRequestException);
    expect(() => leggiFiltri({ da: '2027-02-01', a: '2027-01-01' })).toThrow(BadRequestException);
  });

  it('costruisce il filtro: testo senza espressioni regolari, assegnate a me', () => {
    const r = new mongoose.Types.ObjectId();
    const q = queryFiltri(leggiFiltri({ tipo: 'bf', priorita: 'alta,bloccante', testo: 'a.b(', assegnate: 'mie', da: '2027-01-01' }), String(r));
    expect(q.tipo).toBe('bugFixing');
    expect(queryFiltri(leggiFiltri({ tipo: 'bf,as,bugFixing' })).tipo).toEqual({ $in: ['bugFixing', 'assistenza'] });
    expect(() => leggiFiltri({ tipo: 'bf,xx' })).toThrow(BadRequestException);
    expect(q.priorita).toEqual({ $in: ['alta', 'bloccante'] });
    expect(String(q.assegnatariIds)).toBe(String(r));
    expect(((q.$or as { numero: RegExp }[])[0].numero as RegExp).source).toBe('a\\.b\\(');
    expect(q.ricevutaIl).toEqual({ $gte: new Date('2027-01-01T00:00:00Z') });
    expect(queryFiltri(leggiFiltri({ assegnate: 'mie' }), null).assegnatariIds).toBeNull();
    expect(() => leggiFiltri({ assegnate: 'tutte' })).toThrow(BadRequestException);
  });
});
