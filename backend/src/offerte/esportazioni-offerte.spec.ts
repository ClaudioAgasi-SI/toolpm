import JSZip from 'jszip';
import { xlsx } from '../consuntivazione/report/esporta.js';
import { documentoOfferta, esportazioneElenco, esportazioneStima, importo, type OffertaPerEsportazione, type RevisionePerEsportazione } from './esportazioni-offerte.js';
import { word } from './word.js';

const offerta: OffertaPerEsportazione = {
  numero: 'OFF-2026-0001',
  titolo: 'Portale ordini',
  tipo: 'corpo',
  cliente: 'Portale S.r.l.',
  descrizione: 'Portale B2B per gli ordini.\nIntegrazione con il gestionale.',
  validitaGiorni: 60,
  inviataIl: new Date('2026-12-01T00:00:00Z'),
};
const nome = (id: string) => ({ pm: 'Project manager', svil: 'Sviluppatore' })[id] ?? id;
const conEuro: RevisionePerEsportazione = {
  numero: 1,
  stato: 'inviata',
  contingenzaPercento: 10,
  dataRiferimento: new Date('2026-11-30T00:00:00Z'),
  gruppi: [
    { nome: 'Analisi', voci: [{ ruoloId: 'pm', giorni: 2, descrizione: null }] },
    { nome: 'Sviluppo', voci: [{ ruoloId: 'svil', giorni: 20, descrizione: 'Backend' }] },
  ],
  condizioni: 'Pagamento a 60 giorni data fattura.',
  scontoPercento: 5,
  prezzoACorpoCentesimi: 1500000,
  totali: {
    giorni: 22,
    giorniConContingenza: 24.2,
    perGruppo: [
      { nome: 'Analisi', giorni: 2, giorniConContingenza: 2.2 },
      { nome: 'Sviluppo', giorni: 20, giorniConContingenza: 22 },
    ],
    perRuolo: [
      { ruoloId: 'pm', giorni: 2, giorniConContingenza: 2.2, costoCentesimiGiorno: 36000, costoCentesimi: 79200, venditaCentesimiGiorno: 60000, prezzoListinoCentesimi: 132000 },
      { ruoloId: 'svil', giorni: 20, giorniConContingenza: 22, costoCentesimiGiorno: 28000, costoCentesimi: 616000, venditaCentesimiGiorno: 48000, prezzoListinoCentesimi: 1056000 },
    ],
    costoCentesimi: 695200,
    prezzoListinoCentesimi: 1188000,
    prezzoCalcolatoCentesimi: 1128600,
    prezzoCentesimi: 1500000,
    margineCentesimi: 804800,
    marginePercento: 53.7,
  },
};
const soloGiorni: RevisionePerEsportazione = {
  ...conEuro,
  scontoPercento: undefined,
  prezzoACorpoCentesimi: undefined,
  totali: { giorni: 22, giorniConContingenza: 24.2, perGruppo: conEuro.totali.perGruppo, perRuolo: conEuro.totali.perRuolo.map((r) => ({ ruoloId: r.ruoloId, giorni: r.giorni, giorniConContingenza: r.giorniConContingenza })) },
};

describe('esportazioni delle offerte (F5)', () => {
  it('importi con il punto delle migliaia', () => {
    expect(importo(1500000)).toBe('15.000,00 €');
    expect(importo(48000)).toBe('480,00 €');
    expect(importo(123456789)).toBe('1.234.567,89 €');
  });

  it('elenco: prezzo e margine solo se chi scarica li vede', () => {
    const base = { numero: 'OFF-1', cliente: 'C', titolo: 'T', tipo: 'corpo', stato: 'inviata' as const, responsabile: 'R', creatoIl: null, scadenzaRisposta: null, inviataIl: null, fineValidita: null, scaduta: true, esito: '', giorniConContingenza: 5 };
    const conE = esportazioneElenco([{ ...base, prezzoCentesimi: 100000, marginePercento: 30 }], []);
    expect(conE.fogli[0].colonne.map((c) => c.titolo)).toContain('Prezzo');
    expect(conE.fogli[0].righe[0]).toContain(1000);
    expect(conE.fogli[0].righe[0][4]).toBe('Inviata (scaduta)');
    const senza = esportazioneElenco([base], []);
    expect(senza.fogli[0].colonne.map((c) => c.titolo)).not.toContain('Prezzo');
  });

  it('stima: con gli euro tre fogli con costi e margine; senza, solo giorni', async () => {
    const e = esportazioneStima(offerta, conEuro, nome);
    expect(e.fogli.map((f) => f.nome)).toEqual(['Stima', 'Per ruolo', 'Prezzo e margine']);
    expect(e.fogli[0].righe[1]).toEqual(['Sviluppo', 'Sviluppatore', 'Backend', 20, 22, 280, 6160, 480, 10560]);
    const s = esportazioneStima(offerta, soloGiorni, nome);
    expect(s.fogli.map((f) => f.nome)).toEqual(['Stima', 'Per ruolo']);
    expect(s.fogli[0].colonne.map((c) => c.titolo)).toEqual(['Gruppo', 'Ruolo', 'Descrizione', 'Giorni', 'Con contingenza']);
    // Il file Excel del TL non contiene importi.
    const zip = await JSZip.loadAsync(await xlsx(s));
    const testo = (await Promise.all(Object.values(zip.files).map((f) => f.async('string')))).join(' ');
    expect(testo).not.toMatch(/Costo|Vendita|Prezzo|Margine/);
  });

  it('documento d\'offerta: perimetro, giornate, prezzo e condizioni; mai costi né margini', async () => {
    const d = documentoOfferta(offerta, conEuro, nome, new Date('2026-12-09T00:00:00Z'));
    expect(d.intestazione).toEqual(['Spett.le Portale S.r.l.', 'Data: 01/12/2026', 'Oggetto: Portale ordini', 'Revisione 1']);
    expect(d.sezioni.map((s) => s.titolo)).toEqual(['Oggetto e perimetro', "Stima dell'impegno", 'Condizioni economiche', 'Condizioni', 'Validità']);
    expect(d.sezioni[0].paragrafi).toEqual(['Portale B2B per gli ordini.', 'Integrazione con il gestionale.']);
    expect(d.sezioni[1].tabella!.righe).toEqual([['Analisi', '2,2'], ['Sviluppo', '22']]);
    expect(d.sezioni[2].paragrafi[0]).toContain('15.000,00 €, IVA esclusa');
    // A consuntivo: tariffe di vendita scontate del 5% e importo stimato.
    const cons = documentoOfferta({ ...offerta, tipo: 'consuntivo' }, { ...conEuro, totali: { ...conEuro.totali, prezzoCentesimi: 1128600 } }, nome, new Date());
    expect(cons.sezioni[2].tabella!.righe).toEqual([['Project manager', '570,00 €', '2,2'], ['Sviluppatore', '456,00 €', '22']]);
    expect(cons.sezioni[2].dopo).toEqual(['Importo complessivo stimato: 11.286,00 €, IVA esclusa.']);
    // Nel file Word non c'è traccia di costi o margini.
    const zip = await JSZip.loadAsync(await word(d));
    const xml = await zip.file('word/document.xml')!.async('string');
    expect(xml).toContain('Offerta OFF-2026-0001');
    expect(xml).toContain('15.000,00 €');
    for (const vietato of ['osto', 'argine', '6.952,00', '8.048,00', '360,00', '280,00']) expect(xml).not.toContain(vietato);
  });
});
