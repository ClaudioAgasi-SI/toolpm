import { azioniPossibili, controlliInvio, fineValidita, fotografiaTariffe, leggiEsito, notaApprovazione, scaduta } from './ciclo.js';
import { calcolaStima } from './calcoli.js';
import type { Soggetto } from '../permessi/regole.js';

const persona = (id: string, abilitazione: Soggetto['abilitazione'], ruoli: Soggetto['ruoli'] = ['risorsa']): Soggetto => ({ id, abilitazione, ruoli });
const COMM = persona('cora', null, ['risorsa', 'commerciale']);
const SARA = persona('sara', 'PMSenior');
const ADA = persona('ada', 'PMSenior');
const TITO = persona('tito', 'TL');
const CARLO = persona('carlo', null, ['risorsa', 'controller']);
const offerta = (stato: string) => ({ stato, responsabile: { utenteId: 'cora' }, stimatori: ['tito'] }) as Parameters<typeof azioniPossibili>[1];

describe('ciclo di vita: azioni possibili (F3)', () => {
  it('bozza: il responsabile (o un PMSenior) la manda in approvazione o la ritira; lo stimatore no', () => {
    expect(azioniPossibili(COMM, offerta('bozza'), { stato: 'bozza' })).toEqual(['inviaInApprovazione', 'ritira']);
    expect(azioniPossibili(SARA, offerta('bozza'), { stato: 'bozza' })).toEqual(['inviaInApprovazione', 'ritira']);
    expect(azioniPossibili(TITO, offerta('bozza'), { stato: 'bozza' })).toEqual([]);
    expect(azioniPossibili(CARLO, offerta('bozza'), { stato: 'bozza' })).toEqual([]);
  });

  it('in approvazione: approva o respinge un PMSenior, anche se l\'ha preparata lui', () => {
    const rev = { stato: 'inApprovazione' as const, preparataDa: 'sara' };
    expect(azioniPossibili(ADA, offerta('inApprovazione'), rev)).toEqual(['approva', 'respingi', 'ritira']);
    expect(azioniPossibili(SARA, offerta('inApprovazione'), rev)).toEqual(['approva', 'respingi', 'ritira']);
    expect(azioniPossibili(COMM, offerta('inApprovazione'), rev)).toEqual(['ritira']);
    expect(notaApprovazione(SARA, offerta('inApprovazione'), rev)).toBeNull();
    expect(notaApprovazione(COMM, offerta('inApprovazione'), rev)).toMatch(/In attesa/);
    expect(notaApprovazione(ADA, offerta('inApprovazione'), rev)).toBeNull();
  });

  it('approvata, inviata, chiusa', () => {
    expect(azioniPossibili(COMM, offerta('approvata'), { stato: 'approvata' })).toEqual(['segnaInviata', 'ritira']);
    expect(azioniPossibili(COMM, offerta('inviata'), { stato: 'inviata' })).toEqual(['nuovaRevisione', 'vinta', 'persa', 'ritira']);
    for (const s of ['persa', 'ritirata']) expect(azioniPossibili(SARA, offerta(s), { stato: 'inviata' })).toEqual([]);
    // Vinta: si crea il progetto una volta sola, dal responsabile o da un PMSenior.
    expect(azioniPossibili(COMM, offerta('vinta'), { stato: 'inviata' })).toEqual(['creaProgetto']);
    expect(azioniPossibili(TITO, offerta('vinta'), { stato: 'inviata' })).toEqual([]);
    expect(azioniPossibili(SARA, { ...offerta('vinta'), progettoId: 'p1' }, { stato: 'inviata' })).toEqual([]);
  });
});

