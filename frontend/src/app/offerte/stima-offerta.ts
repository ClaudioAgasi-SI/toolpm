import { Component, computed, DestroyRef, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import type { Observable } from 'rxjs';
import type { VoceAnagrafica } from '../comuni/modelli';
import { inCentesimi, inEuro } from '../comuni/modelli';
import { messaggioErrore } from '../core/errori';
import {
  type DatiRevisione,
  dataIt,
  euro,
  giorniTesto,
  type GruppoStima,
  NOMI_STATO_REVISIONE,
  nuovoId,
  type PermessiOfferta,
  type Revisione,
  type TipoOfferta,
  type TotaliStima,
} from './modelli';
import { OfferteApiService } from './offerte-api.service';

type StatoSalvataggio = 'salvato' | 'modificato' | 'inCorso' | 'daCorreggere' | 'errore' | 'conflitto';

/** Attesa dopo l'ultima modifica prima del salvataggio automatico. */
const ATTESA_MS = 800;

/**
 * Stima di una revisione (fase 5, blocco F2): gruppi × voci (ruolo, giorni in mezze giornate, descrizione)
 * con aggiunta, riordino ed eliminazione, contingenza, totali per gruppo e per ruolo; a destra, per chi vede
 * gli euro, costo, prezzo da listino, sconto o prezzo a corpo, prezzo e margine con l'avviso sotto il minimo.
 *
 * Le modifiche si salvano da sole poco dopo l'ultima battuta; i totali li calcola il backend a ogni salvataggio.
 * Gli stimatori cambiano solo gruppi e voci. Se qualcun altro ha salvato nel frattempo (409) la pagina lo dice
 * e propone di ricaricare.
 */
@Component({
  selector: 'app-stima-offerta',
  imports: [FormsModule],
  template: `
    <div class="stima" [class.con-riquadro]="permessi().vedeEuro">
      <section>
        <div class="barra">
          <label>
            Contingenza
            <input type="number" name="contingenza" min="0" max="100" step="1" [(ngModel)]="contingenza" (ngModelChange)="cambiato()" [disabled]="!completo()" />
            %
          </label>
          <span class="totale-generale">
            Totale <strong>{{ giorniTesto(totali().giorniConContingenza) }} gg</strong>
            <span class="tenue"> ({{ giorniTesto(totali().giorni) }} gg stimati + contingenza)</span>
          </span>
          <span class="salvataggio" [attr.data-stato]="stato()">{{ testoStato() }}</span>
        </div>
        @if (stato() === 'conflitto') {
          <p class="errore">
            Qualcun altro ha salvato questa stima nel frattempo: le tue ultime modifiche non sono state salvate.
            <button type="button" (click)="ricarica.emit()">Ricarica</button>
          </p>
        } @else if (messaggio()) {
          <p class="errore">{{ messaggio() }}</p>
        }

        @for (g of gruppi(); track g._id; let gi = $index, primo = $first, ultimo = $last) {
          <div class="gruppo">
            <div class="testa-gruppo">
              <input class="nome-gruppo" name="gruppo-{{ g._id }}" placeholder="Nome del gruppo (es. Analisi)" maxlength="120" [(ngModel)]="g.nome" (ngModelChange)="cambiato()" [disabled]="!modificabile()" />
              <span class="giorni-gruppo">{{ giorniTesto(giorniGruppo(g)) }} gg</span>
              @if (modificabile()) {
                <span class="comandi">
                  <button type="button" title="Sposta su" [disabled]="primo" (click)="spostaGruppo(gi, -1)">↑</button>
                  <button type="button" title="Sposta giù" [disabled]="ultimo" (click)="spostaGruppo(gi, 1)">↓</button>
                  <button type="button" title="Elimina il gruppo" (click)="eliminaGruppo(gi)">✕</button>
                </span>
              }
            </div>
            <table class="elenco voci">
              <thead>
                <tr>
                  <th style="width: 34%">Ruolo</th>
                  <th style="width: 7rem" class="numero">Giorni</th>
                  <th>Descrizione</th>
                  @if (modificabile()) {
                    <th style="width: 7.5rem"></th>
                  }
                </tr>
              </thead>
              <tbody>
                @for (v of g.voci; track v._id; let vi = $index, vprima = $first, vultima = $last) {
                  <tr>
                    <td>
                      <select [attr.name]="'ruolo-' + v._id" [(ngModel)]="v.ruoloId" (ngModelChange)="cambiato()" [disabled]="!modificabile()">
                        @for (r of ruoli(); track r._id) {
                          <option [value]="r._id">{{ r.codice }} — {{ r.descrizione }}</option>
                        }
                      </select>
                    </td>
                    <td><input type="number" class="numero" [attr.name]="'giorni-' + v._id" min="0" step="0.5" [(ngModel)]="v.giorni" (ngModelChange)="cambiato()" [disabled]="!modificabile()" /></td>
                    <td><input [attr.name]="'descr-' + v._id" maxlength="500" [ngModel]="v.descrizione ?? ''" (ngModelChange)="v.descrizione = $event; cambiato()" [disabled]="!modificabile()" /></td>
                    @if (modificabile()) {
                      <td class="comandi">
                        <button type="button" title="Sposta su" [disabled]="vprima" (click)="spostaVoce(g, vi, -1)">↑</button>
                        <button type="button" title="Sposta giù" [disabled]="vultima" (click)="spostaVoce(g, vi, 1)">↓</button>
                        <button type="button" title="Elimina la voce" (click)="eliminaVoce(g, vi)">✕</button>
                      </td>
                    }
                  </tr>
                } @empty {
                  <tr><td colspan="4" class="tenue">Nessuna voce.</td></tr>
                }
              </tbody>
            </table>
            @if (modificabile()) {
              <button type="button" class="aggiungi" (click)="aggiungiVoce(g)">+ Voce</button>
            }
          </div>
        } @empty {
          <p class="tenue">La stima è vuota{{ modificabile() ? ': aggiungi un gruppo di lavoro (es. Analisi, Sviluppo, Collaudo).' : '.' }}</p>
        }
        @if (modificabile()) {
          <button type="button" (click)="aggiungiGruppo()">+ Gruppo</button>
        }

        @if (totali().perRuolo.length) {
          <h3>Totali per ruolo</h3>
          <table class="elenco">
            <thead>
              <tr>
                <th>Ruolo</th>
                <th class="numero">Giorni</th>
                <th class="numero">Con contingenza</th>
                @if (permessi().vedeEuro) {
                  <th class="numero">Costo/gg</th>
                  <th class="numero">Costo</th>
                  <th class="numero">Vendita/gg</th>
                  <th class="numero">Prezzo da listino</th>
                }
              </tr>
            </thead>
            <tbody>
              @for (r of totali().perRuolo; track r.ruoloId) {
                <tr>
                  <td>{{ nomeRuolo(r.ruoloId) }}</td>
                  <td class="numero">{{ giorniTesto(r.giorni) }}</td>
                  <td class="numero">{{ giorniTesto(r.giorniConContingenza) }}</td>
                  @if (permessi().vedeEuro) {
                    <td class="numero" [class.mancante]="r.costoCentesimiGiorno == null">{{ r.costoCentesimiGiorno == null ? 'manca' : euro(r.costoCentesimiGiorno) }}</td>
                    <td class="numero">{{ euro(r.costoCentesimi) }}</td>
                    <td class="numero" [class.mancante]="r.venditaCentesimiGiorno == null">{{ r.venditaCentesimiGiorno == null ? 'manca' : euro(r.venditaCentesimiGiorno) }}</td>
                    <td class="numero">{{ euro(r.prezzoListinoCentesimi) }}</td>
                  }
                </tr>
              }
            </tbody>
            <tfoot>
              <tr>
                <th>Totale</th>
                <th class="numero">{{ giorniTesto(totali().giorni) }}</th>
                <th class="numero">{{ giorniTesto(totali().giorniConContingenza) }}</th>
                @if (permessi().vedeEuro) {
                  <th></th>
                  <th class="numero">{{ euro(totali().costoCentesimi) }}</th>
                  <th></th>
                  <th class="numero">{{ euro(totali().prezzoListinoCentesimi) }}</th>
                }
              </tr>
            </tfoot>
          </table>
        }

        <label class="condizioni">
          {{ etichettaCondizioni() }}
          <textarea name="condizioni" rows="3" maxlength="20000" [(ngModel)]="condizioni" (ngModelChange)="cambiato()" [disabled]="!completo()"></textarea>
        </label>
      </section>

      @if (permessi().vedeEuro) {
        <aside class="riquadro">
          <h3>Costo, prezzo e margine</h3>
          <dl>
            <dt>Costo stimato</dt>
            <dd>{{ euro(totali().costoCentesimi) }}</dd>
            <dt>Prezzo da listino</dt>
            <dd>{{ euro(totali().prezzoListinoCentesimi) }}</dd>
            <dt>
              <label for="sconto">Sconto</label>
            </dt>
            <dd><input id="sconto" type="number" name="sconto" min="0" max="100" step="0.5" [(ngModel)]="sconto" (ngModelChange)="cambiato()" [disabled]="!completo()" /> %</dd>
            <dt>Prezzo {{ tipo() === 'corpo' ? 'calcolato' : '' }}</dt>
            <dd>{{ euro(totali().prezzoCalcolatoCentesimi) }}</dd>
            @if (tipo() === 'corpo') {
              <dt><label for="corpo">Prezzo a corpo</label></dt>
              <dd>
                <input id="corpo" type="number" name="corpo" min="0" step="0.01" placeholder="da decidere" [(ngModel)]="prezzoACorpo" (ngModelChange)="cambiato()" [disabled]="!completo()" /> €
              </dd>
            }
            <dt class="forte">Prezzo dell'offerta</dt>
            <dd class="forte">{{ euro(totali().prezzoCentesimi) }}</dd>
            <dt class="forte">Margine</dt>
            <dd class="forte" [class.sotto]="revisione().sottoMargineMinimo">
              {{ euro(totali().margineCentesimi) }}
              @if (totali().marginePercento != null) {
                ({{ percento(totali().marginePercento!) }})
              }
            </dd>
          </dl>
          @if (revisione().sottoMargineMinimo) {
            <p class="pallino avviso" data-tono="attenzione">Sotto il margine minimo del {{ revisione().margineMinimoPercento }}%: l'approvazione chiederà una nota.</p>
          }
          @if (completo() && tipo() === 'corpo' && prezzoACorpo == null && totali().prezzoCalcolatoCentesimi != null) {
            <p class="tenue">A corpo il prezzo calcolato è una proposta: inserisci il prezzo deciso.</p>
          }
          @if (senzaCosto().length) {
            <p class="pallino avviso" data-tono="attenzione">Senza tariffa di costo: {{ senzaCosto().join(', ') }}</p>
          }
          @if (senzaVendita().length) {
            <p class="pallino avviso" data-tono="attenzione">Senza tariffa di vendita: {{ senzaVendita().join(', ') }}</p>
          }
          @if (revisione().dataRiferimento) {
            <p class="nota">Tariffe del {{ dataIt(revisione().dataRiferimento) }}, {{ testoTariffeFisse() }}: un cambio di listino non le tocca.</p>
          } @else {
            <p class="nota">Tariffe valide oggi; {{ testoTariffeOggi() }}.</p>
          }
        </aside>
      }
    </div>
  `,
  styles: `
    .stima { display: grid; gap: 1.5rem; }
    .stima.con-riquadro { grid-template-columns: minmax(0, 1fr) 21rem; align-items: start; }
    .barra { display: flex; align-items: center; gap: 1.25rem; flex-wrap: wrap; margin-bottom: 0.75rem; }
    .barra label { display: inline-flex; align-items: center; gap: 0.4rem; }
    .barra input { width: 4.5rem; }
    .totale-generale { flex: 1; }
    .salvataggio { font-size: 0.8rem; color: #5a6478; }
    .salvataggio[data-stato='conflitto'], .salvataggio[data-stato='errore'], .salvataggio[data-stato='daCorreggere'] { color: #b42318; }
    .gruppo { border: 1px solid #d5dbe7; border-radius: 8px; padding: 0.6rem 0.75rem; margin-bottom: 0.75rem; background: #fff; }
    .testa-gruppo { display: flex; align-items: center; gap: 0.75rem; margin-bottom: 0.4rem; }
    .nome-gruppo { flex: 1; font-weight: 600; }
    .giorni-gruppo { font-variant-numeric: tabular-nums; color: #5a6478; white-space: nowrap; }
    .voci select, .voci input { width: 100%; box-sizing: border-box; }
    .comandi { white-space: nowrap; }
    .comandi button { padding: 2px 7px; }
    .aggiungi { margin-top: 0.4rem; }
    .numero { text-align: right; font-variant-numeric: tabular-nums; }
    .mancante { color: #b4561f; }
    h3 { font-size: 1rem; margin: 1.25rem 0 0.4rem; }
    .condizioni { display: grid; gap: 0.25rem; margin-top: 1rem; font-size: 0.85rem; color: #5a6478; }
    textarea { font: inherit; font-size: 0.9rem; padding: 6px 10px; border: 1px solid #ced4da; border-radius: 6px; color: #212529; }
    .riquadro { border: 1px solid #d5dbe7; border-radius: 8px; padding: 0.75rem 1rem; background: #f8f9fb; position: sticky; top: 1rem; }
    .riquadro h3 { margin-top: 0; }
    dl { display: grid; grid-template-columns: 1fr auto; gap: 0.4rem 0.75rem; margin: 0; align-items: center; }
    dt { color: #5a6478; font-size: 0.85rem; }
    dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
    dd input { width: 5.5rem; text-align: right; }
    .forte { font-weight: 600; color: #212529; }
    dd.sotto { color: #9a5b00; }
    .avviso { display: block; margin: 0.6rem 0 0; white-space: normal; }
  `,
})
export class StimaOfferta {
  private readonly api = inject(OfferteApiService);

  readonly offertaId = input.required<string>();
  readonly revisione = input.required<Revisione>();
  readonly ruoli = input.required<VoceAnagrafica[]>();
  readonly permessi = input.required<PermessiOfferta>();
  readonly tipo = input.required<TipoOfferta>();
  /** Chiede alla pagina di ricaricare l'offerta (dopo un conflitto). */
  readonly ricarica = output<void>();
  /** Revisione salvata, per aggiornare la pagina (es. i giorni nell'intestazione e la versione per l'invio). */
  readonly salvata = output<Revisione>();
  /** Vero quando non ci sono modifiche in attesa di salvataggio (la barra di stato aspetta prima dell'invio). */
  readonly pulita = output<boolean>();
  /**
   * Salvataggio alternativo (fase 7, H3: la stima di una change request sta nella richiesta). Assente = la revisione
   * dell'offerta `offertaId`.
   */
  readonly salvataggio = input<((dati: DatiRevisione) => Observable<Revisione>) | undefined>(undefined);
  /** Testo dello stato quando la stima non si modifica più (di base "Revisione inviata: non si modifica"). */
  readonly testoBloccato = input<string | undefined>(undefined);
  /** Testo sopra il campo delle condizioni. */
  readonly etichettaCondizioni = input("Condizioni (testo per il documento d'offerta)");
  /** Note del riquadro sulle tariffe: fotografate (dopo il passaggio che le fissa) e valide oggi (prima). */
  readonly testoTariffeFisse = input("fotografate all'invio in approvazione");
  readonly testoTariffeOggi = input("dall'invio in approvazione resteranno quelle di quel giorno");

  protected readonly euro = euro;
  protected readonly giorniTesto = giorniTesto;
  protected readonly dataIt = dataIt;

  protected readonly gruppi = signal<GruppoStima[]>([]);
  protected contingenza = 0;
  protected sconto = 0;
  /** Prezzo a corpo in euro (null = non ancora deciso). */
  protected prezzoACorpo: number | null = null;
  protected condizioni = '';

  private readonly ultima = signal<Revisione | null>(null);
  protected readonly stato = signal<StatoSalvataggio>('salvato');
  protected readonly messaggio = signal('');
  private versione = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private inVolo = false;
  private ancora = false;

  /** Totali dell'ultimo salvataggio (o della lettura). */
  protected readonly totali = computed<TotaliStima>(() => (this.ultima() ?? this.revisione()).totali);
  protected readonly modificabile = computed(() => this.permessi().stima && this.revisione().stato === 'bozza');
  protected readonly completo = computed(() => this.permessi().modifica && this.revisione().stato === 'bozza');
  protected readonly senzaCosto = computed(() => (this.totali().ruoliSenzaCosto ?? []).map((id) => this.nomeRuolo(id)));
  protected readonly senzaVendita = computed(() => (this.totali().ruoliSenzaVendita ?? []).map((id) => this.nomeRuolo(id)));
  protected readonly testoStato = computed(() => {
    if (!this.modificabile()) return this.revisione().stato === 'bozza' ? 'Sola lettura' : this.testoBloccato() ?? `Revisione ${NOMI_STATO_REVISIONE[this.revisione().stato].toLowerCase()}: non si modifica`;
    return { salvato: 'Salvato', modificato: 'Modifiche da salvare…', inCorso: 'Salvataggio…', daCorreggere: 'Da correggere', errore: 'Non salvato', conflitto: 'Non salvato' }[this.stato()];
  });

  constructor() {
    // Una revisione nuova dalla pagina (prima lettura o ricarica) sostituisce lo stato locale.
    effect(() => {
      const r = this.revisione();
      untracked(() => this.carica(r));
    });
    effect(() => this.pulita.emit(this.stato() === 'salvato'));
    // Uscendo dalla linguetta (o dalla pagina) con una modifica in attesa, la si salva subito invece di perderla.
    inject(DestroyRef).onDestroy(() => {
      if (!this.timer) return;
      clearTimeout(this.timer);
      this.salva();
    });
  }

  protected nomeRuolo(id: string) {
    const r = this.ruoli().find((x) => x._id === id);
    return r ? `${r.codice} — ${r.descrizione}` : '(ruolo non trovato)';
  }

  protected giorniGruppo(g: GruppoStima) {
    const base = g.voci.reduce((a, v) => a + (Number(v.giorni) || 0), 0);
    return Math.round(base * (1 + (Number(this.contingenza) || 0) / 100) * 100) / 100;
  }

  protected percento(p: number) {
    return `${p.toLocaleString('it-IT', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
  }

  // ---- Modifiche della griglia ----

  protected aggiungiGruppo() {
    this.gruppi.update((gs) => [...gs, { _id: nuovoId(), nome: '', voci: [this.voceNuova()] }]);
    this.cambiato();
  }

  protected eliminaGruppo(i: number) {
    const g = this.gruppi()[i];
    if (g.voci.length && !confirm(`Eliminare il gruppo "${g.nome || 'senza nome'}" con ${g.voci.length} ${g.voci.length === 1 ? 'voce' : 'voci'}?`)) return;
    this.gruppi.update((gs) => gs.filter((_, j) => j !== i));
    this.cambiato();
  }

  protected spostaGruppo(i: number, verso: -1 | 1) {
    this.gruppi.update((gs) => sposta(gs, i, verso));
    this.cambiato();
  }

  protected aggiungiVoce(g: GruppoStima) {
    g.voci = [...g.voci, this.voceNuova(g.voci.at(-1)?.ruoloId)];
    this.gruppi.update((gs) => [...gs]);
    this.cambiato();
  }

  protected eliminaVoce(g: GruppoStima, i: number) {
    g.voci = g.voci.filter((_, j) => j !== i);
    this.gruppi.update((gs) => [...gs]);
    this.cambiato();
  }

  protected spostaVoce(g: GruppoStima, i: number, verso: -1 | 1) {
    g.voci = sposta(g.voci, i, verso);
    this.gruppi.update((gs) => [...gs]);
    this.cambiato();
  }

  /** Ogni modifica: salvataggio automatico poco dopo l'ultima. */
  protected cambiato() {
    if (!this.modificabile() || this.stato() === 'conflitto') return;
    this.stato.set('modificato');
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.salva(), ATTESA_MS);
  }

  // ---- Salvataggio ----

  private salva() {
    this.timer = null;
    if (this.inVolo) {
      this.ancora = true;
      return;
    }
    const problema = this.controlla();
    this.messaggio.set(problema);
    if (problema) {
      this.stato.set('daCorreggere');
      return;
    }
    const dati: DatiRevisione = { versione: this.versione, gruppi: structuredClone(this.gruppi()) };
    if (this.completo()) {
      dati.contingenzaPercento = Number(this.contingenza) || 0;
      dati.condizioni = this.condizioni.trim() || null;
      if (this.permessi().vedeEuro) {
        dati.scontoPercento = Number(this.sconto) || 0;
        if (this.tipo() === 'corpo') dati.prezzoACorpoCentesimi = inCentesimi(this.prezzoACorpo);
      }
    }
    this.inVolo = true;
    this.stato.set('inCorso');
    const altro = this.salvataggio();
    (altro ? altro(dati) : this.api.salvaRevisione(this.offertaId(), this.revisione().numero, dati)).subscribe({
      next: (r) => {
        this.inVolo = false;
        this.versione = r.versione;
        this.ultima.set(r);
        this.salvata.emit(r);
        if (this.ancora) {
          this.ancora = false;
          this.salva();
        } else if (this.stato() === 'inCorso') this.stato.set('salvato');
      },
      error: (e: unknown) => {
        this.inVolo = false;
        this.ancora = false;
        if (e instanceof HttpErrorResponse && e.status === 409) {
          this.stato.set('conflitto');
          return;
        }
        this.stato.set('errore');
        this.messaggio.set(messaggioErrore(e));
      },
    });
  }

  /** Controlli prima di mandare: lo stesso li rifà il backend. */
  private controlla(): string {
    for (const g of this.gruppi()) {
      if (!g.nome.trim()) return 'Ogni gruppo ha bisogno di un nome.';
      for (const v of g.voci) {
        const n = Number(v.giorni);
        if (v.giorni === null || (v.giorni as unknown) === '' || !Number.isFinite(n) || n < 0) return `Gruppo "${g.nome}": giorni non validi.`;
        if (Math.round(n * 2) !== n * 2) return `Gruppo "${g.nome}": si stimano giornate intere o mezze giornate (es. 2,5).`;
        if (!v.ruoloId) return `Gruppo "${g.nome}": scegli il ruolo di ogni voce.`;
      }
    }
    const c = Number(this.contingenza);
    if (!Number.isFinite(c) || c < 0 || c > 100) return 'La contingenza va da 0 a 100%.';
    const s = Number(this.sconto);
    if (!Number.isFinite(s) || s < 0 || s > 100) return 'Lo sconto va da 0 a 100%.';
    return '';
  }

  private carica(r: Revisione) {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.gruppi.set(structuredClone(r.gruppi));
    this.contingenza = r.contingenzaPercento;
    this.sconto = r.scontoPercento ?? 0;
    this.prezzoACorpo = r.prezzoACorpoCentesimi == null ? null : inEuro(r.prezzoACorpoCentesimi);
    this.condizioni = r.condizioni ?? '';
    this.versione = r.versione;
    this.ultima.set(null);
    this.stato.set('salvato');
    this.messaggio.set('');
  }

  private voceNuova(ruoloId?: string) {
    return { _id: nuovoId(), ruoloId: ruoloId ?? this.ruoli()[0]?._id ?? '', giorni: 0, descrizione: null };
  }
}

function sposta<T>(elenco: T[], i: number, verso: -1 | 1): T[] {
  const j = i + verso;
  if (j < 0 || j >= elenco.length) return elenco;
  const copia = [...elenco];
  [copia[i], copia[j]] = [copia[j], copia[i]];
  return copia;
}
