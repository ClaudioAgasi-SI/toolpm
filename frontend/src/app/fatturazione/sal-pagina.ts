import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import type { Observable } from 'rxjs';
import { PulsanteScarica } from '../consuntivazione/pulsante-scarica';
import { euro } from '../consuntivazione/report-testi';
import { messaggioErrore } from '../core/errori';
import { FatturazioneApiService } from './fatturazione-api.service';
import { corpoSal, dataBreve, NOMI_STATO_RATA, NOMI_STATO_SAL, type Sal } from './modelli';

const oggiIso = () => new Date().toISOString().slice(0, 10);

/**
 * Un SAL per il cliente (fase 6, G5): in bozza il PM corregge data, avanzamento delle attività e complessivo, sceglie
 * se mostrare gli importi e quali rate "Al SAL approvato" sbloccare; poi lo invia, ne registra l'esito (approvato o
 * contestato) e da uno contestato prepara il nuovo SAL. Word senza costi né margini.
 */
@Component({
  selector: 'app-sal-pagina',
  imports: [FormsModule, RouterLink, PulsanteScarica],
  template: `
    @if (sal(); as s) {
      <p class="naviga">
        <a routerLink="/fatturazione/sal" [queryParams]="{ progetto: s.progetto._id }">← SAL di {{ s.progetto.codice }}</a>
        <a [routerLink]="['/fatturazione/progetti', s.progetto._id]">Piano di fatturazione →</a>
      </p>
      <h1>
        SAL n. {{ s.numero }} · {{ s.progetto.codice }} {{ s.progetto.titolo }}
        <span class="stato-sal" [attr.data-stato]="s.stato">{{ nomiStato[s.stato] }}</span>
      </h1>
      @if (s.sostituisce) {
        <p class="tenue">Sostituisce il <a [routerLink]="['/fatturazione/sal', s.sostituisce._id]">SAL n. {{ s.sostituisce.numero }}</a>, contestato.</p>
      }
      @if (s.sostituitoDa) {
        <p class="tenue">Sostituito dal <a [routerLink]="['/fatturazione/sal', s.sostituitoDa._id]">SAL n. {{ s.sostituitoDa.numero }}</a>.</p>
      }
      @if (s.inviatoIl) {
        <p class="tenue">
          Inviato al cliente il {{ dataBreve(s.inviatoIl) }}.
          @if (s.esito) {
            {{ s.stato === 'approvato' ? 'Approvato' : 'Contestato' }} il {{ dataBreve(s.esito.data) }}{{ s.esito.riferimento ? ' — ' + s.esito.riferimento : '' }}{{ s.esito.motivo ? ': ' + s.esito.motivo : '' }}.
          }
        </p>
      }

      <div class="barra">
        @if (s.permessi.modifica) {
          <button type="button" class="primario" [disabled]="!modificato() || inCorso()" (click)="salva()">Salva</button>
        }
        @if (s.permessi.invio) {
          <button type="button" [disabled]="modificato() || inCorso()" (click)="apriInvio()">Inviato al cliente…</button>
        }
        @if (s.permessi.esito) {
          <button type="button" class="primario" (click)="apriEsito('approvato')">Approvato…</button>
          <button type="button" (click)="apriEsito('contestato')">Contestato…</button>
        }
        @if (s.permessi.nuovo) {
          <button type="button" class="primario" [disabled]="inCorso()" (click)="nuovo()">Prepara il nuovo SAL</button>
        }
        @if (s.permessi.elimina) {
          <button type="button" [disabled]="inCorso()" (click)="elimina()">Togli la bozza</button>
        }
        <span class="spazio"></span>
        <app-pulsante-scarica base="/api/fatturazione" [percorso]="'sal/' + s._id + '/esporta'" [voci]="vociWord" etichetta="Scarica" />
      </div>
      @if (modificato()) {
        <p class="avviso">Modifiche non salvate: salva prima di inviare.</p>
      }
      @if (pannello() === 'invio') {
        <div class="pannello" data-pannello="invio">
          <label>Data di invio <input name="inviato-il" type="date" [min]="s.data.slice(0, 10)" [max]="oggi" [(ngModel)]="dataPannello" /></label>
          <span class="tenue">Da qui il SAL non si modifica più; milestone e importi restano quelli alla data del SAL.</span>
          <button type="button" class="primario" [disabled]="!dataPannello || inCorso()" (click)="invia()">Conferma l'invio</button>
          <button type="button" (click)="pannello.set(null)">Indietro</button>
        </div>
      }
      @if (pannello() === 'approvato' || pannello() === 'contestato') {
        <div class="pannello" [attr.data-pannello]="pannello()">
          <label>Data <input name="esito-data" type="date" [min]="(s.inviatoIl ?? '').slice(0, 10)" [max]="oggi" [(ngModel)]="dataPannello" /></label>
          @if (pannello() === 'approvato') {
            <label class="largo">Riferimento dell'approvazione <input name="esito-riferimento" placeholder="es. mail del referente del …" [(ngModel)]="testoPannello" /></label>
          } @else {
            <label class="largo">Motivo della contestazione <input name="esito-motivo" [(ngModel)]="testoPannello" /></label>
          }
          <button type="button" class="primario" [disabled]="!dataPannello || (pannello() === 'contestato' && !testoPannello.trim()) || inCorso()" (click)="esito()">Conferma</button>
          <button type="button" (click)="pannello.set(null)">Indietro</button>
        </div>
      }
      @if (errore()) {
        <p class="errore">{{ errore() }}</p>
      }
      @if (messaggio()) {
        <p class="ok">{{ messaggio() }}</p>
      }

      <section>
        <h2>Avanzamento</h2>
        <div class="campi">
          <label>Data del SAL
            @if (s.permessi.modifica) {
              <input name="data" type="date" [(ngModel)]="dataSal" (ngModelChange)="tocca()" />
            } @else {
              <strong>{{ dataBreve(s.data) }}</strong>
            }
          </label>
          <label>Avanzamento complessivo
            @if (s.permessi.modifica) {
              <span><input name="complessiva" type="number" min="0" max="100" step="1" style="width: 5rem" [(ngModel)]="s.percentualeComplessiva" (ngModelChange)="tocca()" /> %</span>
              <span class="tenue">del progetto oggi: {{ s.percentualeProgetto }}%</span>
            } @else {
              <strong>{{ s.percentualeComplessiva === null ? '—' : s.percentualeComplessiva + '%' }}</strong>
            }
          </label>
        </div>
        <table class="elenco">
          <thead>
            <tr><th style="width: 8rem">Attività</th><th>Descrizione</th><th class="num" style="width: 9rem">Nel SAL</th><th class="num" style="width: 8rem">Oggi</th><th style="width: 3rem"></th></tr>
          </thead>
          <tbody>
            @for (a of s.avanzamento; track a.attivitaId; let i = $index) {
              <tr [attr.data-attivita]="a.codice">
                <td><strong>{{ a.codice }}</strong></td>
                <td>{{ a.descrizione }}</td>
                <td class="num">
                  @if (s.permessi.modifica) {
                    <input type="number" min="0" max="100" step="1" style="width: 5rem" [attr.name]="'perc-' + a.codice" [(ngModel)]="a.percentuale" (ngModelChange)="tocca()" /> %
                  } @else {
                    {{ a.percentuale }}%
                  }
                </td>
                <td class="num tenue">{{ a.percentualeAttuale }}%</td>
                <td>
                  @if (s.permessi.modifica) {
                    <button type="button" title="Togli dal SAL" (click)="togliAttivita(i)">×</button>
                  }
                </td>
              </tr>
            } @empty {
              <tr><td colspan="5" class="tenue">Nessuna attività nel SAL.</td></tr>
            }
          </tbody>
        </table>
        @if (s.permessi.modifica && s.altreAttivita.length) {
          <p>
            <select name="aggiungi-attivita" [(ngModel)]="daAggiungere">
              <option value="">— aggiungi un'attività —</option>
              @for (a of s.altreAttivita; track a.attivitaId) {
                <option [value]="a.attivitaId">{{ a.codice }} {{ a.descrizione }}</option>
              }
            </select>
            <button type="button" [disabled]="!daAggiungere" (click)="aggiungiAttivita()">Aggiungi</button>
          </p>
        }
      </section>

      <section>
        <h2>Milestone {{ s.stato === 'bozza' ? 'alla data del SAL' : '(come erano alla data del SAL)' }}</h2>
        <table class="elenco">
          <thead><tr><th>Milestone</th><th style="width: 9rem">Prevista</th><th style="width: 12rem">Alla data del SAL</th></tr></thead>
          <tbody>
            @for (m of s.milestone; track m.milestoneId) {
              <tr [attr.data-milestone]="m.numero">
                <td>M{{ m.numero }} {{ m.nome }}</td>
                <td>{{ dataBreve(m.dataPrevista) }}</td>
                <td>
                  @if (m.statoAlSal === 'raggiunta') {
                    <span class="raggiunta">Raggiunta il {{ dataBreve(m.dataEffettiva) }}</span>
                  } @else if (m.inRitardo) {
                    <span class="ritardo">Da raggiungere, in ritardo</span>
                  } @else {
                    Da raggiungere
                  }
                </td>
              </tr>
            } @empty {
              <tr><td colspan="3" class="tenue">Nessuna milestone di progetto (si pianificano nella pagina del progetto).</td></tr>
            }
          </tbody>
        </table>
      </section>

      @if (s.permessi.vedeEuro) {
        <section>
          <h2>Importi e rate</h2>
          <label class="spunta">
            <input type="checkbox" name="mostra-importi" [disabled]="!s.permessi.modifica" [(ngModel)]="s.mostraImporti" (ngModelChange)="tocca()" />
            Mostra al cliente maturato e fatturato alla data del SAL
          </label>
          @if (s.importi; as i) {
            <p class="importi">Maturato <strong>{{ euro(i.maturatoCentesimi) }}</strong> · già fatturato <strong>{{ euro(i.fatturatoCentesimi) }}</strong>{{ s.stato === 'bozza' ? ' (calcolati ora, si fissano all\\'invio)' : '' }}</p>
          }
          <h3>Rate che il SAL approvato rende da fatturare</h3>
          <table class="elenco">
            <thead><tr><th style="width: 3rem"></th><th>Rata</th><th style="width: 9rem">Data prevista</th><th class="num" style="width: 9rem">Importo</th><th style="width: 9rem">Stato</th></tr></thead>
            <tbody>
              @for (r of s.rate ?? []; track r._id) {
                <tr [attr.data-rata]="r.accordo + '-' + r.numero">
                  <td><input type="checkbox" [attr.name]="'rata-' + r._id" [disabled]="!s.permessi.modifica" [checked]="rateScelte().includes(r._id)" (change)="scegliRata(r._id)" /></td>
                  <td>{{ r.accordo }} · rata {{ r.numero }}{{ r.descrizione ? ' · ' + r.descrizione : '' }}</td>
                  <td>{{ dataBreve(r.dataPrevista) }}</td>
                  <td class="num">{{ euro(r.importoCentesimi) }}</td>
                  <td>{{ nomiStatoRata[r.stato] }}</td>
                </tr>
              } @empty {
                <tr><td colspan="5" class="tenue">Nessuna rata con la condizione "Al SAL approvato" libera: si sceglie nel piano di fatturazione.</td></tr>
              }
            </tbody>
          </table>
        </section>
      }

      <section>
        <h2>Note</h2>
        @if (s.permessi.modifica) {
          <textarea name="note" rows="3" [(ngModel)]="s.note" (ngModelChange)="tocca()"></textarea>
        } @else {
          <p>{{ s.note ?? '—' }}</p>
        }
      </section>
    } @else if (errore()) {
      <p class="errore">{{ errore() }}</p>
    } @else {
      <p class="tenue">Caricamento…</p>
    }
  `,
  styles: `
    .naviga { display: flex; gap: 1.5rem; margin: 0 0 0.25rem; }
    h1 { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
    .stato-sal { display: inline-block; padding: 1px 10px; border-radius: 10px; font-size: 0.85rem; font-weight: 500; background: #f1f3f5; color: #495057; }
    .stato-sal[data-stato='inviato'] { background: #e7f5ff; color: #1864ab; }
    .stato-sal[data-stato='approvato'] { background: #ebfbee; color: #2b8a3e; }
    .stato-sal[data-stato='contestato'] { background: #fff4e6; color: #d9480f; }
    .barra { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin: 0.75rem 0; }
    .spazio { flex: 1; }
    .pannello { display: flex; flex-wrap: wrap; gap: 0.5rem 0.75rem; align-items: flex-end; padding: 0.5rem 0.75rem; background: #f8f9fb; border: 1px solid #d5dbe7; border-radius: 6px; margin-bottom: 0.5rem; }
    .pannello label { display: flex; flex-direction: column; font-size: 0.85rem; color: #5a6478; gap: 2px; }
    .pannello label.largo { flex: 1; min-width: 16rem; }
    .campi { display: flex; flex-wrap: wrap; gap: 2rem; margin-bottom: 0.75rem; }
    .campi label { display: flex; flex-direction: column; gap: 4px; font-size: 0.9rem; color: #5a6478; }
    .spunta { display: flex; gap: 8px; align-items: center; }
    .importi { margin: 0.5rem 0 1rem; }
    .raggiunta { color: #2b8a3e; }
    .ritardo { color: #c92a2a; }
    .avviso { color: #d9480f; }
    .ok { color: #2b8a3e; }
    textarea { width: 100%; max-width: 760px; }
    section { margin-top: 1.25rem; }
  `,
})
export class SalPagina {
  private readonly api = inject(FatturazioneApiService);
  private readonly router = inject(Router);

