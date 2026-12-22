import { datiDaModulo, STATI_DEL_TIPO, statiDeiTipi } from './modelli';

describe('richieste: modulo', () => {
  const base = {
    titolo: ' Totale errato ',
    descrizione: '  ',
    priorita: 'alta' as const,
    origine: 'mail' as const,
    richiedenteNome: '',
    richiedenteContatto: '',
    ricevutaIl: '2027-01-08',
    desiderataIl: '',
    link: [
      { url: ' https://x.it ', descrizione: '' },
      { url: '', descrizione: 'senza indirizzo' },
    ],
  };

  it('pulisce testi, richiedente e link vuoti', () => {
    expect(datiDaModulo(base)).toEqual({
      titolo: 'Totale errato',
      descrizione: null,
      priorita: 'alta',
      origine: 'mail',
      richiedente: null,
      ricevutaIl: '2027-01-08',
      desiderataIl: null,
      link: [{ url: 'https://x.it', descrizione: null }],
    });
    expect(datiDaModulo({ ...base, richiedenteContatto: 'a@b.it' }).richiedente).toEqual({ nome: null, contatto: 'a@b.it' });
  });

  it('solo la change request passa da stima e preventivo; solo l\'assistenza attende il cliente', () => {
    expect(STATI_DEL_TIPO.cr).toContain('preventivoInviato');
    expect(STATI_DEL_TIPO.bugFixing).not.toContain('inStima');
    expect(STATI_DEL_TIPO.assistenza).toContain('inAttesaCliente');
    expect(STATI_DEL_TIPO.evolutiva).not.toContain('inAttesaCliente');
  });

  it('contatori dell\'elenco unico: gli stati dei tipi scelti', () => {
    expect(statiDeiTipi(['bugFixing'])).toEqual(['nuova', 'inLavorazione', 'risolta', 'chiusa', 'annullata']);
    expect(statiDeiTipi(['bugFixing', 'assistenza'])).toContain('inAttesaCliente');
    expect(statiDeiTipi([])).toHaveLength(11);
  });
});
