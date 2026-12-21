import { Component, computed, input } from '@angular/core';
import { infoDaPercorso } from './tipi';

/**
 * Pagina iniziale di una delle quattro sezioni delle richieste (fase 7, H0). Il tipo arriva dai dati della rotta
 * (percorso cr, re, bf o as). Elenco, registrazione e pagina della richiesta arrivano con il blocco H1.
 */
@Component({
  selector: 'app-richieste-inizio',
  template: `
    <h1>{{ info().nome }}</h1>
    <p class="sottotitolo">{{ info().descrizione }}</p>
    <p class="numero">Numerazione: <strong>{{ info().prefisso }}-AAAA-NNNN</strong>, progressiva per anno.</p>
    <div class="avviso">
      <strong>In preparazione</strong>
      <span>L'elenco delle richieste e la registrazione arrivano con il prossimo rilascio della fase 7.</span>
    </div>
  `,
  styles: `
    .sottotitolo { color: #5a6478; max-width: 720px; }
    .numero { color: #5a6478; }
    .avviso {
      display: grid;
      gap: 0.25rem;
      max-width: 720px;
      padding: 0.75rem 1rem;
      border: 1px solid #d5dbe7;
      border-radius: 8px;
      background: #fff;
      span { color: #5a6478; }
    }
  `,
})
export class RichiesteInizio {
  /** Dai dati della rotta (withComponentInputBinding). */
  readonly percorso = input<string>();
  protected readonly info = computed(() => infoDaPercorso(this.percorso()));
}