describe('ciclo di vita: controlli per l\'invio in approvazione (F3)', () => {
  const nome = (id: string) => id.toUpperCase();
  const stima = (tipo: 'corpo' | 'consuntivo', costo: number | null, vendita: number | null, giorni = 10) =>
    calcolaStima({ tipo, gruppi: [{ nome: 'A', voci: [{ ruoloId: 'pm', giorni }] }], contingenzaPercento: 0, scontoPercento: 0, oreGiorno: 8, tariffe: new Map([['pm', { costoCentesimiOra: costo, venditaCentesimiGiorno: vendita }]]) });

  it('a consuntivo servono tariffe di costo e di vendita', () => {
    expect(controlliInvio('consuntivo', stima('consuntivo', 4500, 60000), null, nome)).toEqual([]);
    expect(controlliInvio('consuntivo', stima('consuntivo', null, 60000), null, nome)).toEqual(['Manca la tariffa di costo per: PM.']);
    expect(controlliInvio('consuntivo', stima('consuntivo', 4500, null), null, nome)).toEqual(['Manca la tariffa di vendita per: PM.']);
  });

  it('a corpo servono il costo e il prezzo deciso, non la vendita', () => {
    expect(controlliInvio('corpo', stima('corpo', 4500, null), 500000, nome)).toEqual([]);
    expect(controlliInvio('corpo', stima('corpo', 4500, 60000), null, nome)).toEqual(['Manca il prezzo a corpo.']);
  });

  it('una stima vuota non parte', () => {
    expect(controlliInvio('consuntivo', stima('consuntivo', 4500, 60000, 0), null, nome)[0]).toMatch(/vuota/);
  });

  it('fotografa le tariffe dei ruoli con la provenienza della vendita', () => {
    const PM = '6740a1c2e1f0a1b2c3d4e201';
    const t = calcolaStima({ tipo: 'consuntivo', gruppi: [{ nome: 'A', voci: [{ ruoloId: PM, giorni: 10 }] }], contingenzaPercento: 0, scontoPercento: 0, oreGiorno: 8, tariffe: new Map([[PM, { costoCentesimiOra: 4500, venditaCentesimiGiorno: 60000 }]]) });
    const f = fotografiaTariffe(t, new Map([[PM, { fonteVendita: 'standard' as const }]]));
    expect(String(f[0].ruoloId)).toBe(PM);
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ costoCentesimiGiorno: 36000, venditaCentesimiGiorno: 60000, fonteVendita: 'standard' });
  });
});

describe('ciclo di vita: validità ed esito (F3)', () => {
  const d = (s: string) => new Date(`${s}T00:00:00Z`);
  it('la validità conta il giorno dell\'invio; dopo l\'ultimo giorno l\'offerta inviata è scaduta', () => {
    const o = { stato: 'inviata' as const, inviataIl: d('2026-11-01'), validitaGiorni: 30 };
    expect(fineValidita(o)).toEqual(d('2026-11-30'));
    expect(scaduta(o, d('2026-11-30'))).toBe(false);
    expect(scaduta(o, d('2026-12-01'))).toBe(true);
    expect(scaduta({ ...o, stato: 'vinta' }, d('2026-12-01'))).toBe(false);
  });

  it('persa con un motivo dell\'elenco; vinta e persa solo dopo l\'invio; ritirata solo se aperta', () => {
    const motivi = ['Prezzo', 'Tempi'];
    expect(leggiEsito({ stato: 'persa', motivo: 'Prezzo', nota: ' troppo cara ' }, 'inviata', motivi)).toEqual({ stato: 'persa', motivo: 'Prezzo', nota: 'troppo cara' });
    expect(() => leggiEsito({ stato: 'persa', motivo: 'Boh' }, 'inviata', motivi)).toThrow(/motivo/);
    expect(() => leggiEsito({ stato: 'vinta' }, 'approvata', motivi)).toThrow(/dopo l'invio/);
    expect(leggiEsito({ stato: 'ritirata' }, 'bozza', motivi).stato).toBe('ritirata');
    expect(() => leggiEsito({ stato: 'ritirata' }, 'persa', motivi)).toThrow(/aperta/);
    expect(() => leggiEsito({ stato: 'altro' }, 'inviata', motivi)).toThrow(/stato/);
  });
});
