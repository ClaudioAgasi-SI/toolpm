import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PulsanteScarica } from '../consuntivazione/pulsante-scarica';
import { euro } from '../consuntivazione/report-testi';
import { messaggioErrore } from '../core/errori';
import { FatturazioneApiService } from './fatturazione-api.service';
import { type AccordoMaturato, dataBreve, type ElencoMaturato, giornateTesto, meseCorrente, NOMI_MODALITA, type Raggruppa } from './modelli';

/**
 * Ricavo maturato (fase 6, G4; RF-07): a fine mese per progetto (con gli accordi), cliente o centro di costo, il
 * maturato con il lavoro svolto, il fatturato, le fatture da emettere e i ricavi anticipati. I mesi chiusi mostrano
 * il SAL interno salvato alla chiusura; quelli aperti sono calcolati al momento. Al TL solo le giornate.
 */
@Component({
  selector: 'app-ricavo-maturato',
  imports: [FormsModule, RouterLink, PulsanteScarica],
  template: `
    <p class="naviga"><a routerLink="/fatturazione">← Fatturazione</a></p>
    <h1>Ricavo maturato</h1>
    <p class="sottotitolo">
      Quanto ricavo hanno maturato i progetti con il lavoro svolto e come si confronta con il fatturato: la parte maturata e non
      fatturata è da emettere, il fatturato oltre il maturato è anticipato.
    </p>
    <div class="filtri">
      <label>Mese <input name="mese" type="month" [max]="meseMassimo" [(ngModel)]="mese" (ngModelChange)="carica()" /></label>
      <label>
        Per
        <select name="raggruppa" [(ngModel)]="raggruppa" (ngModelChange)="carica()">
          <option value="progetto">Progetto</option>
          <option value="cliente">Cliente</option>
          <option value="centroCosto">Centro di costo</option>
        </select>
      </label>
      <span class="spazio"></span>
      <app-pulsante-scarica base="/api/fatturazione" percorso="maturato" [filtri]="{ mese: mese, raggruppa: raggruppa }" />
    </div>
    @if (errore()) {
      <p class="errore">{{ errore() }}</p>
    }
    @if (elenco(); as e) {
      <p class="fonte" [attr.data-fonte]="e.salvato ? 'salvato' : 'calcolato'">
        @if (e.chiuso && e.salvato) {
          <strong>{{ maiuscola(e.nome) }} è chiuso</strong>: SAL interno salvato alla chiusura il {{ dataOra(e.calcolatoIl) }}; non cambia più.
        } @else if (e.chiuso) {
          <strong>{{ maiuscola(e.nome) }} è chiuso</strong> prima del calcolo del SAL interno: numeri calcolati ora, alla fine del mese.
        } @else {
          <strong>{{ maiuscola(e.nome) }} è aperto</strong>: numeri calcolati ora, al {{ dataBreve(e.al) }}. Si fissano alla chiusura del mese.
        }
      </p>
      <table class="elenco maturato">
        <thead>
          <tr>
            <th>{{ titoloGruppo[e.raggruppa] }}</th>
            <th class="num" style="width: 6rem">Avanz.</th>
            <th class="num" style="width: 7rem">Giornate</th>
            @if (e.vedeEuro) {
              <th class="num" style="width: 9rem">Maturato</th>
              <th class="num" style="width: 9rem">Fatturato</th>
              <th class="num" style="width: 9rem">Da emettere</th>
              <th class="num" style="width: 9rem">Anticipato</th>
            }
          </tr>
        </thead>
        <tbody>
          @for (r of e.righe; track r.chiave) {
            <tr class="gruppo" [attr.data-riga]="r.codice ?? r.nome">
              <td>
                @if (r.progettoId) {
                  <a [routerLink]="['/fatturazione/progetti', r.progettoId]"><strong>{{ r.codice }}</strong></a> {{ r.nome }}
                } @else {
                  <strong>{{ r.nome }}</strong> <span class="tenue">· {{ r.progetti === 1 ? '1 progetto' : r.progetti + ' progetti' }}</span>
                }
                @if (r.avvisi.length && !r.accordi) {
                  <div class="avvisi">
                    @for (a of r.avvisi; track a) {
                      <div>⚠ {{ a }}</div>
                    }
                  </div>
                }
              </td>
              <td></td>
              <td class="num">{{ giornateTesto(r.giornate) }}</td>
              @if (e.vedeEuro) {
                <td class="num"><strong>{{ importo(r.maturatoCentesimi) }}</strong></td>
                <td class="num">{{ importo(r.fatturatoCentesimi) }}</td>
                <td class="num" [class.evidenza]="!!r.daEmettereCentesimi">{{ importo(r.daEmettereCentesimi) }}</td>
                <td class="num" [class.evidenza]="!!r.anticipatoCentesimi">{{ importo(r.anticipatoCentesimi) }}</td>
              }
            </tr>
            @for (a of r.accordi ?? []; track a.accordoId) {
              <tr class="accordo" [attr.data-accordo]="(r.codice ?? '') + '-' + a.nome">
                <td>
                  {{ a.nome }} <span class="tenue">· {{ nomiModalita[a.modalita] }}{{ testoPacchetto(a) }}</span>
                  @for (x of a.avvisi; track x) {
                    <div class="avvisi">⚠ {{ x }}</div>
                  }
                </td>
                <td class="num">{{ a.avanzamento === null ? '' : a.avanzamento + '%' }}</td>
                <td class="num">{{ a.giornate === null ? '' : giornateTesto(a.giornate) }}</td>
                @if (e.vedeEuro) {
                  <td class="num">{{ importo(a.maturatoCentesimi) }}</td>
                  <td class="num">{{ importo(a.fatturatoCentesimi) }}</td>
                  <td class="num">{{ importo(a.daEmettereCentesimi) }}</td>
                  <td class="num">{{ importo(a.anticipatoCentesimi) }}</td>
                }
              </tr>
            }
          } @empty {
            <tr><td [attr.colspan]="e.vedeEuro ? 7 : 3" class="tenue">Nessun progetto con un piano di fatturazione confermato.</td></tr>
          }
        </tbody>
        @if (e.righe.length) {
          <tfoot>
            <tr>
              <td><strong>Totale</strong></td>
              <td></td>
              <td class="num">{{ giornateTesto(e.totali.giornate) }}</td>
              @if (e.vedeEuro) {
                <td class="num"><strong>{{ importo(e.totali.maturatoCentesimi) }}</strong></td>
                <td class="num">{{ importo(e.totali.fatturatoCentesimi) }}</td>
                <td class="num"><strong>{{ importo(e.totali.daEmettereCentesimi) }}</strong></td>
                <td class="num"><strong>{{ importo(e.totali.anticipatoCentesimi) }}</strong></td>
              }
            </tr>
          </tfoot>
        }
      </table>
      <p class="nota">
        A corpo: valore × avanzamento del progetto alla data. A consuntivo: giornate approvate × tariffa del ruolo. Pacchetto: giornate
        consumate (fino a quelle acquistate) × prezzo della giornata. Canone: in proporzione ai giorni trascorsi del periodo. Fatturato:
        fatture con data fino al {{ dataBreve(e.al) }}.
      </p>
    } @else if (!errore()) {
      <p class="tenue">Caricamento…</p>
    }
  `,
  styles: `
    .sottotitolo { color: var(--testo-tenue, #5a6478); max-width: 760px; }
    .naviga { margin: 0 0 0.25rem; }
    .filtri { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; margin: 0.75rem 0; }
    .filtri label { display: flex; gap: 6px; align-items: center; }
    .spazio { flex: 1; }
    .fonte { padding: 0.45rem 0.75rem; border-left: 3px solid #868e96; background: #f8f9fa; font-size: 0.9rem; }
    .fonte[data-fonte='salvato'] { border-left-color: #2b8a3e; background: #ebfbee; }
    tr.gruppo td { background: #f8f9fb; border-top: 1px solid #d5dbe7; }
    tr.accordo td:first-child { padding-left: 1.5rem; }
    .avvisi { color: #d9480f; font-size: 0.85rem; }
    .evidenza { font-weight: 600; color: #1c3d6e; }
    tfoot td { border-top: 2px solid #d5dbe7; }
  `,
})
export class RicavoMaturato {
  private readonly api = inject(FatturazioneApiService);

