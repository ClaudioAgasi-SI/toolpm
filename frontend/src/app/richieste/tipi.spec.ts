import { TIPI, infoDaPercorso, infoTipo, tipiDaQuery } from './tipi';

describe('tipi di richiesta (fase 7)', () => {
  it('ha i quattro tipi con prefissi e percorsi distinti', () => {
    expect(TIPI.map((t) => t.prefisso)).toEqual(['CR', 'RE', 'BF', 'AS']);
    expect(new Set(TIPI.map((t) => t.percorso)).size).toBe(4);
  });

  it('trova il tipo dal percorso, con la change request se manca', () => {
    expect(infoDaPercorso('bf').tipo).toBe('bugFixing');
    expect(infoDaPercorso('as').nome).toBe('Assistenza');
    expect(infoDaPercorso(undefined).tipo).toBe('cr');
  });

  it('legge i tipi dell\'elenco unico da ?tipo=', () => {
    expect(tipiDaQuery('bf,as,bugFixing,xx')).toEqual(['bugFixing', 'assistenza']);
    expect(tipiDaQuery(undefined)).toEqual([]);
    expect(infoTipo('evolutiva')?.prefisso).toBe('RE');
    expect(infoTipo('boh')).toBeUndefined();
  });
});
