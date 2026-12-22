import { descriviModifica, valore } from './storico-testi';

describe('testi dello storico', () => {
  it('valori in breve: ore, importi, stati, elenchi', () => {
    expect(valore('minuti', 450)).toBe('7:30');
    expect(valore('centesimiOra', 3250)).toBe('32,50 €/h');
    expect(valore('centesimiGiorno', 45000)).toBe('450,00 €/gg');
    expect(valore('stato', 'approvataTL')).toBe('Via libera del TL');
    expect(valore('risorseAssegnateIds', ['a', 'b'])).toBe('2 elementi');
    expect(valore('nota', null)).toBe('—');
  });

  it('solo i campi leggibili, con prima e dopo', () => {
    expect(descriviModifica({ minuti: 480, stato: 'respinta', _id: 'x' }, { minuti: 360 })).toBe('ore: 8:00 → 6:00; stato: Respinta');
    expect(descriviModifica(null, { descrizione: 'Trasferta' })).toBe('descrizione: Trasferta');
    expect(descriviModifica({ minuti: 120, nota: null }, { minuti: 90, nota: null })).toBe('ore: 2:00 → 1:30');
  });

  it('offerte: stati, percentuali e prezzi', () => {
    expect(descriviModifica({ stato: 'approvata' }, { stato: 'inviata', revisione: 2 })).toBe('stato: Approvata → Inviata; revisione: 2');
    expect(descriviModifica({ stato: 'inviata' }, { stato: 'persa', motivo: 'Prezzo' })).toBe('stato: Inviata → Persa; motivo: Prezzo');
    expect(descriviModifica({ scontoPercento: 0, prezzoACorpoCentesimi: null }, { scontoPercento: 5, prezzoACorpoCentesimi: 3000000 })).toBe(
      'sconto: 0% → 5%; prezzo a corpo: — → 30.000,00 €',
    );
    expect(valore('marginePercento', 37.1)).toBe('37,1%');
  });

  it('richieste (fase 7): tipo e richiedente leggibili', () => {
    expect(valore('tipo', 'bugFixing')).toBe('Bug fixing');
    expect(valore('tipo', 'corpo')).toBe('corpo');
    expect(valore('richiedente', { nome: 'Mario', contatto: null })).toBe('Mario');
    expect(descriviModifica({ priorita: 'alta' }, { priorita: 'bloccante' })).toBe('priorità: alta → bloccante');
  });
});
