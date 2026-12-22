import { Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { messaggioErrore } from '../core/errori';
import { datiDaModulo, oggiCampo, type ProgettoRegistrabile } from './modelli';
import { campiVuoti, ModuloRichiesta } from './modulo-richiesta';
import { RichiesteApiService } from './richieste-api.service';
import { infoTipo, TIPI } from './tipi';

/**
 * Registrazione di una richiesta (fase 7, H1; sezione unica dal blocco H2b): `?tipo=` dice il tipo scelto da
 * "Nuova richiesta" (senza, si sceglie qui). Il progetto si sceglie tra quelli su cui chi scrive può registrare
 * (decisione 4); `?progetto=` lo preseleziona (dalla pagina del progetto).
 */
@Component({
  selector: 'app-nuova-richiesta',
  imports: [FormsModule, RouterLink, ModuloRichiesta],
  template: `
    <p class="naviga"><a routerLink="/richieste">← Richieste</a></p>
    @if (!info()) {
      <h1>Nuova richiesta</h1>
      <p class="sottotitolo">Che tipo di richiesta registri? Il tipo non cambia dopo la registrazione.</p>
      <ul class="scelta">
        @for (t of tipi; track t.tipo) {
          <li>
            <a [routerLink]="['/richieste', 'nuova']" [queryParams]="{ tipo: t.percorso, progetto: progetto() || null }"><strong>{{ t.nome }}</strong></a>
            <span class="tenue">{{ t.descrizione }}</span>
          </li>
        }
      </ul>
    } @else if (caricato() && !progetti().length) {
      <h1>Nuova richiesta · {{ info()!.nome }}</h1>
      <p class="avviso">Non ci sono progetti aperti su cui puoi registrare richieste.</p>
    } @else {
      <h1>Nuova richiesta · {{ info()!.nome }}</h1>
      <p class="sottotitolo">Riceverà il numero {{ info()!.prefisso }}-AAAA-NNNN. Il tipo non cambia dopo la registrazione.</p>
      <form (ngSubmit)="salva()">
        <label class="progetto">
          Progetto
          <select name="progettoId" [(ngModel)]="progettoId" required>
            <option value="" disabled>Scegli il progetto</option>
            @for (p of progetti(); track p._id) {
              <option [value]="p._id">{{ p.codice }} · {{ p.titolo }}{{ p.cliente ? ' (' + p.cliente + ')' : '' }}</option>
            }
          </select>
        </label>
        <app-modulo-richiesta [campi]="campi" />
        @if (errore()) {
          <p class="errore">{{ errore() }}</p>
        }
        <div class="azioni">
          <button type="submit" class="primario" [disabled]="inCorso() || !progettoId || !campi.titolo.trim()">Registra</button>
          <a routerLink="/richieste">Annulla</a>
        </div>
      </form>
    }
  `,
  styles: `
    .sottotitolo { color: #5a6478; }
    .naviga { margin: 0 0 0.25rem; }
    .progetto { display: grid; gap: 4px; max-width: 820px; margin-bottom: 12px; font-size: 0.9rem; color: #5a6478; }
    .azioni { display: flex; gap: 16px; align-items: center; margin-top: 16px; }
    .scelta { list-style: none; padding: 0; display: grid; gap: 12px; max-width: 760px; }
    .scelta li { display: grid; gap: 2px; }
    .avviso { padding: 0.75rem 1rem; border: 1px solid #d5dbe7; border-radius: 8px; max-width: 720px; }
  `,
})
export class NuovaRichiesta {
  private readonly api = inject(RichiesteApiService);
  private readonly router = inject(Router);

  /** `?tipo=` (cr, re, bf, as o il nome del tipo). */
  readonly tipo = input<string>();
  /** `?progetto=` dalla pagina del progetto. */
  readonly progetto = input<string>();

  protected readonly info = computed(() => infoTipo(this.tipo()));
  protected readonly tipi = TIPI;
  protected readonly progetti = signal<ProgettoRegistrabile[]>([]);
  protected readonly caricato = signal(false);
  protected readonly errore = signal('');
  protected readonly inCorso = signal(false);
  protected progettoId = '';
  protected readonly campi = campiVuoti(oggiCampo());

  constructor() {
    this.api.progettiRegistrabili().subscribe({
      next: (p) => {
        this.progetti.set(p);
        const scelto = this.progetto();
        if (scelto && p.some((x) => x._id === scelto)) this.progettoId = scelto;
        else if (p.length === 1) this.progettoId = p[0]._id;
        this.caricato.set(true);
      },
      error: (e) => this.errore.set(messaggioErrore(e)),
    });
  }

  protected salva() {
    this.errore.set('');
    this.inCorso.set(true);
    const info = this.info();
    if (!info) return;
    this.api.crea(info.tipo, this.progettoId, datiDaModulo(this.campi)).subscribe({
      next: (r) => void this.router.navigate(['/richieste', r._id]),
      error: (e) => {
        this.inCorso.set(false);
        this.errore.set(messaggioErrore(e));
      },
    });
  }
}
