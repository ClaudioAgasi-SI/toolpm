import { ForbiddenException } from '@nestjs/common';
import mongoose from 'mongoose';
import { documentoPreventivo, leggiModificheStima, problemiPreventivo, serveApprovazione, stimaVuota, tariffeFotografate, totaliStima } from './preventivo.js';

const SVIL = String(new mongoose.Types.ObjectId());
const RUOLI = new Set([SVIL]);
const tariffe = new Map([[SVIL, { costoCentesimiOra: 3000, venditaCentesimiGiorno: 45000 }]]);
const conGruppi = (giorni: number) => ({ ...stimaVuota(), gruppi: leggiModificheStima({ versione: 1, gruppi: [{ nome: 'Sviluppo', voci: [{ ruoloId: SVIL, giorni }] }] }, RUOLI, { completa: false, vedeEuro: false }).gruppi! });

describe('preventivo delle CR (H3)', () => {
  it('totali a corpo: listino meno sconto, oppure il prezzo deciso', () => {
    const s = { ...conGruppi(10), contingenzaPercento: 10 };
    expect(totaliStima(s, tariffe, 8)).toMatchObject({ giorniConContingenza: 11, costoCentesimi: 264000, prezzoCentesimi: 495000, marginePercento: 46.7 });
    expect(totaliStima({ ...s, prezzoACorpoCentesimi: 300000 }, tariffe, 8)).toMatchObject({ prezzoCentesimi: 300000, marginePercento: 12 });
    expect(totaliStima({ ...s, scontoPercento: 10 }, tariffe, 8).prezzoCentesimi).toBe(445500);
  });

  it('le tariffe fotografate ridanno gli stessi totali', () => {
    const s = conGruppi(3);
    const t = totaliStima(s, tariffe, 8);
    const foto = [{ ruoloId: new mongoose.Types.ObjectId(SVIL), costoCentesimiGiorno: 24000, venditaCentesimiGiorno: 45000, fonteVendita: 'standard' as const }];
    expect(totaliStima(s, tariffeFotografate(foto, 8), 8)).toEqual(t);
  });

  it('chi cambia cosa: giornate a chi gestisce, contingenza al PM, importi a chi li vede', () => {
    expect(() => leggiModificheStima({ versione: 1, contingenzaPercento: 10 }, RUOLI, { completa: false, vedeEuro: false })).toThrow(ForbiddenException);
    expect(() => leggiModificheStima({ versione: 1, scontoPercento: 5 }, RUOLI, { completa: true, vedeEuro: false })).toThrow(ForbiddenException);
    expect(leggiModificheStima({ versione: 2, scontoPercento: 5, prezzoACorpoCentesimi: null }, RUOLI, { completa: true, vedeEuro: true })).toEqual({ versione: 2, scontoPercento: 5, prezzoACorpoCentesimi: null });
  });

  it('problemi prima dell\'invio e approvazione sotto il margine minimo (decisione 5)', () => {
    const nome = () => 'SVIL';
    expect(problemiPreventivo(totaliStima(stimaVuota(), tariffe, 8), null, nome)[0]).toBe('La stima è vuota: servono giorni su almeno una voce.');
    const senzaVendita = totaliStima(conGruppi(2), new Map([[SVIL, { costoCentesimiOra: 3000, venditaCentesimiGiorno: null }]]), 8);
    expect(problemiPreventivo(senzaVendita, null, nome)[0]).toMatch(/tariffa di vendita per: SVIL/);
    expect(problemiPreventivo(senzaVendita, 100000, nome)).toEqual([]);
    const sotto = totaliStima({ ...conGruppi(10), prezzoACorpoCentesimi: 300000 }, tariffe, 8);
    expect(serveApprovazione(sotto, 25, false)).toBe(true);
    expect(serveApprovazione(sotto, 25, true)).toBe(false);
    expect(serveApprovazione(totaliStima(conGruppi(10), tariffe, 8), 25, false)).toBe(false);
  });

  it('il Word ha prezzo, giornate e condizioni, mai i costi', () => {
    const s = { ...conGruppi(10), condizioni: 'Consegna in 10 giorni.', numero: 2, inviataIl: new Date('2027-01-08T10:00:00Z') };
    const doc = documentoPreventivo({ numero: 'CR-2027-0001', titolo: 'Export', descrizione: null, progetto: 'PORT · Portale' }, 'Acme', s, totaliStima(s, tariffe, 8), 60, new Date());
    const testo = JSON.stringify(doc);
    expect(doc.titolo).toBe('Preventivo CR-2027-0001');
    expect(testo).toContain('4.500,00 €');
    expect(testo).toContain('Consegna in 10 giorni.');
    expect(testo).toContain('versione 2');
    expect(testo).toContain('08/01/2027');
    expect(testo).not.toContain('2.400');
  });
});