  readonly id = input.required<string>();

  protected readonly euro = euro;
  protected readonly dataBreve = dataBreve;
  protected readonly nomiStato = NOMI_STATO_SAL;
  protected readonly nomiStatoRata = NOMI_STATO_RATA;
  protected readonly oggi = oggiIso();
  protected readonly vociWord = [{ formato: 'docx', etichetta: 'Word (.docx)' }];

  protected readonly sal = signal<Sal | null>(null);
  protected readonly rateScelte = signal<string[]>([]);
  protected readonly modificato = signal(false);
  protected readonly errore = signal('');
  protected readonly messaggio = signal('');
  protected readonly inCorso = signal(false);
  protected readonly pannello = signal<'invio' | 'approvato' | 'contestato' | null>(null);
  protected dataSal = '';
  protected dataPannello = '';
  protected testoPannello = '';
  protected daAggiungere = '';

  protected readonly bozza = computed(() => this.sal()?.stato === 'bozza');

  constructor() {
    // Passando da un SAL all'altro (sostituito, nuovo) la pagina resta la stessa: si ricarica quando cambia l'id.
    effect(() => {
      this.id();
      untracked(() => this.carica());
    });
  }

  private mostra(s: Sal) {
    this.errore.set('');
    this.sal.set(s);
    this.dataSal = s.data.slice(0, 10);
    this.rateScelte.set((s.rate ?? []).filter((r) => r.scelta).map((r) => r._id));
    this.modificato.set(false);
    this.pannello.set(null);
  }

