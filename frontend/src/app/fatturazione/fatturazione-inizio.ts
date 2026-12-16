import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SessioneService } from '../core/sessione.service';

interface Voce {
  titolo: string;
  descrizione: string;
  /** Pagina già disponibile; senza percorso la funzione arriva con un blocco successivo della fase 6. */
  percorso?: string;
}

/**
 * Pagina iniziale della sezione Fatturazione e SAL (fase 6): mostra a ciascuno le funzioni che lo riguardano.
 * Tutte le voci hanno ora il loro percorso (G1–G6); le milestone (G1) stanno nella pagina del progetto.
 */
@Component({
  selector: 'app-fatturazione-inizio',
  imports: [RouterLink],
  template: `
    <h1>Fatturazione e SAL</h1>
    <p class="sottotitolo">
      Quanto si fatturerà e quando, quanto ricavo è maturato e quale SAL presentare al cliente. Le fatture si emettono nel
      gestionale: qui se ne segnano i riferimenti. La sezione arriva un po' alla volta con i rilasci della fase 6.
    </p>
    <ul class="voci">
      @for (v of voci(); track v.titolo) {
        <li>
          @if (v.percorso) {
            <a [routerLink]="v.percorso"><strong>{{ v.titolo }}</strong></a>
          } @else {
            <strong>{{ v.titolo }}</strong>
          }
          <span>{{ v.descrizione }}</span>
          @if (!v.percorso) {
            <em>In preparazione</em>
          }
        </li>
      }
    </ul>
  `,
  styles: `
    .sottotitolo { color: #5a6478; max-width: 720px; }
    .voci { list-style: none; padding: 0; display: grid; gap: 0.75rem; max-width: 720px; }
    .voci li {
      display: grid;
      grid-template-columns: 1fr auto;
      gap: 0.25rem 1rem;
      padding: 0.75rem 1rem;
      border: 1px solid #d5dbe7;
      border-radius: 8px;
      background: #fff;
      span { grid-column: 1; color: #5a6478; }
      em { grid-column: 2; grid-row: 1 / span 2; align-self: center; color: #8a93a6; font-style: normal; font-size: 0.85rem; }
    }
  `,
})
export class FatturazioneInizio {
  private readonly sessione = inject(SessioneService);

  protected readonly voci = computed<Voce[]>(() => {
    const u = this.sessione.utente();
    const pm = u?.abilitazione === 'PM' || u?.abilitazione === 'PMSenior';
    const controller = Boolean(u?.ruoli.includes('controller'));
    const commerciale = Boolean(u?.ruoli.includes('commerciale'));
    const voci: Voce[] = [
      {
        titolo: 'Milestone di progetto',
        descrizione: pm
          ? 'Sviluppi, rilasci e consegne dei tuoi progetti, nella pagina del progetto (Anagrafiche › Progetti); finiscono nel SAL.'
          : 'Sviluppi, rilasci e consegne dei progetti, nella pagina del progetto (Anagrafiche › Progetti).',
        percorso: '/comuni/progetti',
      },
      {
        titolo: 'Piani di fatturazione',
        descrizione: pm
          ? 'Accordi a corpo, a consuntivo, a pacchetto e a canone dei tuoi progetti, con le rate.'
          : 'Accordi e rate dei progetti che segui.',
        percorso: 'progetti',
      },
    ];
    if (pm || controller || commerciale) {
      voci.push({
        titolo: 'Da fatturare',
        descrizione:
          pm || controller
            ? 'Rate pronte per la fattura; emessa la fattura nel gestionale, se ne segnano data, numero e importo.'
            : 'Rate pronte per la fattura dei clienti che segui.',
        percorso: 'da-fatturare',
      });
    }
    voci.push(
      {
        titolo: 'Ricavo maturato',
        descrizione: 'A fine mese per progetto, cliente e centro di costo: maturato, fatturato, da emettere e anticipato.',
        percorso: 'maturato',
      },
      {
        titolo: 'SAL per il cliente',
        descrizione: 'Avanzamento delle attività e milestone di progetto in un documento Word da far approvare.',
        percorso: 'sal',
      },
      {
        titolo: 'Previsione',
        descrizione: 'Fatturato previsto nei prossimi 12 mesi accanto a quello registrato nei 12 passati.',
        percorso: 'previsione',
      },
    );
    return voci;
  });
}
