import { Component, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PulsanteScarica } from '../consuntivazione/pulsante-scarica';
import { euro } from '../consuntivazione/report-testi';
import { FatturazioneApiService } from './fatturazione-api.service';
import { dataBreve, giornateTesto, type MaturatoProgetto, meseCorrente, NOMI_MODALITA } from './modelli';

/**
 * Numeri della fatturazione del progetto in un mese (fase 6, G4; RF-11): maturato, fatturato, da emettere e
 * anticipato per accordo, consumo dei pacchetti, valore del piano e rate per stato, rendiconto mensile degli accordi a
 * consuntivo. Nella pagina del piano e nella scheda costi; non compare se il progetto non ha un piano confermato o chi
 * legge non ne vede la fatturazione.
 */
@Component({
  selector: 'app-riepilogo-fatturazione',
  imports: [FormsModule, RouterLink, PulsanteScarica],
  template: `
    @if (dati(); as d) {
      @if (d.piano?.stato === 'confermato' && d.accordi) {
        <section class="riepilogo-fatturazione">
          <header>
            <h2>{{ titolo() }}</h2>
            <label>Mese <input name="mese-riepilogo" type="month" [max]="meseMassimo" [(ngModel)]="mese" (ngModelChange)="carica()" /></label>
            <span class="tenue">{{ d.chiuso ? (d.salvato ? 'mese chiuso, SAL interno salvato' : 'mese chiuso') : 'calcolato al ' + dataBreve(d.al ?? null) }}</span>
            @if (collegamento()) {
              <a [routerLink]="['/fatturazione/progetti', progettoId()]">Piano di fatturazione →</a>
            }
          </header>
          @if (d.rate; as r) {
            <p class="valori">
              Valore del piano <strong>{{ euro(r.valoreCentesimi) }}</strong> · rate previste {{ euro(r.previsteCentesimi) }} · da fatturare
              <strong>{{ euro(r.daFatturareCentesimi) }}</strong> · fatturate {{ euro(r.fatturateCentesimi) }}
            </p>
          }
          <table class="elenco">
            <thead>
              <tr>
                <th>Accordo</th>
                <th class="num">Avanz.</th>
                <th class="num">Giornate</th>
                @if (d.vedeEuro) {
                  <th class="num">Maturato</th>
                  <th class="num">Fatturato</th>
                  <th class="num">Da emettere</th>
                  <th class="num">Anticipato</th>
                }
              </tr>
            </thead>
            <tbody>
              @for (a of d.accordi; track a.accordoId) {
                <tr [attr.data-accordo]="a.nome">
                  <td>
                    {{ a.nome }} <span class="tenue">· {{ nomiModalita[a.modalita] }}</span>
                    @if (a.pacchetto; as p) {
                      <div class="pacchetto">
                        <span class="barra"><span [style.width.%]="p.consumoPercento > 100 ? 100 : p.consumoPercento" [class.oltre]="p.oltre > 0"></span></span>
                        {{ giornateTesto(p.consumate) }} di {{ giornateTesto(p.acquistate) }} giornate, ne restano {{ giornateTesto(p.residue) }}
                      </div>
                    }
                    @for (x of a.avvisi; track x) {
                      <div class="avviso">⚠ {{ x }}</div>
                    }
                  </td>
                  <td class="num">{{ a.avanzamento === null ? '' : a.avanzamento + '%' }}</td>
                  <td class="num">{{ a.giornate === null ? '' : giornateTesto(a.giornate) }}</td>
                  @if (d.vedeEuro) {
                    <td class="num">{{ importo(a.maturatoCentesimi) }}</td>
                    <td class="num">{{ importo(a.fatturatoCentesimi) }}</td>
                    <td class="num">{{ importo(a.daEmettereCentesimi) }}</td>
                    <td class="num">{{ importo(a.anticipatoCentesimi) }}</td>
                  }
                </tr>
              }
            </tbody>
            @if (d.vedeEuro && d.totali; as t) {
              <tfoot>
                <tr>
                  <td><strong>Totale</strong></td>
                  <td></td>
                  <td class="num">{{ giornateTesto(t.giornate) }}</td>
                  <td class="num"><strong>{{ importo(t.maturatoCentesimi) }}</strong></td>
                  <td class="num">{{ importo(t.fatturatoCentesimi) }}</td>
                  <td class="num"><strong>{{ importo(t.daEmettereCentesimi) }}</strong></td>
                  <td class="num"><strong>{{ importo(t.anticipatoCentesimi) }}</strong></td>
                </tr>
              </tfoot>
            }
          </table>
          @if (d.consuntivo && d.vedeEuro) {
            <p class="rendiconto">
              Rendiconto del mese degli accordi a consuntivo (giornate per ruolo e per attività):
              <app-pulsante-scarica base="/api/fatturazione" [percorso]="'progetti/' + progettoId() + '/rendiconto'" [filtri]="{ mese: mese }" etichetta="Scarica il rendiconto" />
            </p>
          }
        </section>
      }
    }
  `,
  styles: `
    .riepilogo-fatturazione { margin: 1rem 0; padding: 0.75rem 1rem; border: 1px solid #d5dbe7; border-radius: 8px; background: #fff; }
    header { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; }
    header h2 { margin: 0; font-size: 1.05rem; }
    header label { display: flex; gap: 6px; align-items: center; font-size: 0.9rem; }
    .valori { margin: 0.5rem 0; }
    .pacchetto { font-size: 0.85rem; color: #495057; display: flex; gap: 8px; align-items: center; }
    .barra { display: inline-block; width: 120px; height: 8px; background: #e9ecef; border-radius: 4px; overflow: hidden; }
    .barra span { display: block; height: 100%; background: #4263eb; }
    .barra span.oltre { background: #e03131; }
    .avviso { color: #d9480f; font-size: 0.85rem; }
    .rendiconto { display: flex; gap: 10px; align-items: center; margin: 0.5rem 0 0; font-size: 0.9rem; }
  `,
})
export class RiepilogoFatturazione {
  private readonly api = inject(FatturazioneApiService);

  readonly progettoId = input.required<string>();
  readonly titolo = input('Ricavo maturato del mese');
  /** Mostra il collegamento al piano (nella scheda costi). */
  readonly collegamento = input(false);

  protected readonly euro = euro;
  protected readonly dataBreve = dataBreve;
  protected readonly giornateTesto = giornateTesto;
  protected readonly nomiModalita = NOMI_MODALITA;
  protected readonly meseMassimo = meseCorrente();
  protected mese = meseCorrente();
  protected readonly dati = signal<MaturatoProgetto | null>(null);

  ngOnInit() {
    this.carica();
  }

  /** Ricarica i numeri (anche dopo un cambio del piano). */
  carica() {
    if (!this.mese) return;
    this.api.maturatoProgetto(this.progettoId(), this.mese).subscribe({ next: (d) => this.dati.set(d), error: () => this.dati.set(null) });
  }

  protected importo(c: number | null) {
    return c === null ? '—' : euro(c);
  }
}
