import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { messaggioErrore } from '../core/errori';
import { dataBreve, type ElencoRichieste, NOMI_PRIORITA, NOMI_STATO, PRIORITA, STATI_DEL_TIPO, type StatoRichiesta } from './modelli';
import { RichiesteApiService } from './richieste-api.service';
import { STILE_ETICHETTE } from './stile';
import { infoDaPercorso } from './tipi';

/**
 * Elenco di una sezione delle richieste (fase 7, H1): contatori per stato (cliccabili), filtri, tabella con
 * paginazione e "Nuova" a chi può registrare. Si vedono le richieste dei propri progetti più quelle registrate
 * o assegnate (le regole sono nel backend).
 */
@Component({
  selector: 'app-richieste-elenco',
  imports: [FormsModule, RouterLink],
  template: `
    <h1>{{ info().nome }}</h1>
    <p class="sottotitolo">{{ info().descrizione }}</p>

    @if (dati(); as d) {
      <div class="contatori">
        <button type="button" [class.scelto]="stato === 'aperte'" (click)="scegliStato('aperte')">Aperte <strong>{{ d.aperte }}</strong></button>
        @for (s of statiDelTipo(); track s) {
          <button type="button" [attr.data-stato]="s" [class.scelto]="stato === s" (click)="scegliStato(s)">
            {{ nomiStato[s] }} <strong>{{ d.contatori[s] }}</strong>
          </button>
        }
        <button type="button" [class.scelto]="stato === ''" (click)="scegliStato('')">Tutte</button>
      </div>
    }

    <div class="filtri">
      <input name="testo" type="search" [(ngModel)]="testo" (keyup.enter)="cerca()" (search)="cerca()" placeholder="Numero, titolo, richiedente" />
      <select name="priorita" [(ngModel)]="priorita" (ngModelChange)="cerca()">
        <option value="">Tutte le priorità</option>
        @for (p of prioritaTutte; track p) {
          <option [value]="p">{{ nomiPriorita[p] }}</option>
        }
      </select>
      <label class="spunta"><input type="checkbox" name="mie" [(ngModel)]="mie" (ngModelChange)="cerca()" /> Assegnate a me</label>
      <span class="spazio"></span>
      @if (dati()?.permessi?.registra) {
        <a class="bottone primario" [routerLink]="['/richieste', info().percorso, 'nuova']">Nuova richiesta</a>
      }
    </div>

    @if (errore()) {
      <p class="errore">{{ errore() }}</p>
    }
    <table class="elenco">
      <thead>
        <tr>
          <th style="width: 9.5rem">Numero</th>
          <th>Titolo</th>
          <th style="width: 14rem">Progetto</th>
          <th style="width: 7rem">Priorità</th>
          <th style="width: 10rem">Stato</th>
          <th style="width: 7rem">Ricevuta</th>
          <th style="width: 7rem">Desiderata</th>
        </tr>
      </thead>
      <tbody>
        @for (r of dati()?.righe ?? []; track r._id) {
          <tr [attr.data-numero]="r.numero">
            <td><a [routerLink]="['/richieste', info().percorso, r._id]">{{ r.numero }}</a></td>
            <td>
              {{ r.titolo }}
              @if (r.richiedente || r.assegnati.length) {
                <div class="tenue">{{ r.richiedente }}{{ r.richiedente && r.assegnati.length ? ' · ' : '' }}{{ r.assegnati.length ? 'a ' + r.assegnati.join(', ') : '' }}</div>
              }
            </td>
            <td>
              <strong>{{ r.progetto?.codice }}</strong>
              @if (r.cliente) {
                <div class="tenue">{{ r.cliente }}</div>
              }
            </td>
            <td><span class="priorita" [attr.data-priorita]="r.priorita">{{ nomiPriorita[r.priorita] }}</span></td>
            <td>
              <span class="stato-ric" [attr.data-stato]="r.stato">{{ nomiStato[r.stato] }}</span>
              @if (r.daChiudere) {
                <div class="da-chiudere">Da chiudere</div>
              }
            </td>
            <td>{{ dataBreve(r.ricevutaIl) }}</td>
            <td>{{ dataBreve(r.desiderataIl) }}</td>
          </tr>
        } @empty {
          <tr><td colspan="7" class="tenue">{{ dati() ? 'Nessuna richiesta.' : 'Caricamento…' }}</td></tr>
        }
      </tbody>
    </table>
    @if (pagine() > 1) {
      <div class="pagine">
        <button type="button" [disabled]="pagina() <= 1" (click)="vai(pagina() - 1)">← Precedenti</button>
        <span>Pagina {{ pagina() }} di {{ pagine() }} · {{ dati()?.totale }} richieste</span>
        <button type="button" [disabled]="pagina() >= pagine()" (click)="vai(pagina() + 1)">Successive →</button>
      </div>
    }
  `,
  styles: `
    .sottotitolo { color: #5a6478; max-width: 760px; }
    .contatori { display: flex; flex-wrap: wrap; gap: 8px; margin: 0.75rem 0; }
    .contatori button { border: 1px solid #d5dbe7; background: #fff; border-radius: 16px; padding: 3px 12px; cursor: pointer; font: inherit; font-size: 0.85rem; }
    .contatori button.scelto { border-color: #257de0; background: #e7f1fd; }
    .filtri { display: flex; gap: 12px; align-items: center; margin: 0.75rem 0; flex-wrap: wrap; }
    .filtri input[type='search'] { min-width: 18rem; }
    .spunta { display: flex; gap: 6px; align-items: center; }
    .spazio { flex: 1; }
    .da-chiudere { font-size: 0.75rem; color: #8a6d00; margin-top: 2px; }
    .pagine { display: flex; gap: 16px; align-items: center; margin-top: 12px; }
    ${STILE_ETICHETTE}
  `,
})
export class RichiesteElenco {
  private readonly api = inject(RichiesteApiService);

