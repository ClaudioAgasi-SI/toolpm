import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SessioneService } from '../core/sessione.service';

interface Voce {
  titolo: string;
  descrizione: string;
  percorso: string;
  /** Parametri dell'indirizzo (per esempio un filtro già scelto). */
  parametri?: Record<string, string>;
}

/**
 * Pagina iniziale della sezione Offerte e preventivi (fase 5): mostra a ciascuno le funzioni che lo riguardano.
 */
@Component({
  selector: 'app-offerte-inizio',
  imports: [RouterLink],
  template: `
    <h1>Offerte e preventivi</h1>
    <p class="sottotitolo">Stime, offerte ai clienti, approvazioni e pipeline commerciale. La guida è in <code>docs/offerte.md</code>.</p>
    <ul class="voci">
      @for (v of voci(); track v.titolo) {
        <li>
          <a [routerLink]="v.percorso" [queryParams]="v.parametri"><strong>{{ v.titolo }}</strong></a>
          <span>{{ v.descrizione }}</span>
        </li>
      }
    </ul>
  `,
  styles: `
    .sottotitolo { color: #5a6478; }
    .voci { list-style: none; padding: 0; display: grid; gap: 0.75rem; max-width: 720px; }
    .voci li {
      display: grid;
      gap: 0.25rem;
      padding: 0.75rem 1rem;
      border: 1px solid #d5dbe7;
      border-radius: 8px;
      background: #fff;
      span { color: #5a6478; }
    }
  `,
})
export class OfferteInizio {
  private readonly sessione = inject(SessioneService);

  protected readonly voci = computed<Voce[]>(() => {
    const voci: Voce[] = [];
    voci.push({
      titolo: 'Offerte',
      descrizione: this.sessione.puo('creareOfferte')
        ? 'Nuova offerta, stima per ruolo con costo, prezzo e margine, approvazione, invio, esito e progetto.'
        : this.sessione.puo('vedereListino')
          ? 'Tutte le offerte con costi, prezzi e margini, in sola lettura.'
          : 'Le offerte su cui sei invitato a stimare i giorni.',
      percorso: 'elenco',
    });
    if (this.sessione.puo('vedereListino')) {
      voci.push({
        titolo: 'Listino di vendita',
        descrizione: 'Tariffe giornaliere di vendita per ruolo, standard e per cliente, con validità.',
        percorso: 'listino',
      });
    }
    voci.push({
      titolo: 'Pipeline',
      descrizione: 'Valore delle offerte aperte per stato, offerte in scadenza e tasso di successo, sopra l\'elenco delle offerte.',
      percorso: 'elenco',
      parametri: { stato: 'aperte' },
    });
    return voci;
  });
}
