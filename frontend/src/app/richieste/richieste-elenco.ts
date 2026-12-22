import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { messaggioErrore } from '../core/errori';
import { dataBreve, type ElencoRichieste, NOMI_PRIORITA, NOMI_STATO, PRIORITA, statiDeiTipi, type StatoRichiesta } from './modelli';
import { RichiesteApiService } from './richieste-api.service';
import { SceltaTipo } from './scelta-tipo';
import { STILE_ETICHETTE } from './stile';
import { TIPI, type TipoRichiesta, tipiDaQuery } from './tipi';

/**
 * Elenco unico delle richieste (fase 7; H1, sezione unica dal blocco H2b): filtro per tipo (anche più tipi insieme,
 * nell'indirizzo come ?tipo=bf,as), contatori per stato dei tipi scelti (cliccabili), ricerca, priorità, "Assegnate a
 * me", tabella con paginazione e "Nuova richiesta" con la scelta del tipo a chi può registrare. Si vedono le richieste
 * dei propri progetti più quelle registrate o assegnate (le regole sono nel backend).
 */
@Component({
  selector: 'app-richieste-elenco',
  imports: [FormsModule, RouterLink, SceltaTipo],
  template: `
    <div class="testata">
      <div>
        <h1>Richieste</h1>
        <p class="sottotitolo">Change request, richieste evolutive, bug fixing e ticket di assistenza sui progetti aperti.</p>
      </div>
      @if (dati()?.permessi?.registra) {
        <app-scelta-tipo />
      }
    </div>

    <div class="tipi" role="group" aria-label="Tipi di richiesta">
      <button type="button" class="tipo" [class.scelto]="!tipiScelti().length" (click)="scegliTipi([])">Tutti i tipi</button>
      @for (t of tipi; track t.tipo) {
        <button type="button" class="tipo" [attr.data-tipo]="t.tipo" [class.scelto]="tipiScelti().includes(t.tipo)" [attr.aria-pressed]="tipiScelti().includes(t.tipo)" (click)="alternaTipo(t.tipo)">
          <span class="tipo-ric" [attr.data-tipo]="t.tipo">{{ t.prefisso }}</span> {{ t.nome }}
        </button>
      }
    </div>

    @if (dati(); as d) {
      <div class="contatori">
        <button type="button" [class.scelto]="stato === 'aperte'" (click)="scegliStato('aperte')">Aperte <strong>{{ d.aperte }}</strong></button>
        @for (s of statiMostrati(); track s) {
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
    </div>

    @if (errore()) {
      <p class="errore">{{ errore() }}</p>
    }
    <table class="elenco">
      <thead>
        <tr>
          <th style="width: 3.5rem">Tipo</th>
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
            <td><span class="tipo-ric" [attr.data-tipo]="r.tipo" [title]="nomeTipo(r.tipo)">{{ r.numero.slice(0, 2) }}</span></td>
            <td><a [routerLink]="['/richieste', r._id]">{{ r.numero }}</a></td>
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
          <tr><td colspan="8" class="tenue">{{ dati() ? 'Nessuna richiesta.' : 'Caricamento…' }}</td></tr>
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
    .testata { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }
    .sottotitolo { color: #5a6478; max-width: 760px; }
    .tipi { display: flex; flex-wrap: wrap; gap: 8px; margin: 0.5rem 0; }
    .tipi .tipo { border: 1px solid #d5dbe7; background: #fff; border-radius: 8px; padding: 4px 10px; cursor: pointer; font: inherit; font-size: 0.9rem; display: flex; gap: 6px; align-items: center; }
    .tipi .tipo.scelto { border-color: #257de0; background: #e7f1fd; font-weight: 600; }
    .contatori { display: flex; flex-wrap: wrap; gap: 8px; margin: 0.75rem 0; }
    .contatori button { border: 1px solid #d5dbe7; background: #fff; border-radius: 16px; padding: 3px 12px; cursor: pointer; font: inherit; font-size: 0.85rem; }
    .contatori button.scelto { border-color: #257de0; background: #e7f1fd; }
    .filtri { display: flex; gap: 12px; align-items: center; margin: 0.75rem 0; flex-wrap: wrap; }
    .filtri input[type='search'] { min-width: 18rem; }
    .spunta { display: flex; gap: 6px; align-items: center; }
    .da-chiudere { font-size: 0.75rem; color: #8a6d00; margin-top: 2px; }
    .pagine { display: flex; gap: 16px; align-items: center; margin-top: 12px; }
    ${STILE_ETICHETTE}
  `,
})
export class RichiesteElenco {
  private readonly api = inject(RichiesteApiService);
  private readonly router = inject(Router);

  /** `?tipo=bf,as`: tipi scelti (nessuno = tutti). */
  readonly tipo = input<string>();

  protected readonly tipi = TIPI;
  protected readonly tipiScelti = computed(() => tipiDaQuery(this.tipo()));
  protected readonly statiMostrati = computed(() => statiDeiTipi(this.tipiScelti()));
  protected readonly nomiStato = NOMI_STATO;
  protected readonly nomiPriorita = NOMI_PRIORITA;
  protected readonly prioritaTutte = PRIORITA;
  protected readonly dataBreve = dataBreve;
  protected readonly nomeTipo = (t: TipoRichiesta) => TIPI.find((x) => x.tipo === t)?.nome ?? t;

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
    // Il filtro per tipo sta nell'indirizzo: cambiandolo si ricarica (uno stato non più mostrato torna ad "Aperte").
    effect(() => {
      const stati = this.statiMostrati();
      untracked(() => {
        if (this.stato !== 'aperte' && this.stato !== '' && !stati.includes(this.stato)) this.stato = 'aperte';
        this.vai(1);
      });
    });
  }

  protected scegliTipi(tipi: TipoRichiesta[]) {
    const sigle = tipi.map((t) => TIPI.find((x) => x.tipo === t)!.percorso).join(',');
    void this.router.navigate(['/richieste'], { queryParams: { tipo: sigle || null }, replaceUrl: true });
  }

  protected alternaTipo(t: TipoRichiesta) {
    const scelti = this.tipiScelti();
    this.scegliTipi(scelti.includes(t) ? scelti.filter((x) => x !== t) : TIPI.map((x) => x.tipo).filter((x) => x === t || scelti.includes(x)));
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
        tipo: this.tipiScelti().join(',') || undefined,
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
