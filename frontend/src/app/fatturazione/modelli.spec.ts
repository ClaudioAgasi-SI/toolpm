import { dataBreve, dataCampo, testoScostamento } from './modelli';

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
