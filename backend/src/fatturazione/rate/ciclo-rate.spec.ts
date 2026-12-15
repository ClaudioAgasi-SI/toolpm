import mongoose from 'mongoose';
import { csv } from '../../consuntivazione/report/esporta.js';
import {
  azioni,
  dataRiferimento,
  esportazioneRate,
  importoFatturato,
  leggiFattura,
  leggiFatturaMultipla,
  leggiFiltriRate,
  maturaPerData,
  meseDi,
} from './ciclo-rate.js';

const d = (s: string) => new Date(`${s}T00:00:00.000Z`);
const oggi = new Date('2027-03-10T15:00:00Z');

describe('ciclo delle rate (fase 6, G3)', () => {
  it('riferimenti della fattura: data mai futura, numero obbligatorio', () => {
    expect(leggiFattura({ data: '2027-03-10', numero: ' FT/2027/41 ' }, oggi)).toEqual({ data: d('2027-03-10'), numero: 'FT/2027/41', importoCentesimi: null, nota: null });
    expect(() => leggiFattura({ data: '2027-03-11', numero: 'X' }, oggi)).toThrow(/futura/);
    expect(() => leggiFattura({ data: '2027-03-01' }, oggi)).toThrow(/numero/);
    expect(() => leggiFattura({ numero: 'X' }, oggi)).toThrow(/data/);
    expect(() => leggiFattura({ data: '2027-03-01', numero: 'X', importoCentesimi: -1 }, oggi)).toThrow(/importoCentesimi/);
  });

  it('importo fatturato diverso solo con una nota', () => {
    expect(importoFatturato(900000, { importoCentesimi: null, nota: null })).toBe(900000);
    expect(importoFatturato(900000, { importoCentesimi: 900000, nota: null })).toBe(900000);
    expect(() => importoFatturato(900000, { importoCentesimi: 850000, nota: null })).toThrow(/nota/);
    expect(importoFatturato(900000, { importoCentesimi: 850000, nota: 'Sconto concordato' })).toBe(850000);
  });

  it('più rate su una fattura', () => {
    const a = new mongoose.Types.ObjectId();
    const b = new mongoose.Types.ObjectId();
    const r = leggiFatturaMultipla({ rate: [{ id: String(a), versione: 2 }, { id: String(b), versione: 1 }], data: '2027-03-01', numero: 'FT/12' }, oggi);
    expect(r.rate).toEqual([{ id: a, versione: 2 }, { id: b, versione: 1 }]);
    expect(r.fattura).toMatchObject({ numero: 'FT/12', importoCentesimi: null });
    expect(() => leggiFatturaMultipla({ rate: [], data: '2027-03-01', numero: 'X' }, oggi)).toThrow(/almeno una/);
    expect(() => leggiFatturaMultipla({ rate: [{ id: String(a), versione: 1 }, { id: String(a), versione: 1 }], data: '2027-03-01', numero: 'X' }, oggi)).toThrow(/due volte/);
    expect(() => leggiFatturaMultipla({ rate: [{ id: String(a) }], data: '2027-03-01', numero: 'X' }, oggi)).toThrow(/versione/);
  });

  it('maturano per data le previste a data e dei canoni, oggi compreso', () => {
    expect(maturaPerData({ stato: 'prevista', condizione: 'data', dataPrevista: d('2027-03-10') }, oggi)).toBe(true);
    expect(maturaPerData({ stato: 'prevista', condizione: 'canone', dataPrevista: d('2027-03-01') }, oggi)).toBe(true);
    expect(maturaPerData({ stato: 'prevista', condizione: 'data', dataPrevista: d('2027-03-11') }, oggi)).toBe(false);
    expect(maturaPerData({ stato: 'prevista', condizione: 'viaLibera', dataPrevista: d('2027-03-01') }, oggi)).toBe(false);
    expect(maturaPerData({ stato: 'prevista', condizione: 'milestone', dataPrevista: d('2027-03-01') }, oggi)).toBe(false);
    expect(maturaPerData({ stato: 'daFatturare', condizione: 'data', dataPrevista: d('2027-03-01') }, oggi)).toBe(false);
    expect(maturaPerData({ stato: 'prevista', condizione: 'data', dataPrevista: null }, oggi)).toBe(false);
  });

  it('filtri dell\'elenco', () => {
    expect(leggiFiltriRate({})).toEqual({ stato: 'daFatturare', mese: null, clienteId: null, centroCostoId: null, modalita: null, testo: null });
    expect(leggiFiltriRate({ stato: 'tutte', mese: '2027-03', modalita: 'canone', testo: ' port ' })).toMatchObject({ stato: 'tutte', mese: '2027-03', modalita: 'canone', testo: 'port' });
    expect(() => leggiFiltriRate({ stato: 'pagata' })).toThrow(/stato/);
    expect(() => leggiFiltriRate({ mese: '2027-13' })).toThrow(/AAAA-MM/);
    expect(() => leggiFiltriRate({ modalita: 'baratto' })).toThrow(/modalita/);
    expect(() => leggiFiltriRate({ cliente: 'x' })).toThrow(/cliente/);
  });

  it('data di riferimento: fattura, data prevista, via libera', () => {
    expect(dataRiferimento({ stato: 'fatturata', dataPrevista: d('2027-01-15'), fattura: { data: d('2027-02-02') } })).toEqual(d('2027-02-02'));
    expect(dataRiferimento({ stato: 'daFatturare', dataPrevista: d('2027-01-15') })).toEqual(d('2027-01-15'));
    expect(dataRiferimento({ stato: 'daFatturare', dataPrevista: null, pronta: { il: d('2027-03-05') } })).toEqual(d('2027-03-05'));
    expect(meseDi(d('2027-03-05'))).toBe('2027-03');
    expect(meseDi(null)).toBeNull();
  });

  it('file dell\'elenco con il totale', () => {
    const e = esportazioneRate(
      [
        { progetto: 'PORT', cliente: 'Acme', accordo: 'Sviluppo', modalita: 'corpo', numero: 1, descrizione: 'Firma', condizione: 'A una data', dataPrevista: d('2027-01-15'), prontaIl: d('2027-01-15'), stato: 'fatturata', importoCentesimi: 900000, fatturaNumero: 'FT/1', fatturaData: d('2027-01-20'), fatturaImportoCentesimi: 900000 },
        { progetto: 'PORT', cliente: 'Acme', accordo: 'Assistenza', modalita: 'canone', numero: 3, descrizione: '', condizione: 'Periodo del canone', dataPrevista: d('2027-03-01'), prontaIl: d('2027-03-01'), stato: 'daFatturare', importoCentesimi: 150000, fatturaNumero: null, fatturaData: null, fatturaImportoCentesimi: null },
      ],
      ['Stato: tutte'],
    );
    expect(e.fogli[0].totale).toEqual(['Totale', null, null, null, null, null, null, null, null, null, 10500, null, null, 9000]);
    const testo = csv(e).toString('utf8');
    expect(testo).toContain('Da fatturare');
    expect(testo).toContain('FT/1');
  });
});

describe('azioni sulla rata', () => {
  const pm = { gestisce: true, segnaFatturato: true, annullaRata: true };
  const controller = { gestisce: false, segnaFatturato: true, annullaRata: true };
  it('per stato e permessi', () => {
    expect(azioni({ stato: 'prevista' }, pm)).toEqual({ viaLibera: true, fattura: false, storno: false, togli: true });
    expect(azioni({ stato: 'prevista' }, controller)).toEqual({ viaLibera: false, fattura: false, storno: false, togli: true });
    expect(azioni({ stato: 'daFatturare' }, controller)).toEqual({ viaLibera: false, fattura: true, storno: false, togli: true });
    expect(azioni({ stato: 'fatturata' }, pm)).toEqual({ viaLibera: false, fattura: false, storno: true, togli: false });
    expect(azioni({ stato: 'annullata' }, pm)).toEqual({ viaLibera: false, fattura: false, storno: false, togli: false });
  });
});
