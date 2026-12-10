import mongoose from 'mongoose';
import { azioniMilestone, inRitardo, leggiDataEffettiva, leggiMilestone, ordinaMilestone, scostamentoGiorni } from './milestone.js';

const d = (s: string) => new Date(`${s}T00:00:00.000Z`);

describe('milestone di progetto (fase 6, G1)', () => {
  it('legge i dati: nome e data prevista obbligatori nella creazione, campi facoltativi nella modifica', () => {
    const a = String(new mongoose.Types.ObjectId());
    expect(leggiMilestone({ nome: ' Collaudo ', dataPrevista: '2027-03-31', attivitaIds: [a] })).toEqual({
      nome: 'Collaudo',
      descrizione: null,
      attivitaIds: [new mongoose.Types.ObjectId(a)],
      dataPrevista: d('2027-03-31'),
    });
    expect(() => leggiMilestone({ dataPrevista: '2027-03-31' })).toThrow(/nome/);
    expect(() => leggiMilestone({ nome: 'Collaudo' })).toThrow(/dataPrevista/);
    expect(() => leggiMilestone({ nome: 'Collaudo', dataPrevista: '31/03/2027' })).toThrow(/AAAA-MM-GG/);
    expect(() => leggiMilestone({ nome: 'x'.repeat(121), dataPrevista: '2027-03-31' })).toThrow(/nome/);
    expect(leggiMilestone({ descrizione: 'Prima consegna' }, true)).toEqual({ descrizione: 'Prima consegna' });
    expect(() => leggiMilestone({ nome: '' }, true)).toThrow(/nome/);
  });

  it('ritardo: pianificata con la data passata; oggi non è ritardo', () => {
    const oggi = new Date('2027-04-02T15:30:00Z');
    expect(inRitardo({ stato: 'pianificata', dataPrevista: d('2027-03-31') }, oggi)).toBe(true);
    expect(inRitardo({ stato: 'pianificata', dataPrevista: d('2027-04-02') }, oggi)).toBe(false);
    expect(inRitardo({ stato: 'raggiunta', dataPrevista: d('2027-03-31') }, oggi)).toBe(false);
    expect(inRitardo({ stato: 'annullata', dataPrevista: d('2027-03-31') }, oggi)).toBe(false);
  });

  it('scostamento: giorni di ritardo, oppure differenza tra consegna e data prevista', () => {
    const oggi = d('2027-04-02');
    expect(scostamentoGiorni({ stato: 'pianificata', dataPrevista: d('2027-03-31'), dataEffettiva: null }, oggi)).toBe(2);
    expect(scostamentoGiorni({ stato: 'pianificata', dataPrevista: d('2027-04-10'), dataEffettiva: null }, oggi)).toBeNull();
    expect(scostamentoGiorni({ stato: 'raggiunta', dataPrevista: d('2027-03-31'), dataEffettiva: d('2027-03-28') }, oggi)).toBe(-3);
    expect(scostamentoGiorni({ stato: 'raggiunta', dataPrevista: d('2027-03-31'), dataEffettiva: d('2027-04-01') }, oggi)).toBe(1);
  });

  it('data effettiva: di solito oggi, mai nel futuro', () => {
    const oggi = new Date('2027-04-02T10:00:00Z');
    expect(leggiDataEffettiva({}, oggi)).toEqual(d('2027-04-02'));
    expect(leggiDataEffettiva({ dataEffettiva: '2027-03-30' }, oggi)).toEqual(d('2027-03-30'));
    expect(() => leggiDataEffettiva({ dataEffettiva: '2027-04-03' }, oggi)).toThrow(/futuro/);
  });

  it('azioni e ordine', () => {
    expect(azioniMilestone('pianificata')).toEqual(['modifica', 'raggiunta', 'annulla']);
    expect(azioniMilestone('raggiunta')).toEqual(['ripristina']);
    expect(azioniMilestone('annullata')).toEqual(['ripristina']);
    const ordinate = ordinaMilestone([
      { numero: 3, dataPrevista: d('2027-02-01') },
      { numero: 1, dataPrevista: d('2027-03-01') },
      { numero: 2, dataPrevista: d('2027-02-01') },
    ]);
    expect(ordinate.map((m) => m.numero)).toEqual([2, 3, 1]);
  });
});
