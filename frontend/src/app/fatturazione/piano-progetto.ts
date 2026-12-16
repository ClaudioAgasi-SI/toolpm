import { RiepilogoFatturazione } from './riepilogo-fatturazione';
import { Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import type { Observable } from 'rxjs';
import { ComuniApiService } from '../comuni/comuni-api.service';
import { messaggioErrore } from '../core/errori';
import { euro } from '../consuntivazione/report-testi';
import { FatturazioneApiService } from './fatturazione-api.service';
import {
  dataBreve,
  type Modalita,
  NOMI_CONDIZIONE,
  NOMI_MODALITA,
  NOMI_PERIODICITA,
  NOMI_STATO_RATA,
  type Rata,
  type VistaPiano,
} from './modelli';
import { type AccordoForm, CON_RATE_MANUALI, corpoDaForm, formDaVista, importoRataForm, nuovaRata, nuovoAccordo, type RataForm } from './piano-form';

/**
 * Piano di fatturazione del progetto (fase 6, G2): accordi nelle quattro modalità con le loro rate. In bozza lo
 * prepara il PM del progetto (o un PMSenior) e lo conferma quando le rate fanno il valore; confermato lo correggono
 * anche i controller. Le rate già da fatturare, fatturate o dei canoni si vedono e non si modificano qui; le rate
 * dei canoni si tolgono una per una. Chi non vede gli euro (il TL) vede accordi, rate e date senza importi.
 */
@Component({
  selector: 'app-piano-progetto',
  imports: [FormsModule, RouterLink, RiepilogoFatturazione],
  template: `
    @if (vista(); as v) {
      <p class="naviga">
        <a routerLink="/fatturazione/progetti">← Tutti i piani</a>
        <a [routerLink]="['/comuni/progetti', v.progetto._id]">Pagina del progetto →</a>
        @if (v.permessi.vedeEuro && v.piano?.stato === 'confermato') {
          <a routerLink="/fatturazione/da-fatturare" [queryParams]="{ testo: v.progetto.codice, stato: 'tutte' }">Rate in Da fatturare →</a>
        }
        <a routerLink="/fatturazione/sal" [queryParams]="{ progetto: v.progetto._id }">SAL per il cliente →</a>
      </p>
      <h1>
        Piano di fatturazione — {{ v.progetto.codice }} {{ v.progetto.titolo }}
        @if (v.piano) {
          <span class="stato" [attr.data-stato]="v.piano.stato">{{ v.piano.stato === 'bozza' ? 'In bozza' : 'Confermato' }}</span>
        }
      </h1>
      @if (v.offerta) {
        <p class="tenue">Nato dall'offerta <a [routerLink]="['/offerte', v.offerta._id]">{{ v.offerta.numero }}</a>.</p>
      }
      @if (v.piano?.conferma; as c) {
        <p class="tenue">Confermato il {{ dataBreve(c.il) }}.</p>
      }
      @if (errore()) {
        <p class="errore">{{ errore() }}</p>
      }
      @if (v.problemi?.length && v.piano?.stato === 'bozza') {
        <div class="problemi">
          <strong>Per confermare il piano:</strong>
          <ul>
            @for (p of v.problemi; track p) {
              <li>{{ p }}</li>
            }
          </ul>
        </div>
      }

      @if (modificabile()) {
        <div class="barra">
          <button type="button" class="primario" [disabled]="!modificato() || inCorso()" (click)="salva()">Salva</button>
          @if (modificato()) {
            <button type="button" (click)="ricarica()">Annulla le modifiche</button>
            <span class="tenue">Modifiche non salvate</span>
          }
          @if (v.permessi.conferma) {
            <button type="button" class="conferma" [disabled]="modificato() || !!v.problemi?.length || inCorso()" (click)="conferma()">Conferma il piano</button>
          }
          <span class="aggiungi">
            Aggiungi un accordo:
            @for (m of modalita; track m) {
              <button type="button" (click)="aggiungiAccordo(m)">{{ nomiModalita[m] }}</button>
            }
          </span>
        </div>
      }

      @if (v.piano?.stato === 'confermato' && !modificato()) {
        <app-riepilogo-fatturazione [progettoId]="v.progetto._id" />
      }

      @if (!v.piano && !accordi.length) {
        <p class="vuoto">
          Il progetto non ha ancora un piano di fatturazione.
          @if (modificabile()) {
            Aggiungi un accordo per cominciare.
          }
        </p>
      }

      @for (a of accordi; track a; let i = $index) {
        <section class="blocco accordo" [attr.data-accordo]="a.nome">
          <header>
            <span class="modalita">{{ nomiModalita[a.modalita] }}</span>
            @if (modificabile()) {
              <input class="nome" [attr.name]="'nome-' + i" [(ngModel)]="a.nome" (ngModelChange)="tocca()" />
              <button type="button" class="togli" (click)="togliAccordo(i)">Togli l'accordo</button>
            } @else {
              <h2>{{ a.nome }}</h2>
            }
          </header>

          <div class="campi">
            @if (euroVisibili() && a.modalita !== 'canone') {
              <label>
                {{ a.modalita === 'consuntivo' ? 'Valore stimato (€)' : a.modalita === 'pacchetto' ? 'Prezzo del pacchetto (€)' : 'Valore (€)' }}
                <input type="number" step="0.01" min="0" [attr.name]="'valore-' + i" [(ngModel)]="a.valoreEuro" (ngModelChange)="tocca()" [disabled]="!modificabile()" />
              </label>
            }
            @if (a.modalita === 'pacchetto') {
              <label>
                Giornate acquistate
                <input type="number" step="0.5" min="0" [attr.name]="'giornate-' + i" [(ngModel)]="a.giornateAcquistate" (ngModelChange)="tocca()" [disabled]="!modificabile()" />
              </label>
              @if (euroVisibili() && a.valoreEuro && a.giornateAcquistate) {
                <span class="calcolo">{{ euro(round((a.valoreEuro * 100) / a.giornateAcquistate)) }} a giornata</span>
              }
            }
            @if (a.modalita === 'consuntivo') {
              <label>
                Sconto (%)
                <input type="number" step="0.1" min="0" max="100" [attr.name]="'sconto-' + i" [(ngModel)]="a.scontoPercento" (ngModelChange)="tocca()" [disabled]="!modificabile()" />
              </label>
              <label>
                Tetto (giornate)
                <input type="number" step="0.5" min="0" [attr.name]="'tettog-' + i" [(ngModel)]="a.tettoGiornate" (ngModelChange)="tocca()" [disabled]="!modificabile()" />
              </label>
              @if (euroVisibili()) {
                <label>
                  Tetto (€)
                  <input type="number" step="0.01" min="0" [attr.name]="'tettoe-' + i" [(ngModel)]="a.tettoEuro" (ngModelChange)="tocca()" [disabled]="!modificabile()" />
                </label>
              }
            }
            @if (a.modalita === 'canone') {
              @if (euroVisibili()) {
                <label>
                  Canone per periodo (€)
                  <input type="number" step="0.01" min="0" [attr.name]="'canone-' + i" [(ngModel)]="a.canone.importoEuro" (ngModelChange)="tocca()" [disabled]="!modificabile()" />
                </label>
              }
              <label>
                Periodicità
                <select [attr.name]="'periodicita-' + i" [(ngModel)]="a.canone.periodicita" (ngModelChange)="tocca()" [disabled]="!modificabile()">
                  @for (p of periodicita; track p) {
                    <option [value]="p">{{ nomiPeriodicita[p] }}</option>
                  }
                </select>
              </label>
              <label>
                Fatturazione
                <select [attr.name]="'anticipato-' + i" [(ngModel)]="a.canone.anticipato" (ngModelChange)="tocca()" [disabled]="!modificabile()">
                  <option [ngValue]="true">anticipata (a inizio periodo)</option>
                  <option [ngValue]="false">posticipata (a fine periodo)</option>
                </select>
              </label>
            }
            <label>
              {{ a.modalita === 'canone' ? 'Dal' : 'Valido dal' }}
              <input type="date" [attr.name]="'dal-' + i" [(ngModel)]="a.dal" (ngModelChange)="tocca()" [disabled]="!modificabile()" />
            </label>
            <label>
              {{ a.modalita === 'canone' ? 'Al (vuoto = senza fine)' : 'al' }}
              <input type="date" [attr.name]="'al-' + i" [(ngModel)]="a.al" (ngModelChange)="tocca()" [disabled]="!modificabile()" />
            </label>
          </div>

          @if (a.modalita === 'consuntivo' || a.modalita === 'pacchetto') {
            <div class="tariffe">
              <h3>Tariffe di vendita per ruolo {{ a.modalita === 'pacchetto' ? '(facoltative)' : '' }}</h3>
              @if (euroVisibili()) {
                <table class="elenco">
                  <tbody>
                    @for (t of a.tariffe; track $index; let j = $index) {
                      <tr>
                        <td>
                          <select [attr.name]="'ruolo-' + i + '-' + j" [(ngModel)]="t.ruoloId" (ngModelChange)="tocca()" [disabled]="!modificabile()">
                            <option value="">— ruolo —</option>
                            @for (r of ruoli(); track r._id) {
                              <option [value]="r._id">{{ r.codice }} · {{ r.descrizione }}</option>
                            }
                          </select>
                        </td>
                        <td style="width: 12rem">
                          <input type="number" step="0.01" min="0" placeholder="€ al giorno" [attr.name]="'tariffa-' + i + '-' + j" [(ngModel)]="t.euroGiorno" (ngModelChange)="tocca()" [disabled]="!modificabile()" />
                        </td>
                        <td style="width: 3rem">
                          @if (modificabile()) {
                            <button type="button" (click)="a.tariffe.splice(j, 1); tocca()">×</button>
                          }
                        </td>
                      </tr>
                    } @empty {
                      <tr><td class="tenue">Nessuna tariffa.</td></tr>
                    }
                  </tbody>
                </table>
                @if (modificabile()) {
                  <button type="button" (click)="a.tariffe.push({ ruoloId: '', euroGiorno: null }); tocca()">+ Tariffa</button>
                }
              } @else {
                <p class="tenue">{{ a.tariffe.length }} ruoli con tariffa.</p>
              }
            </div>
          }

          @if (conRateManuali(a.modalita)) {
            <h3>Rate</h3>
            <table class="elenco rate">
              <thead>
                <tr>
                  <th style="width: 3rem">N.</th>
                  <th>Descrizione</th>
                  <th style="width: 13rem">Quanto</th>
                  @if (euroVisibili()) {
                    <th class="num" style="width: 9rem">Importo</th>
                  }
                  <th style="width: 10rem">Data prevista</th>
                  <th style="width: 16rem">Quando diventa da fatturare</th>
                  <th style="width: 7rem">Stato</th>
                  <th style="width: 3rem"></th>
                </tr>
              </thead>
              <tbody>
                @for (r of rateFisse(a); track r._id) {
                  <tr class="fissa" [attr.data-rata]="r.numero">
                    <td>{{ r.numero }}</td>
                    <td>{{ r.descrizione }}</td>
                    <td>{{ r.percentuale !== null ? r.percentuale + '%' : '' }}</td>
                    @if (euroVisibili()) {
                      <td class="num">{{ euro(r.importoCentesimi) }}</td>
                    }
                    <td>{{ dataBreve(r.dataPrevista) }}</td>
                    <td>{{ testoCondizione(r) }}</td>
                    <td>
                      <span class="stato-rata" [attr.data-stato]="r.stato">{{ nomiStatoRata[r.stato] }}</span>
                      @if (dettaglioStato(r); as d) {
                        <div class="tenue">{{ d }}</div>
                      }
                    </td>
                    <td></td>
                  </tr>
                }
                @for (r of a.rate; track r; let j = $index) {
                  <tr [attr.data-rata]="r.numero ?? 'nuova'">
                    <td>{{ r.numero ?? '' }}</td>
                    @if (modificabile()) {
                      <td><input [attr.name]="'descr-' + i + '-' + j" placeholder="es. Alla firma" [(ngModel)]="r.descrizione" (ngModelChange)="tocca()" /></td>
                      <td class="quanto">
                        <select [attr.name]="'tipo-' + i + '-' + j" [(ngModel)]="r.tipo" (ngModelChange)="tocca()">
                          <option value="percentuale">%</option>
                          @if (euroVisibili()) {
                            <option value="importo">€</option>
                          }
                        </select>
                        @if (r.tipo === 'percentuale') {
                          <input type="number" step="0.01" min="0" max="100" [attr.name]="'perc-' + i + '-' + j" [(ngModel)]="r.percentuale" (ngModelChange)="tocca()" />
                        } @else {
                          <input type="number" step="0.01" min="0" [attr.name]="'imp-' + i + '-' + j" [(ngModel)]="r.importoEuro" (ngModelChange)="tocca()" />
                        }
                      </td>
                    } @else {
                      <td>{{ r.descrizione }}</td>
                      <td>{{ r.tipo === 'percentuale' ? r.percentuale + '%' : '' }}</td>
                    }
                    @if (euroVisibili()) {
                      <td class="num">{{ euro(importoRata(a, r)) }}</td>
                    }
                    <td>
                      @if (modificabile()) {
                        <input type="date" [attr.name]="'data-' + i + '-' + j" [(ngModel)]="r.dataPrevista" (ngModelChange)="tocca()" />
                      } @else {
                        {{ r.dataPrevista ? dataBreve(r.dataPrevista + 'T00:00:00Z') : '' }}
                      }
                    </td>
                    <td>
                      @if (modificabile()) {
                        <select [attr.name]="'cond-' + i + '-' + j" [(ngModel)]="r.condizione" (ngModelChange)="tocca()">
                          <option value="data">{{ nomiCondizione.data }}</option>
                          <option value="viaLibera">{{ nomiCondizione.viaLibera }}</option>
                          <option value="milestone">Legata a una milestone</option>
                          <option value="sal">Al SAL approvato</option>
                        </select>
                        @if (r.condizione === 'milestone') {
                          <select [attr.name]="'ms-' + i + '-' + j" [(ngModel)]="r.milestoneId" (ngModelChange)="tocca()">
                            <option value="">— milestone —</option>
                            @for (m of milestoneScegliibili(); track m._id) {
                              <option [value]="m._id">M{{ m.numero }} {{ m.nome }}</option>
                            }
                          </select>
                        }
                      } @else {
                        {{ r.condizione === 'milestone' ? 'Milestone ' + nomeMilestone(r.milestoneId) : nomiCondizione[r.condizione] }}
                      }
                    </td>
                    <td><span class="stato-rata" data-stato="prevista">{{ r.numero === null ? 'Nuova' : 'Prevista' }}</span></td>
                    <td class="azioni">
                      @if (salvata(a, r.numero); as s) {
                        @if (s.azioni?.viaLibera && !modificato()) {
                          <button type="button" title="La rata diventa da fatturare" [disabled]="inCorso()" (click)="viaLibera(s)">Via libera</button>
                        }
                      }
                      @if (modificabile()) {
                        <button type="button" title="Togli la rata" (click)="a.rate.splice(j, 1); tocca()">×</button>
                      }
                    </td>
                  </tr>
                }
                @if (!a.rate.length && !rateFisse(a).length) {
                  <tr><td colspan="8" class="tenue">Nessuna rata.</td></tr>
                }
              </tbody>
            </table>
            @if (modificabile()) {
              <button type="button" (click)="aggiungiRata(a)">+ Rata</button>
            }
            @if (euroVisibili()) {
              <p class="totale" [class.ok]="totaleRate(a) === valore(a)" [class.differenza]="totaleRate(a) !== valore(a)">
                Le rate fanno {{ euro(totaleRate(a)) }} su un valore di {{ euro(valore(a)) }}
                @if (totaleRate(a) !== valore(a)) {
                  (mancano {{ euro(valore(a) - totaleRate(a)) }})
                }
              </p>
            }
          }

          @if (a.modalita === 'canone') {
            <h3>Rate del canone</h3>
            <p class="nota">Si generano da sole per i prossimi mesi; una rata si toglie se il canone non prosegue, oppure si mette la data di fine.</p>
            <table class="elenco rate">
              <thead>
                <tr>
                  <th style="width: 3rem">N.</th>
                  <th>Periodo</th>
                  <th style="width: 10rem">Data prevista</th>
                  @if (euroVisibili()) {
                    <th class="num" style="width: 9rem">Importo</th>
                  }
                  <th style="width: 7rem">Stato</th>
                  <th style="width: 22rem"></th>
                </tr>
              </thead>
              <tbody>
                @for (r of rateSalvate(a); track r._id) {
                  <tr [attr.data-rata]="r.numero" [class.disattivo]="r.stato === 'annullata'">
                    <td>{{ r.numero }}</td>
                    <td>{{ r.periodo ? dataBreve(r.periodo.dal) + ' – ' + dataBreve(r.periodo.al) : '' }}</td>
                    <td>{{ dataBreve(r.dataPrevista) }}</td>
                    @if (euroVisibili()) {
                      <td class="num">{{ euro(r.importoCentesimi) }}</td>
                    }
                    <td>
                      <span class="stato-rata" [attr.data-stato]="r.stato">{{ nomiStatoRata[r.stato] }}</span>
                      @if (dettaglioStato(r); as d) {
                        <div class="tenue">{{ d }}</div>
                      }
                    </td>
                    <td class="azioni">
                      @if (r.azioni?.viaLibera && !modificato() && rataDaTogliere() !== r._id) {
                        <button type="button" title="La rata diventa da fatturare" [disabled]="inCorso()" (click)="viaLibera(r)">Via libera</button>
                      }
                      @if (v.permessi.annullaRata && !modificato()) {
                        @if (r.stato === 'prevista' || r.stato === 'daFatturare') {
                          @if (rataDaTogliere() === r._id) {
                            <input [attr.name]="'motivo-' + r._id" placeholder="Motivo" [(ngModel)]="motivo" />
                            <button type="button" class="primario" [disabled]="!motivo.trim() || inCorso()" (click)="togliRata(r)">Conferma</button>
                            <button type="button" (click)="rataDaTogliere.set(null)">Indietro</button>
                          } @else {
                            <button type="button" (click)="apriTogli(r)">Togli</button>
                          }
                        } @else if (r.stato === 'annullata') {
                          <button type="button" (click)="ripristinaRata(r)">Rimetti</button>
                        }
                      }
                    </td>
                  </tr>
                } @empty {
                  <tr><td colspan="6" class="tenue">{{ a._id ? 'Nessuna rata nel periodo.' : 'Le rate compaiono al salvataggio.' }}</td></tr>
                }
              </tbody>
            </table>
          }

          @if (a.modalita === 'consuntivo') {
            <p class="nota">Le rate a consuntivo nascono alla chiusura di ogni mese, dalle ore approvate (blocco G4).</p>
            @if (rateSalvate(a).length) {
              <p class="tenue">{{ rateSalvate(a).length }} rate mensili.</p>
            }
          }

          @if (modificabile() || a.note) {
            <label class="note">
              Note
              <textarea [attr.name]="'note-' + i" rows="2" [(ngModel)]="a.note" (ngModelChange)="tocca()" [disabled]="!modificabile()"></textarea>
            </label>
          }
        </section>
      }
    } @else if (errore()) {
      <p class="errore">{{ errore() }}</p>
    } @else {
      <p class="tenue">Caricamento…</p>
    }
  `,
  styles: `
    .naviga { display: flex; justify-content: space-between; }
    .stato { display: inline-block; padding: 1px 8px; border-radius: 10px; font-size: 0.8rem; vertical-align: middle; background: #fff4e6; color: #d9480f; }
    .stato[data-stato='confermato'] { background: #ebfbee; color: #2b8a3e; }
    .problemi { border: 1px solid #ffc078; background: #fff9db; border-radius: 8px; padding: 0.5rem 1rem; margin: 0.75rem 0; }
    .problemi ul { margin: 0.25rem 0 0; }
    .barra { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 0.75rem 0; position: sticky; top: 0; background: var(--sfondo); padding: 6px 0; z-index: 2; }
    .barra .aggiungi { margin-left: auto; color: var(--testo-tenue); }
    .barra .aggiungi button { margin-left: 4px; }
    .vuoto { padding: 1rem; border: 1px dashed var(--bordo); border-radius: 8px; color: var(--testo-tenue); }
    .accordo header { display: flex; align-items: center; gap: 10px; margin-bottom: 0.5rem; }
    .accordo header h2 { margin: 0; }
    .accordo header .nome { font-size: 1.1rem; font-weight: 600; flex: 1; }
    .modalita { font-size: 0.8rem; padding: 2px 8px; border-radius: 10px; background: #edf2ff; color: #364fc7; white-space: nowrap; }
    .campi { display: flex; flex-wrap: wrap; gap: 10px 16px; align-items: flex-end; }
    .campi label, .note { display: flex; flex-direction: column; font-size: 0.85rem; color: var(--testo-tenue); gap: 2px; }
    .campi input, .campi select { min-width: 10rem; }
    .calcolo { color: var(--testo-tenue); font-size: 0.85rem; padding-bottom: 6px; }
    .note { margin-top: 0.75rem; }
    .note textarea { width: 100%; box-sizing: border-box; }
    h3 { font-size: 0.95rem; margin: 1rem 0 0.25rem; }
    .num { text-align: right; white-space: nowrap; }
    .quanto { display: flex; gap: 4px; }
    .quanto select { width: 4rem !important; }
    tr.fissa td { color: var(--testo-tenue); }
    .stato-rata { display: inline-block; padding: 1px 8px; border-radius: 10px; font-size: 0.8rem; background: #f1f3f5; color: #495057; }
    .stato-rata[data-stato='daFatturare'] { background: #fff4e6; color: #d9480f; }
    .stato-rata[data-stato='fatturata'] { background: #ebfbee; color: #2b8a3e; }
    .stato-rata[data-stato='annullata'] { background: #f1f3f5; color: #adb5bd; text-decoration: line-through; }
    .totale { margin: 0.5rem 0 0; }
    .totale.ok { color: #2b8a3e; }
    .totale.differenza { color: var(--pericolo); }
    .azioni { white-space: nowrap; }
    .azioni input { width: 12rem; margin-right: 4px; }
  `,
})
export class PianoProgetto {
  private readonly api = inject(FatturazioneApiService);
  private readonly comuni = inject(ComuniApiService);
  protected readonly euro = euro;
  protected readonly dataBreve = dataBreve;
  protected readonly round = Math.round;
  protected readonly nomiModalita = NOMI_MODALITA;
  protected readonly nomiPeriodicita = NOMI_PERIODICITA;
  protected readonly nomiStatoRata = NOMI_STATO_RATA;
  protected readonly nomiCondizione = NOMI_CONDIZIONE;
  protected readonly modalita: Modalita[] = ['corpo', 'consuntivo', 'pacchetto', 'canone'];
  protected readonly periodicita = ['mensile', 'trimestrale', 'semestrale', 'annuale'] as const;

  /** Id del progetto, dalla rotta. */
  readonly id = input.required<string>();

  protected readonly vista = signal<VistaPiano | null>(null);
  protected readonly errore = signal('');
  protected readonly inCorso = signal(false);
  protected readonly ruoli = signal<{ _id: string; codice: string; descrizione: string }[]>([]);
  protected readonly modificato = signal(false);
  protected readonly rataDaTogliere = signal<string | null>(null);
  protected accordi: AccordoForm[] = [];
  protected motivo = '';

  protected readonly modificabile = computed(() => Boolean(this.vista()?.permessi.modifica));
  protected readonly euroVisibili = computed(() => Boolean(this.vista()?.permessi.vedeEuro));
  protected readonly milestoneScegliibili = computed(() => (this.vista()?.milestone ?? []).filter((m) => m.stato !== 'annullata'));

  constructor() {
    this.comuni.voci('ruoli', true).subscribe({ next: (r) => this.ruoli.set(r.map((x) => ({ _id: x._id!, codice: x.codice, descrizione: x.descrizione ?? '' }))), error: () => {} });
  }

  ngOnInit() {
    this.ricarica();
  }

  protected ricarica() {
    this.errore.set('');
    this.api.piano(this.id()).subscribe({ next: (v) => this.mostra(v), error: (e) => this.errore.set(messaggioErrore(e)) });
  }

  private mostra(v: VistaPiano) {
    this.vista.set(v);
    this.accordi = formDaVista(v);
    this.modificato.set(false);
    this.rataDaTogliere.set(null);
  }

  protected tocca() {
    this.modificato.set(true);
  }

  protected conRateManuali(m: Modalita) {
    return CON_RATE_MANUALI.includes(m);
  }

  protected aggiungiAccordo(m: Modalita) {
    const a = nuovoAccordo(m);
    if (CON_RATE_MANUALI.includes(m)) a.rate = [{ ...nuovaRata(), percentuale: 100 }];
    this.accordi.push(a);
    this.tocca();
  }

  protected togliAccordo(i: number) {
    this.accordi.splice(i, 1);
    this.tocca();
  }

  protected aggiungiRata(a: AccordoForm) {
    a.rate.push(nuovaRata());
    this.tocca();
  }

  /** Rate salvate dell'accordo (per i canoni e i consuntivi). */
  protected rateSalvate(a: AccordoForm): Rata[] {
    return a._id ? (this.vista()?.rate ?? []).filter((r) => r.accordoId === a._id) : [];
  }

  /** Rate a mano che non si modificano più (da fatturare, fatturate, tolte). */
  protected rateFisse(a: AccordoForm): Rata[] {
    return this.rateSalvate(a).filter((r) => r.stato !== 'prevista');
  }

  protected importoRata(a: AccordoForm, r: RataForm) {
    return importoRataForm(a.valoreEuro, r);
  }

  protected valore(a: AccordoForm) {
    return Math.round((a.valoreEuro ?? 0) * 100);
  }

  /** Rate che contano (le fisse non tolte e quelle in pagina), come il controllo per la conferma. */
  protected totaleRate(a: AccordoForm) {
    const fisse = this.rateFisse(a)
      .filter((r) => r.stato !== 'annullata')
      .reduce((t, r) => t + (r.importoCentesimi ?? 0), 0);
    return fisse + a.rate.reduce((t, r) => t + importoRataForm(a.valoreEuro, r), 0);
  }

  protected nomeMilestone(id: string | null) {
    const m = this.vista()?.milestone.find((x) => x._id === id);
    return m ? `M${m.numero} ${m.nome}` : '';
  }

  protected testoCondizione(r: Rata) {
    return r.condizione === 'milestone' ? `Milestone ${this.nomeMilestone(r.milestoneId)}` : NOMI_CONDIZIONE[r.condizione];
  }

  protected salva() {
    const v = this.vista();
    if (!v) return;
    this.esegui(this.api.salvaPiano(this.id(), corpoDaForm(v.piano?.versione ?? 0, this.accordi)));
  }

  protected conferma() {
    const v = this.vista();
    if (v?.piano) this.esegui(this.api.confermaPiano(this.id(), v.piano.versione));
  }

  protected apriTogli(r: Rata) {
    this.motivo = '';
    this.rataDaTogliere.set(r._id);
  }

  protected togliRata(r: Rata) {
    this.esegui(this.api.annullaRata(r._id, this.motivo.trim()));
  }

  protected ripristinaRata(r: Rata) {
    this.esegui(this.api.ripristinaRata(r._id));
  }

  /** La rata salvata di un accordo con quel numero (per il via libera delle previste in pagina). */
  protected salvata(a: AccordoForm, numero: number | null): Rata | undefined {
    return numero === null ? undefined : this.rateSalvate(a).find((r) => r.numero === numero);
  }

  /** Sotto lo stato: il motivo di chi l'ha tolta, la fattura, o da quando è da fatturare. */
  protected dettaglioStato(r: Rata): string {
    if (r.stato === 'annullata') return r.annullamento?.motivo ?? '';
    if (r.stato === 'fatturata' && r.fattura) return `Fattura ${r.fattura.numero} del ${dataBreve(r.fattura.data)}`;
    if (r.stato === 'daFatturare' && r.pronta) {
      const storni = r.storni?.length ? ` · ${r.storni.length === 1 ? '1 storno' : r.storni.length + ' storni'}` : '';
      return `Dal ${dataBreve(r.pronta.il)}${r.pronta.perche === 'viaLibera' ? ' (via libera)' : ''}${storni}`;
    }
    return '';
  }

  protected viaLibera(r: Rata) {
    this.inCorso.set(true);
    this.errore.set('');
    this.api.viaLibera(r._id, r.versione).subscribe({
      next: () => {
        this.inCorso.set(false);
        this.ricarica();
      },
      error: (e) => {
        this.inCorso.set(false);
        this.errore.set(messaggioErrore(e));
      },
    });
  }

  private esegui(o: Observable<VistaPiano>) {
    this.inCorso.set(true);
    this.errore.set('');
    o.subscribe({
      next: (v) => {
        this.inCorso.set(false);
        this.mostra(v);
      },
      error: (e) => {
        this.inCorso.set(false);
        this.errore.set(messaggioErrore(e));
      },
    });
  }
}
