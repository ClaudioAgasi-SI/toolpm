import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Subject, debounceTime, forkJoin } from 'rxjs';
import { ComuniApiService } from '../comuni/comuni-api.service';
import type { VoceAnagrafica } from '../comuni/modelli';
import { PulsanteScarica } from '../consuntivazione/pulsante-scarica';
import { messaggioErrore } from '../core/errori';
import { SessioneService } from '../core/sessione.service';
import {
  dataIt,
  euro,
  type FiltriElenco,
  giorniTesto,
  NOMI_STATO,
  nomePersona,
  nomeTipo,
  type OffertaInElenco,
  type Persona,
  type Pipeline,
  type StatoOfferta,
  TIPI_OFFERTA,
  TONO_STATO,
} from './modelli';
import { OfferteApiService } from './offerte-api.service';

const FILTRI_VUOTI: FiltriElenco = { stato: '', cliente: '', responsabile: '', tipo: '', da: '', a: '', testo: '' };

/**
 * Elenco delle offerte (fase 5, blocchi F2 e F5), sotto /offerte/elenco: filtri (stato, cliente, responsabile,
 * tipo, periodo di creazione, testo) applicati dal backend, riquadro della pipeline sulle offerte filtrate
 * (valore aperto per stato, in scadenza nei prossimi 14 giorni, tasso di successo), tabella e Scarica (Excel,
 * CSV). Prezzo e margine, e i valori della pipeline, solo dove si vedono gli euro.
 */