  protected readonly dataBreve = dataBreve;
  protected readonly giornateTesto = giornateTesto;
  protected readonly nomiModalita = NOMI_MODALITA;
  protected readonly meseMassimo = meseCorrente();
  protected readonly titoloGruppo: Record<Raggruppa, string> = { progetto: 'Progetto e accordi', cliente: 'Cliente', centroCosto: 'Centro di costo' };

  protected mese = meseCorrente();
  protected raggruppa: Raggruppa = 'progetto';
  protected readonly elenco = signal<ElencoMaturato | null>(null);
  protected readonly errore = signal('');

  ngOnInit() {
    this.carica();
  }

  protected carica() {
    if (!this.mese) return;
    this.errore.set('');
    this.api.maturato({ mese: this.mese, raggruppa: this.raggruppa }).subscribe({
      next: (e) => this.elenco.set(e),
      error: (e) => this.errore.set(messaggioErrore(e)),
    });
  }

  protected importo(c: number | null) {
    return c === null ? '—' : euro(c);
  }

  protected testoPacchetto(a: AccordoMaturato) {
    const p = a.pacchetto;
    return p ? ` · ${giornateTesto(p.consumate)} di ${giornateTesto(p.acquistate)} giornate (${p.consumoPercento.toLocaleString('it-IT')}%)` : '';
  }

  protected maiuscola(t: string) {
    return t.charAt(0).toUpperCase() + t.slice(1);
  }

  protected dataOra(d: string) {
    return new Date(d).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' });
  }
}
