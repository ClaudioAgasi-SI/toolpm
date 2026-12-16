import {
  avanzamentoAllaData,
  avvisi,
  confronto,
  dataDelCalcolo,
  daMesePeriodo,
  dettaglioConsuntivo,
  fatturatoAl,
  fineDelMese,
  giornateDaMinuti,
  leggiMese,
  maturatoCanone,
  maturatoCorpo,
  maturatoPacchetto,
  nomeDelMese,
  primoDelMese,
  tariffaDelRuolo,
  totaleDettaglio,
} from './maturato.js';

const d = (s: string) => new Date(`${s}T00:00:00.000Z`);

describe('ricavo maturato (fase 6, G4)', () => {
  it('mesi', () => {
    expect(leggiMese('2027-02')).toBe('2027-02');
    expect(() => leggiMese('2027-2')).toThrow(/AAAA-MM/);
    expect(primoDelMese('2027-02')).toEqual(d('2027-02-01'));
    expect(fineDelMese('2027-02')).toEqual(d('2027-02-28'));
    expect(fineDelMese('2028-02')).toEqual(d('2028-02-29'));
    expect(daMesePeriodo('202611')).toBe('2026-11');
    expect(nomeDelMese('2027-01')).toBe('gennaio 2027');
    const oggi = new Date('2027-03-16T10:00:00Z');
    expect(dataDelCalcolo('2027-02', oggi)).toEqual(d('2027-02-28'));
    expect(dataDelCalcolo('2027-03', oggi)).toEqual(d('2027-03-16'));
    expect(() => dataDelCalcolo('2027-04', oggi)).toThrow(/futuro/);
  });

  it('avanzamento alla data dallo storico', () => {
    const cambi = [
      { il: new Date('2027-02-20T15:00:00Z'), valorePrecedente: 20, valoreNuovo: 55 },
      { il: new Date('2027-01-25T09:00:00Z'), valorePrecedente: 0, valoreNuovo: 20 },
    ];
    expect(avanzamentoAllaData(70, cambi, d('2027-01-31'))).toEqual({ percentuale: 20, il: cambi[1].il });
    expect(avanzamentoAllaData(70, cambi, d('2027-02-20'))).toMatchObject({ percentuale: 55 });
    expect(avanzamentoAllaData(70, cambi, d('2027-01-10'))).toEqual({ percentuale: 0, il: null });
    expect(avanzamentoAllaData(70, [], d('2027-01-10'))).toEqual({ percentuale: 70, il: null });
  });

  it('esempio dell\'analisi: a corpo 30.000 € con tre rate', () => {
    // Gennaio 20%, fatturata la rata 1 da 9.000 €; febbraio 55%; marzo 70% con la rata 2 da 12.000 €.
    const rate = [
      { stato: 'fatturata', fattura: { data: d('2027-01-15'), importoCentesimi: 900000 } },
      { stato: 'fatturata', fattura: { data: d('2027-03-31'), importoCentesimi: 1200000 } },
      { stato: 'prevista', fattura: null },
    ];
    const mese = (perc: number, fine: string) => {
      const m = maturatoCorpo(3000000, perc);
      const f = fatturatoAl(rate, d(fine));
      return { m, f, ...confronto(m, f) };
    };
    expect(mese(20, '2027-01-31')).toEqual({ m: 600000, f: 900000, daEmettereCentesimi: 0, anticipatoCentesimi: 300000 });
    expect(mese(55, '2027-02-28')).toEqual({ m: 1650000, f: 900000, daEmettereCentesimi: 750000, anticipatoCentesimi: 0 });
    expect(mese(70, '2027-03-31')).toEqual({ m: 2100000, f: 2100000, daEmettereCentesimi: 0, anticipatoCentesimi: 0 });
  });

  it('tariffa del ruolo: dell\'accordo, altrimenti listino meno lo sconto', () => {
    const accordo = { tariffe: [{ ruoloId: 'svs', centesimiGiorno: 38000 }], scontoPercento: 10 };
    expect(tariffaDelRuolo(accordo, 'svs', 50000)).toBe(38000);
    expect(tariffaDelRuolo(accordo, 'pm', 57778)).toBe(52000);
    expect(tariffaDelRuolo(accordo, 'pm', null)).toBeNull();
    expect(tariffaDelRuolo(accordo, null, 50000)).toBeNull();
  });

  it('esempio dell\'analisi: consuntivo del mese da 9.110 €', () => {
    // 18,5 giornate SVS a 380 € e 4 giornate PM a 520 €, ore da 8.
    const ore = [
      { ruoloId: 'svs', attivitaId: null, minuti: 100 * 60, tariffaCentesimiGiorno: 38000 },
      { ruoloId: 'svs', attivitaId: 'a', minuti: 48 * 60, tariffaCentesimiGiorno: 38000 },
      { ruoloId: 'pm', attivitaId: null, minuti: 32 * 60, tariffaCentesimiGiorno: 52000 },
      { ruoloId: 'ts', attivitaId: null, minuti: 4 * 60, tariffaCentesimiGiorno: null },
    ];
    const det = dettaglioConsuntivo(ore, 8);
    expect(det).toEqual([
      { ruoloId: 'pm', giornate: 4, centesimiGiorno: 52000, importoCentesimi: 208000 },
      { ruoloId: 'svs', giornate: 18.5, centesimiGiorno: 38000, importoCentesimi: 703000 },
      { ruoloId: 'ts', giornate: 0.5, centesimiGiorno: null, importoCentesimi: null },
    ]);
    expect(totaleDettaglio(det)).toBe(911000);
    expect(giornateDaMinuti(100, 8)).toBe(0.2083);
  });

  it('pacchetto: oltre le giornate acquistate non matura', () => {
    expect(maturatoPacchetto(1000000, 20, 8)).toEqual({ importoCentesimi: 400000, consumate: 8, acquistate: 20, residue: 12, oltre: 0, consumoPercento: 40 });
    expect(maturatoPacchetto(1000000, 20, 23.5)).toMatchObject({ importoCentesimi: 1000000, residue: 0, oltre: 3.5, consumoPercento: 117.5 });
  });

  it('canone pro rata dei giorni trascorsi', () => {
    const periodi = [
      { dal: d('2027-01-01'), al: d('2027-01-31'), importoCentesimi: 150000 },
      { dal: d('2027-02-01'), al: d('2027-02-28'), importoCentesimi: 150000 },
      { dal: d('2027-03-01'), al: d('2027-03-31'), importoCentesimi: 150000 },
    ];
    expect(maturatoCanone(periodi, d('2027-01-31'))).toBe(150000);
    expect(maturatoCanone(periodi, d('2027-02-14'))).toBe(150000 + 75000);
    expect(maturatoCanone(periodi, d('2026-12-31'))).toBe(0);
    expect(maturatoCanone(periodi, d('2027-12-31'))).toBe(450000);
  });

  it('avvisi', () => {
    const fine = d('2027-02-28');
    expect(avvisi({ modalita: 'corpo', avanzamentoIl: d('2027-01-10'), avanzamentoVecchioGiorni: 31 }, fine)).toEqual(['Avanzamento fermo dal 10/01/2027']);
    expect(avvisi({ modalita: 'corpo', avanzamentoIl: d('2027-02-10'), avanzamentoVecchioGiorni: 31 }, fine)).toEqual([]);
    expect(avvisi({ modalita: 'corpo', avanzamentoIl: null, avanzamentoVecchioGiorni: 31 }, fine)).toEqual(['Avanzamento del progetto mai aggiornato']);
    expect(avvisi({ modalita: 'consuntivo', ruoliSenzaTariffa: ['Tester'], giornate: 25, tettoGiornate: 20, maturatoCentesimi: 1000000, tettoCentesimi: 900000 }, fine)).toEqual([
      'Tester: giornate senza tariffa di vendita, non valorizzate',
      'Superato il tetto di 20 giornate (25)',
      'Superato il tetto di 9.000,00 € (10.000,00 €)',
    ]);
    expect(avvisi({ modalita: 'pacchetto', pacchetto: maturatoPacchetto(1000000, 20, 17), sogliaPacchettoPercento: 80 }, fine)).toEqual(['Pacchetto consumato al 85%']);
    expect(avvisi({ modalita: 'pacchetto', pacchetto: maturatoPacchetto(1000000, 20, 21), sogliaPacchettoPercento: 80, oreCondivise: true }, fine)).toEqual([
      '1 giornate oltre il pacchetto: non si fatturano da sole (aggiungi un pacchetto o un accordo a consuntivo)',
      'Le ore del progetto contano per più accordi: indica le attività di ciascuno',
    ]);
  });
});
