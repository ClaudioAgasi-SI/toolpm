import { leggiFiltri, pipelineSenzaValori, queryFiltri, riepilogoPipeline, type RigaPipeline } from './pipeline.js';

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const riga = (numero: string, stato: RigaPipeline['stato'], prezzo: number | undefined, extra: Partial<RigaPipeline> = {}): RigaPipeline => ({
  _id: numero,
  numero,
  titolo: `Offerta ${numero}`,
  stato,
  scadenzaRisposta: null,
  fineValidita: null,
  giorniConContingenza: 10,
  ...(prezzo === undefined ? {} : { prezzoCentesimi: prezzo }),
  ...extra,
});

describe('offerte: filtri dell\'elenco (F5)', () => {
  it('legge stati multipli, aperte e chiuse, periodo e testo', () => {
    expect(leggiFiltri({ stato: 'aperte' }).stati).toEqual(['bozza', 'inApprovazione', 'approvata', 'inviata']);
    expect(leggiFiltri({ stato: 'vinta,persa' }).stati).toEqual(['vinta', 'persa']);
    const f = leggiFiltri({ tipo: 'corpo', da: '2026-01-01', a: '2026-06-30', testo: ' portale ', cliente: '' });
    expect(f).toEqual({ tipo: 'corpo', da: d('2026-01-01'), a: d('2026-06-30'), testo: 'portale' });
    expect(queryFiltri(f)).toMatchObject({ tipo: 'corpo', creatoIl: { $gte: d('2026-01-01'), $lt: d('2026-07-01') } });
  });

  it('rifiuta valori sbagliati', () => {
    expect(() => leggiFiltri({ stato: 'boh' })).toThrow(/stato/);
    expect(() => leggiFiltri({ tipo: 'gratis' })).toThrow(/tipo/);
    expect(() => leggiFiltri({ da: '2026-13-01' })).toThrow(/da/);
    expect(() => leggiFiltri({ da: '2026-06-01', a: '2026-01-01' })).toThrow(/periodo/);
    expect(() => leggiFiltri({ responsabile: 'x' })).toThrow(/responsabile/);
  });
});

describe('offerte: pipeline (F5)', () => {
  const oggi = d('2026-12-09');

  it('valore aperto per stato, tasso di successo per numero e per valore', () => {
    const r = riepilogoPipeline(
      [
        riga('1', 'bozza', 100000),
        riga('2', 'inviata', 300000),
        riga('3', 'inviata', 200000),
        riga('4', 'vinta', 600000),
        riga('5', 'vinta', 400000),
        riga('6', 'persa', 1000000),
        riga('7', 'ritirata', 50000),
      ],
      oggi,
    );
    expect(r.perStato).toEqual([
      { stato: 'bozza', numero: 1, giorni: 10, valoreCentesimi: 100000 },
      { stato: 'inApprovazione', numero: 0, giorni: 0, valoreCentesimi: 0 },
      { stato: 'approvata', numero: 0, giorni: 0, valoreCentesimi: 0 },
      { stato: 'inviata', numero: 2, giorni: 20, valoreCentesimi: 500000 },
    ]);
    expect(r.aperte).toEqual({ numero: 3, valoreCentesimi: 600000 });
    expect(r.successo).toEqual({
      vinte: 2,
      perse: 1,
      ritirate: 1,
      valoreVinteCentesimi: 1000000,
      valorePerseCentesimi: 1000000,
      tassoNumeroPercento: 66.7,
      tassoValorePercento: 50,
    });
    expect(r.valoriCompleti).toBe(true);
  });

  it('chi non vede gli euro di un\'offerta: contata nei numeri, non nei valori', () => {
    const r = riepilogoPipeline([riga('1', 'vinta', 100000), riga('2', 'persa', undefined)], oggi);
    expect(r.successo.tassoNumeroPercento).toBe(50);
    expect(r.successo.tassoValorePercento).toBeNull();
    expect(r.valoriCompleti).toBe(false);
    expect(riepilogoPipeline([], oggi).successo.tassoNumeroPercento).toBeNull();
    // Per chi non vede gli euro di nessuna offerta: nessun campo di valore.
    const senza = JSON.stringify(pipelineSenzaValori(riepilogoPipeline([riga('1', 'persa', undefined)], oggi)));
    expect(senza).not.toMatch(/valore[A-Z]|Centesimi|tassoValore/);
  });

  it('in scadenza: risposte da dare e validità che finisce entro 14 giorni, in ordine di data', () => {
    const r = riepilogoPipeline(
      [
        riga('1', 'bozza', 0, { scadenzaRisposta: d('2026-12-20') }),
        riga('2', 'approvata', 0, { scadenzaRisposta: d('2026-12-01') }),
        riga('3', 'bozza', 0, { scadenzaRisposta: d('2027-01-30') }),
        riga('4', 'inviata', 0, { fineValidita: d('2026-12-15'), scadenzaRisposta: d('2026-11-01') }),
        riga('5', 'vinta', 0, { fineValidita: d('2026-12-10') }),
      ],
      oggi,
    );
    expect(r.inScadenza.map((s) => [s.numero, s.tipo, s.traGiorni])).toEqual([
      ['2', 'risposta', -8],
      ['4', 'validita', 6],
      ['1', 'risposta', 11],
    ]);
  });
});