@Component({
  selector: 'app-offerte-elenco',
  imports: [FormsModule, RouterLink, PulsanteScarica],
  template: `
    <p class="briciole"><a routerLink="/offerte">Offerte e preventivi</a> ›</p>
    <header class="testata">
      <h1>Offerte</h1>
      <div class="azioni">
        <app-pulsante-scarica base="/api/offerte" percorso="" [filtri]="filtriAttivi()" />
        @if (puoCreare()) {
          <a class="bottone primario" routerLink="/offerte/nuova">Nuova offerta</a>
        }
      </div>
    </header>

    <form class="filtri" (ngSubmit)="carica()">
      <label>
        Stato
        <select name="stato" [(ngModel)]="f.stato" (ngModelChange)="carica()">
          <option value="">Tutti</option>
          <option value="aperte">Aperte</option>
          <option value="chiuse">Chiuse</option>
          @for (s of stati; track s) {
            <option [value]="s">{{ nomiStato[s] }}</option>
          }
        </select>
      </label>
      <label>
        Cliente
        <select name="cliente" [(ngModel)]="f.cliente" (ngModelChange)="carica()">
          <option value="">Tutti</option>
          @for (c of clienti(); track c._id) {
            <option [value]="c._id">{{ c.ragioneSociale }}</option>
          }
        </select>
      </label>
      <label>
        Responsabile
        <select name="responsabile" [(ngModel)]="f.responsabile" (ngModelChange)="carica()">
          <option value="">Tutti</option>
          @for (p of responsabili(); track p.id) {
            <option [value]="p.id">{{ nomePersona(p) }}</option>
          }
        </select>
      </label>
      <label>
        Tipo
        <select name="tipo" [(ngModel)]="f.tipo" (ngModelChange)="carica()">
          <option value="">Tutti</option>
          @for (t of tipi; track t.valore) {
            <option [value]="t.valore">{{ t.nome }}</option>
          }
        </select>
      </label>
      <label>Create dal <input type="date" name="da" [(ngModel)]="f.da" (ngModelChange)="carica()" /></label>
      <label>al <input type="date" name="a" [(ngModel)]="f.a" (ngModelChange)="carica()" /></label>
      <label class="testo">Cerca <input type="search" name="testo" placeholder="Numero o titolo" [(ngModel)]="f.testo" (ngModelChange)="scrive.next()" /></label>
      @if (filtrata()) {
        <button type="button" (click)="azzera()">Togli i filtri</button>
      }
    </form>

    @if (errore()) {
      <p class="errore">{{ errore() }}</p>
    }

    @if (pipeline(); as p) {
      <section class="pipeline" aria-label="Pipeline">
        @for (s of p.perStato; track s.stato) {
          <div class="tessera">
            <span class="etichetta-t">{{ nomiStato[s.stato] }}</span>
            <span class="numero-t">{{ s.numero }}</span>
            @if (conValori()) {
              <span class="valore-t">{{ euro(s.valoreCentesimi) }}</span>
            }
            <span class="sotto-t">{{ giorniTesto(s.giorni) }} gg</span>
          </div>
        }
        <div class="tessera evidenza">
          <span class="etichetta-t">Aperte in tutto</span>
          <span class="numero-t">{{ p.aperte.numero }}</span>
          @if (conValori()) {
            <span class="valore-t">{{ euro(p.aperte.valoreCentesimi) }}</span>
          }
        </div>
        <div class="tessera">
          <span class="etichetta-t">Tasso di successo</span>
          <span class="numero-t">{{ percento(p.successo.tassoNumeroPercento) }}</span>
          <span class="sotto-t">{{ p.successo.vinte }} vinte su {{ p.successo.vinte + p.successo.perse }}{{ p.successo.ritirate ? ' · ' + p.successo.ritirate + ' ritirate' : '' }}</span>
          @if (conValori()) {
            <span class="sotto-t">per valore: {{ percento(p.successo.tassoValorePercento ?? null) }}</span>
          }
        </div>
      </section>
      @if (!p.valoriCompleti && conValori()) {
        <p class="nota">Valori parziali: tra le offerte filtrate ce ne sono di cui non vedi gli importi (contano nei numeri, non nei valori).</p>
      }
      @if (p.inScadenza.length) {
        <section class="scadenze" aria-label="In scadenza">
          <h2>In scadenza nei prossimi 14 giorni</h2>
          <ul>
            @for (s of p.inScadenza; track s._id + s.tipo) {
              <li>
                <span class="pallino" [attr.data-tono]="s.traGiorni < 0 ? 'male' : 'attenzione'">{{ quando(s.traGiorni) }}</span>
                <a [routerLink]="['/offerte', s._id]">{{ s.numero }}</a> {{ s.titolo }} —
                {{ s.tipo === 'risposta' ? 'risposta al cliente entro il' : 'validità fino al' }} {{ dataIt(s.data) }}
              </li>
            }
          </ul>
        </section>
      }
    }

    <table class="elenco">
      <thead>
        <tr>
          <th>Numero</th>
          <th>Cliente</th>
          <th>Titolo</th>
          <th>Tipo</th>
          <th>Stato</th>
          <th>Responsabile</th>
          <th>Scadenza risposta</th>
          <th class="numero">Giorni</th>
          <th class="numero">Prezzo</th>
          <th class="numero">Margine</th>
        </tr>
      </thead>
      <tbody>
        @for (o of offerte(); track o._id) {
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
            <td>{{ nomeResponsabile(o.responsabile.utenteId) }}</td>
            <td>{{ dataIt(o.scadenzaRisposta) }}</td>
            <td class="numero">{{ giorniTesto(o.giorniConContingenza) }}</td>
            <td class="numero">{{ 'prezzoCentesimi' in o ? euro(o.prezzoCentesimi) : '' }}</td>
            <td class="numero">{{ o.marginePercento != null ? percento(o.marginePercento) : '' }}</td>
          </tr>
        } @empty {
          <tr>
            <td colspan="10" class="tenue">
              @if (caricate()) {
                Nessuna offerta{{ filtrata() ? ' con questi filtri' : '' }}.
              } @else {
                Caricamento…
              }
            </td>
          </tr>
        }
      </tbody>
    </table>
    <p class="nota">Giorni con la contingenza dell'ultima revisione; il valore è il prezzo dell'ultima revisione. Prezzo e margine compaiono solo sulle offerte di cui vedi gli importi.</p>
  `,
  styles: `
    .briciole { margin: 0; font-size: 0.85rem; }
    .numero { text-align: right; font-variant-numeric: tabular-nums; }
    .filtri { display: flex; flex-wrap: wrap; gap: 0.5rem 1rem; align-items: flex-end; margin: 0.5rem 0 1rem; }
    .filtri label { display: grid; gap: 0.2rem; font-size: 0.8rem; color: #5a6478; }
    .filtri select, .filtri input { color: #212529; }
    .filtri .testo input { min-width: 13rem; }
    .pipeline { display: grid; grid-template-columns: repeat(auto-fit, minmax(9.5rem, 1fr)); gap: 0.6rem; margin-bottom: 0.75rem; }
    .tessera { display: grid; gap: 0.1rem; align-content: start; border: 1px solid #d5dbe7; border-radius: 8px; padding: 0.55rem 0.75rem; background: #fff; }
    .tessera.evidenza { background: #f4f7fc; border-color: #b9c7de; }
    .etichetta-t { font-size: 0.78rem; color: #5a6478; }
    .numero-t { font-size: 1.5rem; font-weight: 600; font-variant-numeric: tabular-nums; color: #212529; }
    .valore-t { font-variant-numeric: tabular-nums; color: #212529; }
    .sotto-t { font-size: 0.78rem; color: #5a6478; }
    .scadenze { border: 1px solid #f0d9a8; background: #fffaf0; border-radius: 8px; padding: 0.5rem 0.9rem; margin-bottom: 1rem; }
    .scadenze h2 { font-size: 0.95rem; margin: 0 0 0.3rem; }
    .scadenze ul { margin: 0; padding: 0; list-style: none; display: grid; gap: 0.25rem; font-size: 0.9rem; }
  `,
})
export class OfferteElenco {
  private readonly api = inject(OfferteApiService);
  private readonly comuni = inject(ComuniApiService);
  private readonly sessione = inject(SessioneService);
  private readonly rotta = inject(ActivatedRoute);

