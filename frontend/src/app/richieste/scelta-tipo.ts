import { Component, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TIPI } from './tipi';

/**
 * Pulsante "Nuova richiesta" con l'elenco dei quattro tipi (fase 7, H2b): ogni tipo porta al modulo di
 * registrazione (/richieste/nuova?tipo=…), con il progetto già scelto se arriva dalla pagina del progetto.
 */
@Component({
  selector: 'app-scelta-tipo',
  imports: [RouterLink],
  host: { '(document:keydown.escape)': 'aperto.set(false)' },
  template: `
    <div class="contenitore">
      <button type="button" class="primario" [attr.aria-expanded]="aperto()" (click)="aperto.set(!aperto())">Nuova richiesta ▾</button>
      @if (aperto()) {
        <div class="sfondo" (click)="aperto.set(false)"></div>
        <ul class="menu" role="menu" [class.a-sinistra]="allinea() === 'sinistra'">
          @for (t of tipi; track t.tipo) {
            <li role="none">
              <a role="menuitem" [attr.data-tipo]="t.tipo" [routerLink]="['/richieste', 'nuova']" [queryParams]="parametri(t.percorso)">
                <span class="sigla" [attr.data-tipo]="t.tipo">{{ t.prefisso }}</span>
                <span class="testo">
                  <strong>{{ t.nome }}</strong>
                  <small>{{ t.descrizione }}</small>
                </span>
              </a>
            </li>
          }
        </ul>
      }
    </div>
  `,
  styles: `
    .contenitore { position: relative; display: inline-block; }
    .sfondo { position: fixed; inset: 0; z-index: 9; }
    .menu {
      position: absolute; right: 0; top: calc(100% + 4px); z-index: 10; width: 26rem; margin: 0; padding: 6px; list-style: none;
      background: #fff; border: 1px solid #d5dbe7; border-radius: 8px; box-shadow: 0 6px 18px rgba(26, 31, 43, 0.12);
    }
    .menu.a-sinistra { right: auto; left: 0; }
    .menu a { display: flex; gap: 10px; padding: 8px; border-radius: 6px; color: inherit; text-decoration: none; }
    .menu a:hover, .menu a:focus { background: #f1f5fb; }
    .testo { display: grid; gap: 2px; }
    small { color: #5a6478; line-height: 1.3; }
    .sigla { flex: none; width: 2.4rem; text-align: center; border-radius: 6px; padding: 2px 0; font-weight: 600; font-size: 0.8rem; height: fit-content; }
    .sigla[data-tipo='cr'] { background: #e7f1fd; color: #1864ab; }
    .sigla[data-tipo='evolutiva'] { background: #ebfbee; color: #2b8a3e; }
    .sigla[data-tipo='bugFixing'] { background: #fff4e6; color: #d9480f; }
    .sigla[data-tipo='assistenza'] { background: #f3f0ff; color: #5f3dc4; }
  `,
})
export class SceltaTipo {
  /** Progetto già scelto (dalla pagina del progetto). */
  readonly progettoId = input<string>();
  /** Da che lato si apre l'elenco: a destra del pulsante (testata dell'elenco) o a sinistra (pagina del progetto). */
  readonly allinea = input<'destra' | 'sinistra'>('destra');
  protected readonly aperto = signal(false);
  protected readonly tipi = TIPI;
  protected readonly parametri = (sigla: string) => ({ tipo: sigla, ...(this.progettoId() ? { progetto: this.progettoId() } : {}) });
}
