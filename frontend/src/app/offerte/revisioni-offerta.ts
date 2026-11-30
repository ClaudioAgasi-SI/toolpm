import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import type { VoceAnagrafica } from '../comuni/modelli';
import { messaggioErrore } from '../core/errori';
import { confronta, type RigaConfronto } from './confronto';
import { dataIt, type DettaglioOfferta, euro, giorniTesto, NOMI_STATO_REVISIONE, type Revisione } from './modelli';
import { OfferteApiService } from './offerte-api.service';
import { StimaOfferta } from './stima-offerta';

/**
 * Storico delle revisioni di un'offerta (fase 5, blocco F3): elenco con stato, invio, giorni e (a chi li vede)
 * prezzo e margine; confronto di due revisioni per gruppo, ruolo e totali con le differenze; lettura di una
 * revisione in sola lettura.
 */
@Component({
  selector: 'app-revisioni-offerta',
  imports: [FormsModule, StimaOfferta],
  template: `
    @let d = dettaglio();
    <table class="elenco">
      <thead>
        <tr>
          <th>Revisione</th>
          <th>Stato</th>
          <th>Inviata il</th>
          <th class="numero">Giorni</th>
          @if (d.permessi.vedeEuro) {
            <th class="numero">Prezzo</th>
            <th class="numero">Margine</th>
          }
          <th></th>
        </tr>
      </thead>
      <tbody>
        @for (r of d.revisioni; track r.numero) {
          <tr [class.scelto]="aperta()?.numero === r.numero">
            <td>Rev. {{ r.numero }}{{ r.numero === d.offerta.revisioneCorrente ? ' (corrente)' : '' }}</td>
            <td>{{ nomiStato[r.stato] }}</td>
            <td>{{ dataIt(r.inviataIl) }}</td>
            <td class="numero">{{ giorniTesto(r.giorniConContingenza) }}</td>
            @if (d.permessi.vedeEuro) {
              <td class="numero">{{ euro(r.prezzoCentesimi) }}</td>
              <td class="numero">{{ r.marginePercento != null ? percento(r.marginePercento) : '—' }}</td>
            }
            <td><button type="button" (click)="apri(r.numero)">{{ aperta()?.numero === r.numero ? 'Chiudi' : 'Vedi' }}</button></td>
          </tr>
        }
      </tbody>
    </table>

    @if (d.revisioni.length > 1) {
      <h3>Confronto</h3>
      <div class="scelta">
        <label>
          Da
          <select name="da" [ngModel]="da()" (ngModelChange)="da.set(+$event)">
            @for (r of d.revisioni; track r.numero) {
              <option [value]="r.numero">Rev. {{ r.numero }}</option>
            }
          </select>
        </label>
        <label>
          a
          <select name="a" [ngModel]="a()" (ngModelChange)="a.set(+$event)">
            @for (r of d.revisioni; track r.numero) {
              <option [value]="r.numero">Rev. {{ r.numero }}</option>
            }
          </select>
        </label>
      </div>
      @if (confronto(); as c) {
        <table class="elenco confronto">
          <thead>
            <tr>
              <th></th>
              <th class="numero">Rev. {{ da() }}</th>
              <th class="numero">Rev. {{ a() }}</th>
              <th class="numero">Differenza</th>
            </tr>
          </thead>
          <tbody>
            <tr class="sezione"><td colspan="4">Gruppi (giorni con contingenza)</td></tr>
            @for (r of c.gruppi; track r.chiave) {
              <tr [class.cambiata]="cambiata(r)">
                <td>{{ r.nome }}{{ r.a === null ? ' (nuovo)' : r.b === null ? ' (tolto)' : '' }}</td>
                <td class="numero">{{ testo(r, r.a) }}</td>
                <td class="numero">{{ testo(r, r.b) }}</td>
                <td class="numero">{{ differenza(r) }}</td>
              </tr>
            }
            <tr class="sezione"><td colspan="4">Ruoli (giorni con contingenza)</td></tr>
            @for (r of c.ruoli; track r.chiave) {
              <tr [class.cambiata]="cambiata(r)">
                <td>{{ r.nome }}</td>
                <td class="numero">{{ testo(r, r.a) }}</td>
                <td class="numero">{{ testo(r, r.b) }}</td>
                <td class="numero">{{ differenza(r) }}</td>
              </tr>
            }
            <tr class="sezione"><td colspan="4">Totali</td></tr>
            @for (r of c.totali; track r.chiave) {
              <tr [class.cambiata]="cambiata(r)">
                <td>{{ r.nome }}</td>
                <td class="numero">{{ testo(r, r.a) }}</td>
                <td class="numero">{{ testo(r, r.b) }}</td>
                <td class="numero">{{ differenza(r) }}</td>
              </tr>
            }
          </tbody>
        </table>
      }
    }
    @if (errore()) {
      <p class="errore">{{ errore() }}</p>
    }

    @if (aperta(); as rev) {
      <h3>Revisione {{ rev.numero }} — {{ nomiStato[rev.stato] }}{{ rev.dataRiferimento ? ', tariffe del ' + dataIt(rev.dataRiferimento) : '' }}</h3>
      <app-stima-offerta
        [offertaId]="d.offerta._id"
        [revisione]="rev"
        [ruoli]="ruoli()"
        [permessi]="soloLettura()"
        [tipo]="d.offerta.tipo"
      />
    }
  `,
  styles: `
    .numero { text-align: right; font-variant-numeric: tabular-nums; }
    .scelto td { background: #e7f1fb; }
    h3 { font-size: 1rem; margin: 1.25rem 0 0.4rem; }
    .scelta { display: flex; gap: 1rem; margin-bottom: 0.5rem; }
    .scelta label { display: inline-flex; gap: 0.4rem; align-items: center; }
    .confronto { max-width: 48rem; }
    .sezione td { font-weight: 600; color: #5a6478; background: #f8f9fb; }
    .cambiata td { background: #fff8e6; }
  `,
})
export class RevisioniOfferta {
  private readonly api = inject(OfferteApiService);