  protected readonly euro = euro;
  protected readonly giorniTesto = giorniTesto;
  protected readonly nomeTipo = nomeTipo;
  protected readonly nomePersona = nomePersona;
  protected readonly dataIt = dataIt;
  protected readonly nomiStato = NOMI_STATO;
  protected readonly toni = TONO_STATO;
  protected readonly tipi = TIPI_OFFERTA;
  protected readonly stati = Object.keys(NOMI_STATO) as StatoOfferta[];

  protected readonly puoCreare = computed(() => this.sessione.puo('creareOfferte'));
  protected readonly offerte = signal<OffertaInElenco[]>([]);
  protected readonly pipeline = signal<Pipeline | null>(null);
  protected readonly clienti = signal<VoceAnagrafica[]>([]);
  protected readonly persone = signal<Persona[]>([]);
  protected readonly caricate = signal(false);
  protected readonly errore = signal('');
  /** Filtri della pagina; `filtriAttivi` è la loro copia all'ultima ricerca (la usa anche Scarica). */
  protected f: FiltriElenco = { ...FILTRI_VUOTI };
  protected readonly filtriAttivi = signal<Record<string, string | undefined>>({});
  protected readonly scrive = new Subject<void>();

  protected readonly responsabili = computed(() => this.persone().filter((p) => p.puoEssereResponsabile));
  protected readonly filtrata = computed(() => Object.values(this.filtriAttivi()).some(Boolean));
  /** I valori in euro si mostrano se l'utente vede gli importi di almeno un'offerta dell'elenco. */
  protected readonly conValori = computed(() => this.offerte().some((o) => 'prezzoCentesimi' in o));

  constructor() {
    const errore = (e: unknown) => this.errore.set(messaggioErrore(e));
    this.comuni.voci('clienti').subscribe({ next: (c) => this.clienti.set(c), error: errore });
    this.api.persone().subscribe({ next: (p) => this.persone.set(p), error: errore });
    this.scrive.pipe(debounceTime(400)).subscribe(() => this.carica());
    // Filtri già scelti nell'indirizzo (per esempio ?stato=aperte dalla pagina iniziale).
    const q = this.rotta.snapshot.queryParamMap;
    for (const k of Object.keys(FILTRI_VUOTI) as (keyof FiltriElenco)[]) {
      const v = q.get(k);
      if (v) this.f[k] = v;
    }
    this.carica();
  }

  protected carica() {
    const filtri = Object.fromEntries(Object.entries(this.f).map(([k, v]) => [k, (v as string | undefined)?.trim() || undefined])) as FiltriElenco;
    this.filtriAttivi.set({ ...filtri });
    this.errore.set('');
    forkJoin([this.api.offerte(filtri), this.api.pipeline(filtri)]).subscribe({
      next: ([o, p]) => {
        this.offerte.set(o);
        this.pipeline.set(p);
        this.caricate.set(true);
      },
      error: (e) => this.errore.set(messaggioErrore(e)),
    });
  }

  protected azzera() {
    this.f = { ...FILTRI_VUOTI };
    this.carica();
  }

  protected nomeCliente(id: string) {
    return this.clienti().find((c) => c._id === id)?.ragioneSociale ?? '';
  }

  protected nomeResponsabile(id: string) {
    return nomePersona(this.persone().find((p) => p.id === id));
  }

  protected percento(p: number | null) {
    return p == null ? '—' : `${p.toLocaleString('it-IT', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
  }

  protected quando(g: number) {
    if (g < 0) return g === -1 ? 'ieri' : `da ${-g} giorni`;
    if (g === 0) return 'oggi';
    return g === 1 ? 'domani' : `tra ${g} giorni`;
  }
}
