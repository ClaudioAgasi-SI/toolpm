import mongoose from 'mongoose';
import {
  accordoDaOfferta,
  aggiungiMesi,
  allineaCanone,
  controlliConferma,
  importiRate,
  leggiPiano,
  periodiCanone,
  type RataDoc,
  totaleRate,
} from './piano.js';

const d = (s: string) => new Date(`${s}T00:00:00.000Z`);
const id = () => new mongoose.Types.ObjectId();
const iso = (x: Date) => x.toISOString().slice(0, 10);

describe('piano di fatturazione (fase 6, G2)', () => {
  describe('lettura', () => {
    it('accordo a corpo con rate in percentuale e in importo, condizioni e milestone', () => {
      const m = String(id());
      const { versione, accordi } = leggiPiano({
        versione: 0,
        accordi: [
          {
            modalita: 'corpo',
            nome: 'Sviluppo',
            valoreCentesimi: 3000000,
            rate: [
              { descrizione: 'Firma', percentuale: 30, dataPrevista: '2027-01-15' },
              { importoCentesimi: 1200000, condizione: 'viaLibera' },
              { percentuale: 30, condizione: 'milestone', milestoneId: m, dataPrevista: '2027-03-31' },
            ],
          },
        ],
      });
      expect(versione).toBe(0);
      const [a] = accordi;
      expect(a).toMatchObject({ modalita: 'corpo', nome: 'Sviluppo', valoreCentesimi: 3000000, esistente: false, canone: null, scontoPercento: 0 });
      expect(a.rate.map((r) => [r.condizione, r.percentuale, r.importoCentesimi, r.dataPrevista && iso(r.dataPrevista), r.milestoneId && String(r.milestoneId)])).toEqual([
        ['data', 30, null, '2027-01-15', null],
        ['viaLibera', null, 1200000, null, null],
        ['milestone', 30, null, '2027-03-31', m],
      ]);
    });

    it('rifiuta dati incompleti o incoerenti', () => {
      const piano = (accordo: object) => () => leggiPiano({ versione: 1, accordi: [accordo] });
      expect(piano({ modalita: 'corpo', nome: 'X' })).toThrow(/valoreCentesimi/);
      expect(piano({ modalita: 'baratto', nome: 'X' })).toThrow(/modalita/);
      expect(piano({ modalita: 'corpo', nome: 'X', valoreCentesimi: 100, rate: [{ dataPrevista: '2027-01-01' }] })).toThrow(/percentuale o l'importo/);
      expect(piano({ modalita: 'corpo', nome: 'X', valoreCentesimi: 100, rate: [{ percentuale: 50, importoCentesimi: 50, dataPrevista: '2027-01-01' }] })).toThrow(/non entrambi/);
      expect(piano({ modalita: 'corpo', nome: 'X', valoreCentesimi: 100, rate: [{ percentuale: 50 }] })).toThrow(/dataPrevista/);
      expect(piano({ modalita: 'corpo', nome: 'X', valoreCentesimi: 100, rate: [{ percentuale: 50, condizione: 'milestone' }] })).toThrow(/milestoneId/);
      // Le condizioni automatiche non si scrivono a mano; "sal" sì, dal G5 (al SAL approvato che sceglie la rata).
      expect(piano({ modalita: 'corpo', nome: 'X', valoreCentesimi: 100, rate: [{ percentuale: 50, condizione: 'canone' }] })).toThrow(/condizione/);
      expect(piano({ modalita: 'corpo', nome: 'X', valoreCentesimi: 100, rate: [{ percentuale: 50, condizione: 'sal' }] })).not.toThrow();
      expect(piano({ modalita: 'pacchetto', nome: 'X', valoreCentesimi: 100 })).toThrow(/giornateAcquistate/);
      expect(piano({ modalita: 'pacchetto', nome: 'X', valoreCentesimi: 100, giornateAcquistate: 10.3 })).toThrow(/mezze giornate/);
      expect(piano({ modalita: 'canone', nome: 'X', canone: { importoCentesimi: 100, periodicita: 'mensile' } })).toThrow(/dal/);
      expect(piano({ modalita: 'canone', nome: 'X', dal: '2027-01-01', canone: { importoCentesimi: 100, periodicita: 'settimanale' } })).toThrow(/periodicita/);
      expect(piano({ modalita: 'canone', nome: 'X', dal: '2027-01-01', al: '2026-12-01', canone: { importoCentesimi: 100, periodicita: 'mensile' } })).toThrow(/precedere/);
      expect(piano({ modalita: 'canone', nome: 'X', dal: '2027-01-01', canone: { importoCentesimi: 100, periodicita: 'mensile' }, rate: [{ percentuale: 100, dataPrevista: '2027-01-01' }] })).toThrow(/da sole/);
      expect(piano({ modalita: 'consuntivo', nome: 'X', rate: [{ percentuale: 100, dataPrevista: '2027-01-01' }] })).toThrow(/chiusura del mese/);
      const r = String(id());
      expect(piano({ modalita: 'consuntivo', nome: 'X', tariffe: [{ ruoloId: r, centesimiGiorno: 38000 }, { ruoloId: r, centesimiGiorno: 1 }] })).toThrow(/due volte/);
      const a = String(id());
      expect(() => leggiPiano({ versione: 1, accordi: [{ _id: a, modalita: 'consuntivo', nome: 'A' }, { _id: a, modalita: 'consuntivo', nome: 'B' }] })).toThrow(/due volte/);
      expect(() => leggiPiano({ accordi: [] })).toThrow(/versione/);
    });

    it('canone: anticipato per default; accordo esistente riconosciuto dall\'_id', () => {
      const a = String(id());
      const [x] = leggiPiano({ versione: 2, accordi: [{ _id: a, modalita: 'canone', nome: 'Assistenza', dal: '2027-01-01', canone: { importoCentesimi: 150000, periodicita: 'trimestrale' } }] }).accordi;
      expect(x).toMatchObject({ esistente: true, canone: { importoCentesimi: 150000, periodicita: 'trimestrale', anticipato: true }, valoreCentesimi: null });
      expect(String(x._id)).toBe(a);
    });
  });

  describe('importi delle rate', () => {
    it('percentuali al centesimo, con la differenza di arrotondamento sull\'ultima', () => {
      const p = (percentuale: number) => ({ percentuale, importoCentesimi: null });
      expect(importiRate(3000000, [p(30), p(40), p(30)])).toEqual([900000, 1200000, 900000]);
      expect(importiRate(100000, [p(33.33), p(33.33), p(33.34)])).toEqual([33330, 33330, 33340]);
      expect(importiRate(1000, [p(33.333), p(33.333), p(33.334)])).toEqual([333, 333, 334]);
      // Senza il 100% non si aggiusta: il controllo di conferma segnalerà la differenza.
      expect(importiRate(1000, [p(33.333), p(33.333)])).toEqual([333, 333]);
      expect(importiRate(3000000, [p(30), { percentuale: null, importoCentesimi: 2100000 }])).toEqual([900000, 2100000]);
    });
  });

  describe('controlli per la conferma', () => {
    const accordo = (modalita: 'corpo' | 'consuntivo' | 'pacchetto' | 'canone', valore: number | null = 3000000) => ({
      _id: id(),
      modalita,
      nome: modalita === 'corpo' ? 'Sviluppo' : 'Altro',
      valoreCentesimi: valore,
      dal: null,
      al: null,
      tariffe: [],
      scontoPercento: 0,
      attivitaIds: [],
      giornateAcquistate: null,
      tettoGiornate: null,
      tettoCentesimi: null,
      canone: null,
      note: null,
    });
    const rata = (accordoId: mongoose.Types.ObjectId, importoCentesimi: number, stato: RataDoc['stato'] = 'prevista'): RataDoc => ({
      _id: id(),
      accordoId,
      numero: 1,
      importoCentesimi,
      condizione: 'data',
      stato,
    });

    it('le rate devono fare il valore; le annullate non contano', () => {
      const a = accordo('corpo');
      expect(controlliConferma([], [])).toEqual(['Il piano non ha accordi']);
      expect(controlliConferma([a], [])).toEqual(['Sviluppo: mancano le rate']);
      expect(controlliConferma([a], [rata(a._id, 900000), rata(a._id, 1200000)])).toEqual(['Sviluppo: le rate fanno 21.000,00 € su un valore di 30.000,00 €']);
      expect(controlliConferma([a], [rata(a._id, 900000), rata(a._id, 1200000), rata(a._id, 900000)])).toEqual([]);
      expect(controlliConferma([a], [rata(a._id, 900000), rata(a._id, 2100000), rata(a._id, 500000, 'annullata')])).toEqual([]);
      expect(totaleRate([rata(a._id, 1, 'fatturata'), rata(a._id, 2, 'annullata')])).toBe(1);
    });

    it('consuntivo senza tariffe; canone sempre a posto', () => {
      expect(controlliConferma([accordo('consuntivo', null)], [])).toEqual(['Altro: mancano le tariffe di vendita dei ruoli']);
      expect(controlliConferma([accordo('canone', null)], [])).toEqual([]);
    });
  });

  describe('canoni (decisione 7)', () => {
    const canone = (periodicita: 'mensile' | 'trimestrale' | 'annuale', dal: string, al: string | null = null, anticipato = true) => ({
      dal: d(dal),
      al: al ? d(al) : null,
      canone: { importoCentesimi: 150000, periodicita, anticipato },
    });

    it('aggiunge mesi tenendo l\'ultimo giorno del mese', () => {
      expect(iso(aggiungiMesi(d('2027-01-31'), 1))).toBe('2027-02-28');
      expect(iso(aggiungiMesi(d('2028-01-31'), 1))).toBe('2028-02-29');
      expect(iso(aggiungiMesi(d('2027-11-15'), 3))).toBe('2028-02-15');
    });

    it('periodi mensili anticipati fino al limite, numerati dal primo', () => {
      const p = periodiCanone(canone('mensile', '2027-01-01'), d('2027-12-14'));
      expect(p).toHaveLength(12);
      expect(p[0]).toMatchObject({ numero: 1, importoCentesimi: 150000 });
      expect([iso(p[0].dal), iso(p[0].al), iso(p[0].dataPrevista)]).toEqual(['2027-01-01', '2027-01-31', '2027-01-01']);
      expect([iso(p[11].dal), iso(p[11].al)]).toEqual(['2027-12-01', '2027-12-31']);
    });

    it('posticipato: rata a fine periodo; fine del canone a metà periodo in proporzione', () => {
      const p = periodiCanone(canone('trimestrale', '2027-01-01', '2027-05-15', false), d('2028-01-01'));
      expect(p.map((x) => [x.numero, iso(x.dal), iso(x.al), iso(x.dataPrevista), x.importoCentesimi])).toEqual([
        [1, '2027-01-01', '2027-03-31', '2027-03-31', 150000],
        // 1 aprile – 15 maggio: 45 giorni su 91 del trimestre.
        [2, '2027-04-01', '2027-05-15', '2027-05-15', Math.round((150000 * 45) / 91)],
      ]);
      expect(periodiCanone({ dal: null, al: null, canone: null }, d('2028-01-01'))).toEqual([]);
    });

    it('allinea le rate: crea, aggiorna e toglie solo le previste', () => {
      const accordoId = id();
      const periodi = periodiCanone(canone('mensile', '2027-01-01'), d('2027-03-10'));
      expect(periodi).toHaveLength(3);
      const r = (numero: number, stato: RataDoc['stato'], importoCentesimi = 150000): RataDoc => {
        const p = periodiCanone(canone('mensile', '2027-01-01'), d('2028-01-01'))[numero - 1];
        return { _id: id(), accordoId, numero, importoCentesimi, condizione: 'canone', dataPrevista: p.dataPrevista, periodo: { dal: p.dal, al: p.al }, stato };
      };
      const esistenti = [r(1, 'fatturata', 999), r(2, 'prevista', 100000), r(4, 'prevista'), r(5, 'annullata')];
      const ops = allineaCanone(esistenti, periodi);
      expect(ops.crea.map((p) => p.numero)).toEqual([3]);
      expect(ops.aggiorna.map((x) => [String(x._id), x.periodo.importoCentesimi])).toEqual([[String(esistenti[1]._id), 150000]]);
      expect(ops.elimina.map(String)).toEqual([String(esistenti[2]._id)]);
      expect(allineaCanone([r(1, 'prevista'), r(2, 'prevista'), r(3, 'prevista')], periodi)).toEqual({ crea: [], aggiorna: [], elimina: [] });
    });
  });

  describe('piano dall\'offerta vinta (RF-02)', () => {
    const ruolo = id();
    const offerta = (tipo: 'corpo' | 'consuntivo' | 'pacchetto') => ({
      numero: 'OFF-2026-0002',
      tipo,
      scontoPercento: 5,
      prezzoCentesimi: 3000000,
      giorniConContingenza: 77,
      tariffe: [
        { ruoloId: ruolo, venditaCentesimiGiorno: 40000 },
        { ruoloId: id(), venditaCentesimiGiorno: null },
      ],
    });
    const oggi = new Date('2027-01-10T09:00:00Z');

    it('a corpo: una rata unica del 100% a fine lavori', () => {
      const a = accordoDaOfferta(offerta('corpo'), oggi);
      expect(a).toMatchObject({ modalita: 'corpo', nome: 'Offerta OFF-2026-0002', valoreCentesimi: 3000000, tariffe: [] });
      expect(a.rate).toEqual([expect.objectContaining({ descrizione: 'A fine lavori', percentuale: 100, condizione: 'viaLibera', dataPrevista: null })]);
    });

    it('a consuntivo: tariffe scontate e tetto di giornate; a pacchetto: giornate e rata alla firma', () => {
      const c = accordoDaOfferta(offerta('consuntivo'), oggi);
      expect(c).toMatchObject({ modalita: 'consuntivo', tettoGiornate: 77, rate: [], tariffe: [{ ruoloId: ruolo, centesimiGiorno: 38000 }] });
      const p = accordoDaOfferta(offerta('pacchetto'), oggi);
      expect(p).toMatchObject({ modalita: 'pacchetto', giornateAcquistate: 77, valoreCentesimi: 3000000 });
      expect(p.rate).toEqual([expect.objectContaining({ descrizione: 'Alla firma', percentuale: 100, condizione: 'data', dataPrevista: d('2027-01-10') })]);
    });
  });
});