  readonly dettaglio = input.required<DettaglioOfferta>();
  readonly ruoli = input.required<VoceAnagrafica[]>();

  protected readonly nomiStato = NOMI_STATO_REVISIONE;
  protected readonly dataIt = dataIt;
  protected readonly euro = euro;
  protected readonly giorniTesto = giorniTesto;

  protected readonly da = signal(1);
  protected readonly a = signal(1);
  protected readonly lette = signal<Map<number, Revisione>>(new Map());
  protected readonly aperta = signal<Revisione | null>(null);
  protected readonly errore = signal('');
  protected readonly soloLettura = computed(() => ({ ...this.dettaglio().permessi, modifica: false, stima: false }));

  protected readonly confronto = computed(() => {
    const ra = this.lette().get(this.da());
    const rb = this.lette().get(this.a());
    return ra && rb ? confronta(ra, rb, (id) => this.nomeRuolo(id)) : null;
  });

  constructor() {
    // Di partenza: la revisione precedente contro la corrente.
    effect(() => {
      const d = this.dettaglio();
      untracked(() => {
        this.lette.set(new Map());
        this.aperta.set(null);
        const n = d.offerta.revisioneCorrente;
        this.da.set(Math.max(1, n - 1));
        this.a.set(n);
      });
    });
    effect(() => {
      const coppia = [this.da(), this.a()];
      untracked(() => this.carica(coppia));
    });
  }

  protected apri(n: number) {
    if (this.aperta()?.numero === n) {
      this.aperta.set(null);
      return;
    }
    this.carica([n], () => this.aperta.set(this.lette().get(n) ?? null));
  }

  protected nomeRuolo(id: string) {
    const r = this.ruoli().find((x) => x._id === id);
    return r ? `${r.codice} — ${r.descrizione}` : '(ruolo non trovato)';
  }

  protected percento(p: number) {
    return `${p.toLocaleString('it-IT', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
  }

  protected cambiata(r: RigaConfronto) {
    return r.a !== r.b;
  }

  protected testo(r: RigaConfronto, v: number | null) {
    if (v === null) return '—';
    if (r.chiave === 'marginePercento') return this.percento(v);
    return ['costo', 'prezzo', 'margine'].includes(r.chiave) ? euro(v) : giorniTesto(v);
  }

  protected differenza(r: RigaConfronto) {
    if (r.differenza === null || r.differenza === 0) return r.differenza === 0 ? '=' : '';
    const segno = r.differenza > 0 ? '+' : '−';
    const assoluto = Math.abs(r.differenza);
    if (r.chiave === 'marginePercento') return `${segno}${assoluto.toLocaleString('it-IT', { maximumFractionDigits: 1 })} punti`;
    return segno + (['costo', 'prezzo', 'margine'].includes(r.chiave) ? euro(assoluto) : giorniTesto(assoluto));
  }

  /** Legge le revisioni che mancano (una volta sola ciascuna). */
  private carica(numeri: number[], poi?: () => void) {
    const d = this.dettaglio();
    const mancanti = [...new Set(numeri)].filter((n) => !this.lette().has(n));
    if (!mancanti.length) {
      poi?.();
      return;
    }
    forkJoin(mancanti.map((n) => this.api.revisione(d.offerta._id, n))).subscribe({
      next: (rs) => {
        const m = new Map(this.lette());
        for (const r of rs) m.set(r.numero, r);
        this.lette.set(m);
        poi?.();
      },
      error: (e) => this.errore.set(messaggioErrore(e)),
    });
  }
}
