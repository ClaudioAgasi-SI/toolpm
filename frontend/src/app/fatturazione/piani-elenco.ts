import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { messaggioErrore } from '../core/errori';
import { euro } from '../consuntivazione/report-testi';
import { FatturazioneApiService } from './fatturazione-api.service';
import { NOMI_MODALITA, type VocePiano } from './modelli';

/**
 * Piani di fatturazione (fase 6, G2): i progetti di cui si vede la fatturazione, con lo stato del piano, gli accordi
 * e il conto delle rate. Il valore solo a chi ne vede gli euro.
 */
@Component({
  selector: 'app-piani-elenco',
  imports: [RouterLink, FormsModule],
  template: `
    <h1>Piani di fatturazione</h1>
    <p class="sottotitolo">Come si fattura ogni progetto: accordi a corpo, a consuntivo, a pacchetto e a canone, con le loro rate.</p>
    @if (errore()) {
      <p class="errore">{{ errore() }}</p>
    }
    <div class="filtri">
      <input name="testo" placeholder="Cerca per codice, titolo o cliente" [(ngModel)]="testo" />
      <select name="stato" [(ngModel)]="stato">
        <option value="">Tutti</option>
        <option value="senza">Senza piano</option>
        <option value="bozza">Piano in bozza</option>
        <option value="confermato">Piano confermato</option>
      </select>
    </div>
    <table class="elenco piani">
      <thead>
        <tr>
          <th>Progetto</th>
          <th>Cliente</th>
          <th>Piano</th>
          <th>Accordi</th>
          @if (conValori()) {
            <th class="num">Valore</th>
          }
          <th class="num">Rate previste</th>
          <th class="num">Da fatturare</th>
          <th class="num">Fatturate</th>
        </tr>
      </thead>
      <tbody>
        @for (v of filtrate(); track v.progetto._id) {
          <tr [attr.data-progetto]="v.progetto.codice">
            <td><a [routerLink]="[v.progetto._id]"><strong>{{ v.progetto.codice }}</strong></a> {{ v.progetto.titolo }}</td>
            <td>{{ v.progetto.cliente ?? '—' }}</td>
            <td>
              @if (v.piano) {
                <span class="stato" [attr.data-stato]="v.piano.stato">{{ v.piano.stato === 'bozza' ? 'In bozza' : 'Confermato' }}</span>
              } @else {
                <span class="tenue">Nessun piano</span>
              }
            </td>
            <td>
              @for (a of v.piano?.accordi ?? []; track $index) {
                <div>{{ a.nome }} <span class="tenue">· {{ nomiModalita[a.modalita] }}</span></div>
              }
            </td>
            @if (conValori()) {
              <td class="num">{{ v.piano?.valoreCentesimi !== undefined ? euro(v.piano?.valoreCentesimi) : '' }}</td>
            }
            <td class="num">{{ v.rate.previste || '' }}</td>
            <td class="num">{{ v.rate.daFatturare || '' }}</td>
            <td class="num">{{ v.rate.fatturate || '' }}</td>
          </tr>
        } @empty {
          <tr><td colspan="8" class="tenue">{{ caricato() ? 'Nessun progetto.' : 'Caricamento…' }}</td></tr>
        }
      </tbody>
    </table>
    <p class="nota">Il valore è la somma degli accordi a corpo, a consuntivo (stimato) e a pacchetto; i canoni sono nelle loro rate.</p>
  `,
  styles: `
    .sottotitolo { color: var(--testo-tenue); }
    .filtri { display: flex; gap: 8px; margin: 0.75rem 0; }
    .filtri input { width: 22rem; }
    .num { text-align: right; white-space: nowrap; }
    .stato { display: inline-block; padding: 1px 8px; border-radius: 10px; font-size: 0.8rem; background: #fff4e6; color: #d9480f; }
    .stato[data-stato='confermato'] { background: #ebfbee; color: #2b8a3e; }
  `,
})
export class PianiElenco {
  private readonly api = inject(FatturazioneApiService);
  protected readonly euro = euro;
  protected readonly nomiModalita = NOMI_MODALITA;
  protected readonly voci = signal<VocePiano[]>([]);
  protected readonly caricato = signal(false);
  protected readonly errore = signal('');
  protected testo = '';
  protected stato = '';

  protected readonly conValori = computed(() => this.voci().some((v) => v.piano?.valoreCentesimi !== undefined));

  constructor() {
    this.api.piani().subscribe({
      next: (v) => {
        this.voci.set(v);
        this.caricato.set(true);
      },
      error: (e) => this.errore.set(messaggioErrore(e)),
    });
  }

  protected filtrate() {
    const t = this.testo.trim().toLowerCase();
    return this.voci().filter((v) => {
      if (this.stato === 'senza' && v.piano) return false;
      if ((this.stato === 'bozza' || this.stato === 'confermato') && v.piano?.stato !== this.stato) return false;
      return !t || `${v.progetto.codice} ${v.progetto.titolo} ${v.progetto.cliente ?? ''}`.toLowerCase().includes(t);
    });
  }
}
