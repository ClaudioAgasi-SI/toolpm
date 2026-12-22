import { Component, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { messaggioErrore } from '../core/errori';
import { dataBreve, type ElencoRichieste, NOMI_PRIORITA, NOMI_STATO } from './modelli';
import { RichiesteApiService } from './richieste-api.service';
import { STILE_ETICHETTE } from './stile';
import { TIPI } from './tipi';

/**
 * Sezione "Richieste" della pagina del progetto (fase 7, H1): le richieste aperte dei quattro tipi, con il
 * collegamento alla loro sezione e, a chi può, la registrazione di una nuova richiesta sul progetto.
 */
@Component({
  selector: 'app-richieste-progetto',
  imports: [RouterLink],
  template: `
    <section class="blocco richieste">
      <h2>Richieste</h2>
      <p class="nota">Change request, richieste evolutive, bug fixing e ticket di assistenza aperti sul progetto.</p>
      @if (errore()) {
        <p class="errore">{{ errore() }}</p>
      }
      <table class="elenco">
        <thead>
          <tr>
            <th style="width: 9.5rem">Numero</th>
            <th>Titolo</th>
            <th style="width: 7rem">Priorità</th>
            <th style="width: 10rem">Stato</th>
            <th style="width: 7rem">Ricevuta</th>
          </tr>
        </thead>
        <tbody>
          @for (r of dati()?.righe ?? []; track r._id) {
            <tr>
              <td><a [routerLink]="['/richieste', percorso(r.tipo), r._id]">{{ r.numero }}</a></td>
              <td>{{ r.titolo }}</td>
              <td><span class="priorita" [attr.data-priorita]="r.priorita">{{ nomiPriorita[r.priorita] }}</span></td>
              <td><span class="stato-ric" [attr.data-stato]="r.stato">{{ nomiStato[r.stato] }}</span></td>
              <td>{{ dataBreve(r.ricevutaIl) }}</td>
            </tr>
          } @empty {
            <tr><td colspan="5" class="tenue">{{ dati() ? 'Nessuna richiesta aperta.' : 'Caricamento…' }}</td></tr>
          }
        </tbody>
      </table>
      @if (dati(); as d) {
        @if (d.totale > d.righe.length) {
          <p class="tenue">Le prime {{ d.righe.length }} di {{ d.totale }}: le altre nelle sezioni delle richieste.</p>
        }
        @if (puoRegistrare()) {
          <p class="nuove">
            Nuova:
            @for (t of tipi; track t.tipo) {
              <a [routerLink]="['/richieste', t.percorso, 'nuova']" [queryParams]="{ progetto: progettoId() }">{{ t.nome }}</a>
            }
          </p>
        }
      }
    </section>
  `,
  styles: `
    .nuove { display: flex; gap: 16px; align-items: center; margin-top: 12px; }
    ${STILE_ETICHETTE}
  `,
})
export class RichiesteProgetto {
  private readonly api = inject(RichiesteApiService);

  readonly progettoId = input.required<string>();

  protected readonly dati = signal<ElencoRichieste | null>(null);
  protected readonly puoRegistrare = signal(false);
  protected readonly errore = signal('');
  protected readonly nomiStato = NOMI_STATO;
  protected readonly nomiPriorita = NOMI_PRIORITA;
  protected readonly dataBreve = dataBreve;
  protected readonly tipi = TIPI;
  protected readonly percorso = (t: string) => TIPI.find((x) => x.tipo === t)?.percorso ?? 'cr';

  constructor() {
    effect(() => {
      const id = this.progettoId();
      untracked(() => {
        this.api.elenco({ progetto: id, stato: 'aperte', perPagina: 20 }).subscribe({
          next: (d) => this.dati.set(d),
          error: (e) => this.errore.set(messaggioErrore(e)),
        });
        this.api.progettiRegistrabili().subscribe({ next: (p) => this.puoRegistrare.set(p.some((x) => x._id === id)) });
      });
    });
  }
}
