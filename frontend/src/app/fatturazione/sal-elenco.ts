import { Component, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { messaggioErrore } from '../core/errori';
import { FatturazioneApiService } from './fatturazione-api.service';
import { dataBreve, NOMI_STATO_SAL, type RigaSal } from './modelli';

/**
 * SAL per il cliente (fase 6, G5): tutti i SAL dei progetti visibili, con il filtro per stato; con `?progetto=` i SAL
 * di un progetto e, a chi lo gestisce, "Prepara il SAL" (uno solo in bozza o inviato per volta).
 */
@Component({
  selector: 'app-sal-elenco',
  imports: [FormsModule, RouterLink],
  template: `
    <p class="naviga">
      @if (progetto(); as p) {
        <a [routerLink]="['/fatturazione/progetti', p]">← Piano di fatturazione</a>
      } @else {
        <a routerLink="/fatturazione">← Fatturazione</a>
      }
    </p>
    <h1>SAL per il cliente{{ titoloProgetto() ? ': ' + titoloProgetto() : '' }}</h1>
    <p class="sottotitolo">
      Lo stato avanzamento lavori da presentare al cliente: avanzamento delle attività, milestone raggiunte e prossime, importi se si
      vuole. Approvato dal cliente, rende da fatturare le rate "Al SAL approvato" scelte nel SAL.
    </p>
    <div class="filtri">
      @if (!progetto()) {
        <select name="stato" [(ngModel)]="stato" (ngModelChange)="carica()">
          <option value="">Tutti gli stati</option>
          @for (s of stati; track s) {
            <option [value]="s">{{ nomiStato[s] }}</option>
          }
        </select>
      } @else {
        <a routerLink="/fatturazione/sal">Tutti i SAL</a>
      }
      <span class="spazio"></span>
      @if (puoCreare()) {
        <button type="button" class="primario" [disabled]="inCorso()" (click)="crea()">Prepara il SAL</button>
      }
    </div>
    @if (errore()) {
      <p class="errore">{{ errore() }}</p>
    }
    <table class="elenco">
      <thead>
        <tr>
          @if (!progetto()) {
            <th>Progetto</th>
          }
          <th style="width: 6rem">SAL</th>
          <th style="width: 8rem">Data</th>
          <th class="num" style="width: 8rem">Avanzamento</th>
          <th style="width: 10rem">Stato</th>
          <th>Esito</th>
        </tr>
      </thead>
      <tbody>
        @for (r of righe(); track r._id) {
          <tr [attr.data-sal]="(r.progetto?.codice ?? '') + '-' + r.numero">
            @if (!progetto()) {
              <td><strong>{{ r.progetto?.codice }}</strong> {{ r.progetto?.titolo }}</td>
            }
            <td><a [routerLink]="['/fatturazione/sal', r._id]">SAL n. {{ r.numero }}</a></td>
            <td>{{ dataBreve(r.data) }}</td>
            <td class="num">{{ r.percentualeComplessiva === null ? '—' : r.percentualeComplessiva + '%' }}</td>
            <td><span class="stato-sal" [attr.data-stato]="r.stato">{{ nomiStato[r.stato] }}</span></td>
            <td class="tenue">
              @if (r.esito) {
                {{ dataBreve(r.esito.data) }} · {{ r.esito.riferimento ?? r.esito.motivo ?? '' }}
              } @else if (r.inviatoIl) {
                Inviato il {{ dataBreve(r.inviatoIl) }}
              }
            </td>
          </tr>
        } @empty {
          <tr><td colspan="6" class="tenue">{{ caricato() ? 'Nessun SAL.' : 'Caricamento…' }}</td></tr>
        }
      </tbody>
    </table>
  `,
  styles: `
    .sottotitolo { color: var(--testo-tenue, #5a6478); max-width: 760px; }
    .naviga { margin: 0 0 0.25rem; }
    .filtri { display: flex; gap: 12px; align-items: center; margin: 0.75rem 0; }
    .spazio { flex: 1; }
    .stato-sal { display: inline-block; padding: 1px 8px; border-radius: 10px; font-size: 0.8rem; background: #f1f3f5; color: #495057; }
    .stato-sal[data-stato='inviato'] { background: #e7f5ff; color: #1864ab; }
    .stato-sal[data-stato='approvato'] { background: #ebfbee; color: #2b8a3e; }
    .stato-sal[data-stato='contestato'] { background: #fff4e6; color: #d9480f; }
  `,
})
export class SalElenco {
  private readonly api = inject(FatturazioneApiService);
  private readonly router = inject(Router);

  /** Dal parametro dell'indirizzo `?progetto=`. */
  readonly progetto = input<string | undefined>();

  protected readonly dataBreve = dataBreve;
  protected readonly nomiStato = NOMI_STATO_SAL;
  protected readonly stati = Object.keys(NOMI_STATO_SAL) as (keyof typeof NOMI_STATO_SAL)[];
  protected stato = '';
  protected readonly righe = signal<RigaSal[]>([]);
  protected readonly caricato = signal(false);
  protected readonly puoCreare = signal(false);
  protected readonly titoloProgetto = signal('');
  protected readonly errore = signal('');
  protected readonly inCorso = signal(false);

  constructor() {
    // La stessa pagina serve per tutti i SAL e per quelli di un progetto: si ricarica quando cambia `?progetto=`.
    effect(() => {
      this.progetto();
      untracked(() => this.carica());
    });
  }

  protected carica() {
    this.errore.set('');
    const p = this.progetto();
    if (p) {
      this.api.salDelProgetto(p).subscribe({
        next: (r) => {
          this.righe.set(r.righe);
          this.puoCreare.set(r.permessi.crea);
          this.titoloProgetto.set(`${r.progetto.codice} ${r.progetto.titolo}`);
          this.caricato.set(true);
        },
        error: (e) => this.errore.set(messaggioErrore(e)),
      });
    } else {
      this.api.sal(this.stato || undefined).subscribe({
        next: (r) => {
          this.righe.set(r.righe);
          this.caricato.set(true);
        },
        error: (e) => this.errore.set(messaggioErrore(e)),
      });
    }
  }

  protected crea() {
    this.inCorso.set(true);
    this.api.creaSal(this.progetto()!).subscribe({
      next: (s) => void this.router.navigate(['/fatturazione/sal', s._id]),
      error: (e) => {
        this.inCorso.set(false);
        this.errore.set(messaggioErrore(e));
      },
    });
  }
}
