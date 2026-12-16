import { dataBreve, dataCampo, giornateTesto, meseCorrente, problemaFatturaMultipla, type StatoRata, testoScostamento } from './modelli';

describe('modelli della fatturazione', () => {
  it('date delle milestone senza fuso orario', () => {
    expect(dataBreve('2027-03-31T00:00:00.000Z')).toBe('31/03/2027');
    expect(dataBreve(null)).toBe('');
    expect(dataCampo('2027-03-31T00:00:00.000Z')).toBe('2027-03-31');
  });

  it('testo dello scostamento', () => {
    expect(testoScostamento({ stato: 'pianificata', inRitardo: true, scostamentoGiorni: 3 })).toBe('in ritardo di 3 giorni');
    expect(testoScostamento({ stato: 'pianificata', inRitardo: true, scostamentoGiorni: 1 })).toBe('in ritardo di 1 giorno');
    expect(testoScostamento({ stato: 'pianificata', inRitardo: false, scostamentoGiorni: null })).toBe('');
    expect(testoScostamento({ stato: 'raggiunta', inRitardo: false, scostamentoGiorni: 0 })).toBe('nei tempi');
    expect(testoScostamento({ stato: 'raggiunta', inRitardo: false, scostamentoGiorni: 2 })).toBe('2 giorni dopo la data prevista');
    expect(testoScostamento({ stato: 'raggiunta', inRitardo: false, scostamentoGiorni: -1 })).toBe('1 giorno prima della data prevista');
  });
});

describe('fattura su più rate (G3)', () => {
  const riga = (stato: StatoRata, clienteId: string | null) => ({ stato, progetto: { _id: 'p', codice: 'P', titolo: 'P', cliente: null, clienteId } });
  it('solo rate da fatturare di un solo cliente', () => {
    expect(problemaFatturaMultipla([])).toBe('Scegli almeno una rata');
    expect(problemaFatturaMultipla([riga('daFatturare', 'a'), riga('daFatturare', 'a')])).toBeNull();
    expect(problemaFatturaMultipla([riga('daFatturare', 'a'), riga('fatturata', 'a')])).toBe('Si fatturano solo rate da fatturare');
    expect(problemaFatturaMultipla([riga('daFatturare', 'a'), riga('daFatturare', 'b')])).toBe('Una fattura è di un solo cliente');
  });
});

describe('ricavo maturato (G4)', () => {
  it('giornate e mese corrente', () => {
    expect(giornateTesto(18.5)).toBe('18,5');
    expect(giornateTesto(0.2083)).toBe('0,21');
    expect(giornateTesto(null)).toBe('—');
    expect(meseCorrente()).toMatch(/^\d{4}-\d{2}$/);
  });
});
