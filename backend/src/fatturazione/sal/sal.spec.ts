import mongoose from 'mongoose';
import { documentoSal, leggiDatiSal, leggiEsito, leggiInvio, milestoneAllaData } from './sal.js';

const d = (s: string) => new Date(`${s}T00:00:00.000Z`);
const oggi = new Date('2027-02-20T15:00:00Z');
const a1 = new mongoose.Types.ObjectId();
const a2 = new mongoose.Types.ObjectId();
const attivita = new Set([String(a1), String(a2)]);

describe('SAL per il cliente (fase 6, G5)', () => {
  it('contenuto della bozza', () => {
    const r = new mongoose.Types.ObjectId();
    const s = leggiDatiSal({ data: '2027-02-15', avanzamento: [{ attivitaId: String(a1), percentuale: 60 }], percentualeComplessiva: 55, mostraImporti: true, note: ' Rilascio 1 ', rate: [String(r)] }, attivita);
    expect(s).toEqual({ data: d('2027-02-15'), avanzamento: [{ attivitaId: a1, percentuale: 60 }], percentualeComplessiva: 55, mostraImporti: true, note: 'Rilascio 1', rate: [r] });
    expect(leggiDatiSal({ data: '2027-02-15', avanzamento: [] }, attivita)).toMatchObject({ mostraImporti: false, percentualeComplessiva: null, rate: [] });
    expect(() => leggiDatiSal({ avanzamento: [] }, attivita)).toThrow(/data/);
    expect(() => leggiDatiSal({ data: '2027-02-15' }, attivita)).toThrow(/avanzamento/);
    expect(() => leggiDatiSal({ data: '2027-02-15', avanzamento: [{ attivitaId: String(new mongoose.Types.ObjectId()), percentuale: 1 }] }, attivita)).toThrow(/non è un'attività/);
    expect(() => leggiDatiSal({ data: '2027-02-15', avanzamento: [{ attivitaId: String(a1), percentuale: 1 }, { attivitaId: String(a1), percentuale: 2 }] }, attivita)).toThrow(/ripetuta/);
    expect(() => leggiDatiSal({ data: '2027-02-15', avanzamento: [{ attivitaId: String(a1), percentuale: 101 }] }, attivita)).toThrow(/percentuale/);
    expect(() => leggiDatiSal({ data: '2027-02-15', avanzamento: [], rate: [String(r), String(r)] }, attivita)).toThrow(/due volte/);
  });

  it('invio ed esito: date mai future, contestazione con il motivo', () => {
    expect(leggiInvio({}, d('2027-02-15'), oggi)).toEqual(d('2027-02-20'));
    expect(leggiInvio({ data: '2027-02-16' }, d('2027-02-15'), oggi)).toEqual(d('2027-02-16'));
    expect(() => leggiInvio({ data: '2027-02-21' }, d('2027-02-15'), oggi)).toThrow(/futura/);
    expect(() => leggiInvio({ data: '2027-02-14' }, d('2027-02-15'), oggi)).toThrow(/precedere/);
    expect(leggiEsito({ esito: 'approvato', riferimento: 'Mail del 20/2', motivo: 'x' }, d('2027-02-16'), oggi)).toEqual({ stato: 'approvato', data: d('2027-02-20'), riferimento: 'Mail del 20/2', motivo: null });
    expect(leggiEsito({ esito: 'contestato', data: '2027-02-18', motivo: 'Manca il collaudo' }, d('2027-02-16'), oggi)).toEqual({ stato: 'contestato', data: d('2027-02-18'), riferimento: null, motivo: 'Manca il collaudo' });
    expect(() => leggiEsito({ esito: 'contestato' }, d('2027-02-16'), oggi)).toThrow(/motivo/);
    expect(() => leggiEsito({ esito: 'forse' }, d('2027-02-16'), oggi)).toThrow(/esito/);
    expect(() => leggiEsito({ esito: 'approvato', data: '2027-02-15' }, d('2027-02-16'), oggi)).toThrow(/invio/);
  });

  it('milestone alla data del SAL', () => {
    const m = (numero: number, prevista: string, stato: 'pianificata' | 'raggiunta' | 'annullata', effettiva: string | null = null) => ({
      _id: new mongoose.Types.ObjectId(),
      numero,
      nome: `M${numero}`,
      dataPrevista: d(prevista),
      dataEffettiva: effettiva ? d(effettiva) : null,
      stato,
    });
    const lista = milestoneAllaData(
      [m(3, '2027-04-30', 'pianificata'), m(1, '2027-01-31', 'raggiunta', '2027-02-03'), m(2, '2027-02-10', 'pianificata'), m(4, '2027-02-01', 'annullata'), m(5, '2027-02-12', 'raggiunta', '2027-02-25')],
      d('2027-02-15'),
    );
    expect(lista.map((x) => [x.numero, x.statoAlSal, x.inRitardo, x.dataEffettiva])).toEqual([
      [1, 'raggiunta', false, d('2027-02-03')],
      // Raggiunta dopo la data del SAL: alla data del SAL era ancora da raggiungere, e in ritardo.
      [2, 'prossima', true, null],
      [5, 'prossima', true, null],
      [3, 'prossima', false, null],
    ]);
  });

  it('documento senza costi, con gli importi solo se scelti', () => {
    const base = {
      numero: 2,
      data: d('2027-02-15'),
      stato: 'inviato' as const,
      percentualeComplessiva: 55,
      avanzamento: [{ codice: 'SVI', descrizione: 'Sviluppo', percentuale: 60 }],
      milestone: [],
      importi: null,
      note: null,
      sostituisce: 1,
    };
    const doc = documentoSal(base, { codice: 'PORT', titolo: 'Portale ordini' }, 'Acme S.p.A.');
    expect(doc.titolo).toBe('Stato avanzamento lavori n. 2');
    expect(doc.intestazione).toEqual(['Progetto: PORT — Portale ordini', 'Cliente: Acme S.p.A.', 'Data: 15/02/2027', 'Sostituisce il SAL n. 1']);
    expect(doc.sezioni.map((s) => s.titolo)).toEqual(['Avanzamento', 'Milestone raggiunte', 'Prossime milestone']);
    const testo = JSON.stringify(doc);
    expect(testo).not.toMatch(/cost|margin|€/i);
    const conImporti = documentoSal({ ...base, stato: 'bozza', importi: { maturatoCentesimi: 1650000, fatturatoCentesimi: 900000 } }, { codice: 'PORT', titolo: 'Portale ordini' }, null);
    expect(conImporti.sezioni.at(-1)!.paragrafi).toEqual(['Valore maturato alla data del SAL: 16.500,00 €.', 'Già fatturato: 9.000,00 €.']);
    expect(conImporti.piede).toContain('BOZZA');
  });
});
