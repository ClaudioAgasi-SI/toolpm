/** Stili comuni delle etichette di stato e priorità delle richieste (fase 7). */
export const STILE_ETICHETTE = `
  .stato-ric, .priorita { display: inline-block; padding: 1px 8px; border-radius: 10px; font-size: 0.8rem; white-space: nowrap; background: #f1f3f5; color: #495057; }
  .stato-ric[data-stato='inLavorazione'], .stato-ric[data-stato='inStima'], .stato-ric[data-stato='inApprovazione'] { background: #e7f5ff; color: #1864ab; }
  .stato-ric[data-stato='preventivoInviato'], .stato-ric[data-stato='inAttesaCliente'] { background: #fff9db; color: #8a6d00; }
  .stato-ric[data-stato='approvata'], .stato-ric[data-stato='risolta'] { background: #ebfbee; color: #2b8a3e; }
  .stato-ric[data-stato='rifiutata'], .stato-ric[data-stato='annullata'] { background: #f8f9fa; color: #868e96; }
  .priorita[data-priorita='bloccante'] { background: #fff5f5; color: #c92a2a; font-weight: 600; }
  .priorita[data-priorita='alta'] { background: #fff4e6; color: #d9480f; }
  .tipo-ric { display: inline-block; min-width: 2.2rem; text-align: center; padding: 1px 6px; border-radius: 6px; font-size: 0.75rem; font-weight: 600; }
  .tipo-ric[data-tipo='cr'] { background: #e7f1fd; color: #1864ab; }
  .tipo-ric[data-tipo='evolutiva'] { background: #ebfbee; color: #2b8a3e; }
  .tipo-ric[data-tipo='bugFixing'] { background: #fff4e6; color: #d9480f; }
  .tipo-ric[data-tipo='assistenza'] { background: #f3f0ff; color: #5f3dc4; }
`;