  readonly percorso = input<string>();

  protected readonly info = computed(() => infoDaPercorso(this.percorso()));
  protected readonly statiDelTipo = computed(() => STATI_DEL_TIPO[this.info().tipo]);
  protected readonly nomiStato = NOMI_STATO;
  protected readonly nomiPriorita = NOMI_PRIORITA;
  protected readonly prioritaTutte = PRIORITA;
  protected readonly dataBreve = dataBreve;

  protected stato: StatoRichiesta | 'aperte' | '' = 'aperte';
  protected priorita = '';
  protected testo = '';
  protected mie = false;
  protected readonly pagina = signal(1);
  protected readonly dati = signal<ElencoRichieste | null>(null);
  protected readonly errore = signal('');
  protected readonly pagine = computed(() => {
    const d = this.dati();
    return d ? Math.max(1, Math.ceil(d.totale / d.perPagina)) : 1;
  });

  constructor() {
    // La stessa pagina serve le quattro sezioni: cambiando sezione si riparte dai filtri di base.
    effect(() => {
      this.percorso();
      untracked(() => {
        this.stato = 'aperte';
        this.priorita = '';
        this.testo = '';
        this.mie = false;
        this.dati.set(null);
        this.vai(1);
      });
    });
  }

  protected scegliStato(s: StatoRichiesta | 'aperte' | '') {
    this.stato = s;
    this.cerca();
  }

  protected cerca() {
    this.vai(1);
  }

  protected vai(pagina: number) {
    this.pagina.set(pagina);
    this.errore.set('');
    this.api
      .elenco({
        tipo: this.info().tipo,
        stato: this.stato,
        priorita: this.priorita,
        testo: this.testo.trim(),
        assegnate: this.mie ? 'mie' : undefined,
        pagina,
        perPagina: 50,
      })
      .subscribe({ next: (d) => this.dati.set(d), error: (e) => this.errore.set(messaggioErrore(e)) });
  }
}
