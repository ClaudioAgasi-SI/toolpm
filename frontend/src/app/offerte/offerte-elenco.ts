import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ComuniApiService } from '../comuni/comuni-api.service';
import type { VoceAnagrafica } from '../comuni/modelli';
import { messaggioErrore } from '../core/errori';
import { SessioneService } from '../core/sessione.service';
import { euro, giorniTesto, NOMI_STATO, nomeTipo, type OffertaInElenco, type StatoOfferta, TONO_STATO } from './modelli';
import { OfferteApiService } from './offerte-api.service';

/**
 * Elenco delle offerte (fase 5, blocco F2; filtri completi e pipeline arrivano in F5), sotto /offerte/elenco.
 * Ognuno vede le offerte che può vedere; prezzo e margine solo sulle offerte di cui vede gli euro.
 */
@Component({
  selector: 'app-offerte-elenco',
  imports: [FormsModule, RouterLink],
  template: `
    <p class="briciole"><a routerLink="/offerte">Offerte e preventivi</a> ›</p>
    <header class="testata">
      <h1>Offerte</h1>
      <div class="azioni">
        <input type="search" name="testo" placeholder="Numero o titolo" [ngModel]="testo()" (ngModelChange)="testo.set($event)" />
        <select name="stato" [ngModel]="stato()" (ngModelChange)="stato.set($event)">
          <option value="">Tutti gli stati</option>
          @for (s of stati; track s) {
            <option [value]="s">{{ nomiStato[s] }}</option>
          }
        </select>
        @if (puoCreare()) {
          <a class="bottone primario" routerLink="/offerte/nuova">Nuova offerta</a>
        }
      </div>
    </header>
    @if (errore()) {
      <p class="errore">{{ errore() }}</p>
    }
    <table class="elenco">
      <thead>
        <tr>
          <th>Numero</th>
          <th>Cliente</th>
          <th>Titolo</th>
          <th>Tipo</th>
          <th>Stato</th>
          <th>Scadenza risposta</th>
          <th class="numero">Giorni</th>
          <th class="numero">Prezzo</th>
          <th class="numero">Margine</th>
        </tr>
      </thead>
      <tbody>
        @for (o of filtrate(); track o._id) {
          <tr>
            <td><a [routerLink]="['/offerte', o._id]">{{ o.numero }}</a></td>
            <td>{{ nomeCliente(o.clienteId) }}</td>
            <td>{{ o.titolo }}</td>
            <td>{{ nomeTipo(o.tipo) }}</td>
            <td>
              <span class="pallino" [attr.data-tono]="toni[o.stato]">{{ nomiStato[o.stato] }}</span>
              @if (o.scaduta) {
                <span class="pallino" data-tono="attenzione">Scaduta</span>
              }
            </td>
            <td>{{ dataBreve(o.scadenzaRisposta) }}</td>
            <td class="numero">{{ giorniTesto(o.giorniConContingenza) }}</td>
            <td class="numero">{{ 'prezzoCentesimi' in o ? euro(o.prezzoCentesimi) : '' }}</td>
            <td class="numero">{{ o.marginePercento != null ? percento(o.marginePercento) : '' }}</td>
          </tr>
        } @empty {
          <tr>
            <td colspan="9" class="tenue">
              @if (caricate()) {
                Nessuna offerta{{ testo() || stato() ? ' con questi filtri' : '' }}.
              } @else {
                Caricamento…
              }
            </td>
          </tr>
        }
      </tbody>
    </table>
    <p class="nota">Giorni con la contingenza dell'ultima revisione. Prezzo e margine compaiono solo sulle offerte di cui vedi gli importi.</p>
  `,
  styles: `
    .briciole { margin: 0; font-size: 0.85rem; }
    .numero { text-align: right; font-variant-numeric: tabular-nums; }
    input[type='search'] { min-width: 14rem; }
  `,
})
export class OfferteElenco {
  private readonly api = inject(OfferteApiService);
  private readonly comuni = inject(ComuniApiService);
  private readonly sessione = inject(SessioneService);

  protected readonly euro = euro;
  protected readonly giorniTesto = giorniTesto;
  protected readonly nomeTipo = nomeTipo;
  protected readonly nomiStato = NOMI_STATO;
  protected readonly toni = TONO_STATO;
  protected readonly stati = Object.keys(NOMI_STATO) as StatoOfferta[];

  protected readonly puoCreare = computed(() => this.sessione.puo('creareOfferte'));
  protected readonly offerte = signal<OffertaInElenco[]>([]);
  protected readonly clienti = signal<VoceAnagrafica[]>([]);
  protected readonly caricate = signal(false);
  protected readonly errore = signal('');
  protected readonly testo = signal('');
  protected readonly stato = signal('');

  protected readonly filtrate = computed(() => {
    const t = this.testo().trim().toLowerCase();
    return this.offerte().filter(
      (o) => (!this.stato() || o.stato === this.stato()) && (!t || o.numero.toLowerCase().includes(t) || o.titolo.toLowerCase().includes(t) || this.nomeCliente(o.clienteId).toLowerCase().includes(t)),
    );
  });

  constructor() {
    this.comuni.voci('clienti').subscribe({ next: (c) => this.clienti.set(c), error: (e) => this.errore.set(messaggioErrore(e)) });
    this.api.offerte().subscribe({
      next: (o) => {
        this.offerte.set(o);
        this.caricate.set(true);
      },
      error: (e) => this.errore.set(messaggioErrore(e)),
    });
  }

  protected nomeCliente(id: string) {
    return this.clienti().find((c) => c._id === id)?.ragioneSociale ?? '';
  }

  protected dataBreve(d: string | null) {
    return d ? d.slice(0, 10).split('-').reverse().join('/') : '';
  }

  protected percento(p: number) {
    return `${p.toLocaleString('it-IT', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
  }
}