  protected carica() {
    this.api.dettaglioSal(this.id()).subscribe({ next: (s) => this.mostra(s), error: (e) => this.errore.set(messaggioErrore(e)) });
  }

  protected tocca() {
    this.modificato.set(true);
    this.messaggio.set('');
  }

  protected togliAttivita(i: number) {
    const s = this.sal()!;
    const [a] = s.avanzamento.splice(i, 1);
    s.altreAttivita.push({ attivitaId: a.attivitaId, codice: a.codice, descrizione: a.descrizione, percentualeAttuale: a.percentualeAttuale });
    this.tocca();
  }

  protected aggiungiAttivita() {
    const s = this.sal()!;
    const i = s.altreAttivita.findIndex((a) => a.attivitaId === this.daAggiungere);
    if (i < 0) return;
    const [a] = s.altreAttivita.splice(i, 1);
    s.avanzamento.push({ ...a, percentuale: a.percentualeAttuale });
    this.daAggiungere = '';
    this.tocca();
  }

  protected scegliRata(id: string) {
    this.rateScelte.update((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]));
    this.tocca();
  }

  protected salva() {
    const s = this.sal()!;
    this.esegui(this.api.salvaSal(s._id, corpoSal({ ...s, data: this.dataSal }, this.rateScelte())), 'SAL salvato.');
  }

  protected invia() {
    const s = this.sal()!;
    this.esegui(this.api.inviaSal(s._id, s.versione, this.dataPannello), 'SAL segnato come inviato al cliente.');
  }

  protected apriInvio() {
    this.dataPannello = this.oggi;
    this.pannello.set('invio');
  }

  protected apriEsito(esito: 'approvato' | 'contestato') {
    this.dataPannello = this.oggi;
    this.testoPannello = '';
    this.pannello.set(esito);
  }

  protected esito() {
    const s = this.sal()!;
    const esito = this.pannello() as 'approvato' | 'contestato';
    const testo = this.testoPannello.trim() || null;
    this.esegui(
      this.api.esitoSal(s._id, { versione: s.versione, esito, data: this.dataPannello, ...(esito === 'approvato' ? { riferimento: testo } : { motivo: testo }) }),
      esito === 'approvato' ? 'SAL approvato: le rate scelte sono da fatturare.' : 'SAL contestato: prepara il nuovo SAL.',
    );
  }

  protected nuovo() {
    this.inCorso.set(true);
    this.api.nuovoSal(this.sal()!._id).subscribe({
      next: (s) => {
        this.inCorso.set(false);
        void this.router.navigate(['/fatturazione/sal', s._id]);
      },
      error: (e) => {
        this.inCorso.set(false);
        this.errore.set(messaggioErrore(e));
      },
    });
  }

  protected elimina() {
    const s = this.sal()!;
    this.inCorso.set(true);
    this.api.eliminaSal(s._id).subscribe({
      next: () => void this.router.navigate(['/fatturazione/sal'], { queryParams: { progetto: s.progetto._id } }),
      error: (e) => {
        this.inCorso.set(false);
        this.errore.set(messaggioErrore(e));
      },
    });
  }

  private esegui(o: Observable<Sal>, messaggio: string) {
    this.inCorso.set(true);
    this.errore.set('');
    o.subscribe({
      next: (s) => {
        this.inCorso.set(false);
        this.mostra(s);
        this.messaggio.set(messaggio);
      },
      error: (e) => {
        this.inCorso.set(false);
        this.errore.set(messaggioErrore(e));
      },
    });
  }
}
