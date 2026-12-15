import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import type { Observable } from 'rxjs';
import { ComuniApiService } from '../comuni/comuni-api.service';
import type { VoceAnagrafica } from '../comuni/modelli';
import { PulsanteScarica } from '../consuntivazione/pulsante-scarica';
import { euro } from '../consuntivazione/report-testi';
import { messaggioErrore } from '../core/errori';
import { FatturazioneApiService } from './fatturazione-api.service';
import {
  dataBreve,
  type ElencoRate,
  type Modalita,
  NOMI_MODALITA,
  NOMI_STATO_RATA,
  problemaFatturaMultipla,
  type RigaRata,
  type StatoFiltroRate,
} from './modelli';

const oggiIso = () => new Date().toISOString().slice(0, 10);

/** Cosa si sta facendo su una riga (o sulla selezione): un solo pannello aperto per volta. */
type Pannello = { tipo: 'fattura'; rata: RigaRata } | { tipo: 'multipla' } | { tipo: 'storno'; rata: RigaRata } | { tipo: 'togli'; rata: RigaRata };

/**
 * Da fatturare (fase 6, G3): le rate dei piani confermati, di default quelle pronte per la fattura. Emessa la
 * fattura nel gestionale se ne segnano data, numero, importo (se diverso, con una nota) — anche più rate su una
 * fattura dello stesso cliente. Una fattura stornata riporta la rata a da fatturare. Solo a chi vede gli euro.
 */
@Component({
  selector: 'app-da-fatturare',
  imports: [FormsModule, RouterLink, PulsanteScarica],
  template: `
    <p class="naviga"><a routerLink="/fatturazione">← Fatturazione</a></p>
    <h1>Da fatturare</h1>
    <p class="sottotitolo">
      Rate pronte per la fattura. ToolPM non emette fatture: emessa la fattura nel gestionale, qui se ne segnano i riferimenti.
    </p>
    <div class="filtri">
      <select name="stato" [(ngModel)]="stato" (ngModelChange)="carica()">
        <option value="daFatturare">Da fatturare</option>
        <option value="prevista">Previste</option>
        <option value="fatturata">Fatturate</option>
        <option value="annullata">Tolte</option>
        <option value="tutte">Tutte</option>
      </select>
      <input name="mese" type="month" title="Mese della fattura (fatturate) o della data prevista" [(ngModel)]="mese" (ngModelChange)="carica()" />
      <select name="cliente" [(ngModel)]="cliente" (ngModelChange)="carica()">
        <option value="">Tutti i clienti</option>
        @for (c of clienti(); track c._id) {
          <option [value]="c._id">{{ c.ragioneSociale ?? c.codice }}</option>
        }
      </select>
      <select name="centroCosto" [(ngModel)]="centroCosto" (ngModelChange)="carica()">
        <option value="">Tutti i centri di costo</option>
        @for (c of centri(); track c._id) {
          <option [value]="c._id">{{ c.codice }} {{ c.descrizione }}</option>
        }
      </select>
      <select name="modalita" [(ngModel)]="modalita" (ngModelChange)="carica()">
        <option value="">Tutte le modalità</option>
        @for (m of tutteModalita; track m) {
          <option [value]="m">{{ nomiModalita[m] }}</option>
        }
      </select>
      <input name="testo" placeholder="Progetto, cliente, accordo, fattura" [(ngModel)]="testo" (keyup.enter)="carica()" (blur)="carica()" />
      <span class="spazio"></span>
      <app-pulsante-scarica base="/api/fatturazione" percorso="rate" [filtri]="filtri()" />
    </div>
    @if (errore()) {
      <p class="errore">{{ errore() }}</p>
    }
    @if (messaggio()) {
      <p class="ok">{{ messaggio() }}</p>
    }

    @if (selezionate().length) {
      <div class="selezione">
        <strong>{{ selezionate().length }} rate selezionate · {{ euro(totaleSelezione()) }}</strong>
        @if (problemaMultipla(); as p) {
          <span class="tenue">{{ p }}</span>
        } @else if (pannello()?.tipo !== 'multipla') {
          <button type="button" class="primario" (click)="apri({ tipo: 'multipla' })">Segna fatturate su una fattura</button>
        }
        <button type="button" (click)="selezione.set([])">Togli la selezione</button>
      </div>
      @if (pannello()?.tipo === 'multipla') {
        <div class="pannello" data-pannello="multipla">
          <label>Data fattura <input name="m-data" type="date" [max]="oggi" [(ngModel)]="f.data" /></label>
          <label>Numero <input name="m-numero" placeholder="es. FT/2027/41" [(ngModel)]="f.numero" /></label>
          <label class="largo">Nota <input name="m-nota" [(ngModel)]="f.nota" /></label>
          <button type="button" class="primario" [disabled]="!f.data || !f.numero.trim() || inCorso()" (click)="fatturaMultipla()">Conferma</button>
          <button type="button" (click)="pannello.set(null)">Indietro</button>
        </div>
      }
    }

    <table class="elenco rate">
      <thead>
        <tr>
          <th style="width: 2rem"></th>
          <th>Progetto</th>
          <th>Accordo e rata</th>
          <th>Quando</th>
          <th style="width: 7rem">Data</th>
          <th class="num" style="width: 9rem">Importo</th>
          <th style="width: 11rem">Stato</th>
          <th style="width: 16rem"></th>
        </tr>
      </thead>
      <tbody>
        @for (r of elenco()?.righe ?? []; track r._id) {
          <tr [attr.data-rata]="r.progetto.codice + '-' + r.accordo.nome + '-' + r.numero" [class.disattivo]="r.stato === 'annullata'">
            <td>
              @if (r.permessi.fattura) {
                <input type="checkbox" [attr.name]="'sel-' + r._id" [checked]="selezionata(r)" (change)="scegli(r)" />
              }
            </td>
            <td>
              <a [routerLink]="['/fatturazione/progetti', r.progetto._id]"><strong>{{ r.progetto.codice }}</strong></a>
              <div class="tenue">{{ r.progetto.cliente ?? '—' }}</div>
            </td>
            <td>
              {{ r.accordo.nome }} · rata {{ r.numero }}
              <div class="tenue">
                {{ nomiModalita[r.accordo.modalita] }}{{ r.descrizione ? ' · ' + r.descrizione : '' }}{{ r.periodo ? ' · ' + dataBreve(r.periodo.dal) + ' – ' + dataBreve(r.periodo.al) : '' }}
              </div>
            </td>
            <td>{{ r.condizioneTesto }}</td>
            <td>{{ dataBreve(r.dataRiferimento) }}</td>
            <td class="num">{{ euro(r.importoCentesimi) }}</td>
            <td>
              <span class="stato-rata" [attr.data-stato]="r.stato">{{ nomiStato[r.stato] }}</span>
              @if (r.fattura) {
                <div class="tenue">{{ r.fattura.numero }} del {{ dataBreve(r.fattura.data) }}</div>
                @if (r.fattura.importoCentesimi !== r.importoCentesimi) {
                  <div class="tenue">Fatturati {{ euro(r.fattura.importoCentesimi) }}: {{ r.fattura.nota }}</div>
                }
              }
              @if (r.storni.length) {
                <div class="tenue" [title]="testoStorni(r)">{{ r.storni.length === 1 ? '1 storno' : r.storni.length + ' storni' }}</div>
              }
              @if (r.annullamento?.motivo) {
                <div class="tenue">{{ r.annullamento?.motivo }}</div>
              }
            </td>
            <td class="azioni">
              @if (!pannelloSu(r)) {
                @if (r.permessi.viaLibera) {
                  <button type="button" [disabled]="inCorso()" (click)="viaLibera(r)">Via libera</button>
                }
                @if (r.permessi.fattura) {
                  <button type="button" class="primario" (click)="apri({ tipo: 'fattura', rata: r })">Fatturata</button>
                }
                @if (r.permessi.storno) {
                  <button type="button" (click)="apri({ tipo: 'storno', rata: r })">Storna</button>
                }
                @if (r.permessi.togli) {
                  <button type="button" (click)="apri({ tipo: 'togli', rata: r })">Togli</button>
                }
              }
            </td>
          </tr>
          @if (pannelloSu(r); as p) {
            <tr class="riga-pannello">
              <td></td>
              <td colspan="7">
                <div class="pannello" [attr.data-pannello]="p.tipo">
                  @switch (p.tipo) {
                    @case ('fattura') {
                      <label>Data fattura <input name="f-data" type="date" [max]="oggi" [(ngModel)]="f.data" /></label>
                      <label>Numero <input name="f-numero" placeholder="es. FT/2027/41" [(ngModel)]="f.numero" /></label>
                      <label>Importo (€) <input name="f-importo" type="number" step="0.01" min="0" [(ngModel)]="f.importoEuro" /></label>
                      <label class="largo">Nota {{ importoDiverso(r) ? '(obbligatoria: importo diverso dalla rata)' : '' }} <input name="f-nota" [(ngModel)]="f.nota" /></label>
                      <button type="button" class="primario" [disabled]="!f.data || !f.numero.trim() || (importoDiverso(r) && !f.nota.trim()) || inCorso()" (click)="fattura(r)">Conferma</button>
                    }
                    @case ('storno') {
                      <label class="largo">Motivo dello storno <input name="s-motivo" placeholder="es. Nota di credito NC/2027/2" [(ngModel)]="f.motivo" /></label>
                      <button type="button" class="primario" [disabled]="!f.motivo.trim() || inCorso()" (click)="storna(r)">Conferma storno</button>
                    }
                    @case ('togli') {
                      <label class="largo">Motivo <input name="t-motivo" placeholder="es. Il cliente non rinnova" [(ngModel)]="f.motivo" /></label>
                      <button type="button" class="primario" [disabled]="!f.motivo.trim() || inCorso()" (click)="togli(r)">Togli la rata</button>
                    }
                  }
                  <button type="button" (click)="pannello.set(null)">Indietro</button>
                </div>
              </td>
            </tr>
          }
        } @empty {
          <tr><td colspan="8" class="tenue">{{ elenco() ? 'Nessuna rata.' : 'Caricamento…' }}</td></tr>
        }
      </tbody>
      @if (elenco(); as e) {
        @if (e.righe.length) {
          <tfoot>
            <tr>
              <td></td>
              <td colspan="4"><strong>Totale</strong> · {{ e.totali.rate }} rate{{ e.totali.fatturatoCentesimi ? ' · fatturati ' + euro(e.totali.fatturatoCentesimi) : '' }}</td>
              <td class="num"><strong>{{ euro(e.totali.importoCentesimi) }}</strong></td>
              <td colspan="2"></td>
            </tr>
          </tfoot>
        }
      }
    </table>
    <p class="nota">
      Data: della fattura per le fatturate; altrimenti la data prevista o, se non c'è, il giorno in cui la rata è diventata da fatturare.
      Le rate a data e dei canoni diventano da fatturare da sole, ogni notte; quelle legate a una milestone quando è raggiunta.
    </p>
  `,
  styles: `
    .sottotitolo { color: var(--testo-tenue, #5a6478); max-width: 760px; }
    .naviga { margin: 0 0 0.25rem; }
    .filtri { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin: 0.75rem 0; }
    .filtri input[name='testo'] { width: 16rem; }
    .spazio { flex: 1; }
    .selezione { display: flex; gap: 0.75rem; align-items: center; padding: 0.5rem 0.75rem; background: #eef3fa; border-radius: 6px; margin-bottom: 0.5rem; }
    .pannello { display: flex; flex-wrap: wrap; gap: 0.5rem 0.75rem; align-items: flex-end; padding: 0.5rem 0.75rem; background: #f8f9fb; border: 1px solid #d5dbe7; border-radius: 6px; margin-bottom: 0.5rem; }
    .pannello label { display: flex; flex-direction: column; font-size: 0.85rem; color: #5a6478; gap: 2px; }
    .pannello label.largo { flex: 1; min-width: 14rem; }
    .riga-pannello td { border-top: none; padding-top: 0; }
    .azioni { white-space: nowrap; text-align: right; }
    .azioni button { margin-left: 4px; }
    .disattivo td { color: #adb5bd; }
    .ok { color: #2b8a3e; }
    .stato-rata { display: inline-block; padding: 1px 8px; border-radius: 10px; font-size: 0.8rem; background: #f1f3f5; color: #495057; }
    .stato-rata[data-stato='daFatturare'] { background: #fff4e6; color: #d9480f; }
    .stato-rata[data-stato='fatturata'] { background: #ebfbee; color: #2b8a3e; }
    .stato-rata[data-stato='annullata'] { color: #adb5bd; text-decoration: line-through; }
    tfoot td { border-top: 2px solid #d5dbe7; }
  `,
})
export class DaFatturare {
  private readonly api = inject(FatturazioneApiService);
  private readonly comuni = inject(ComuniApiService);
  private readonly rotta = inject(ActivatedRoute);

  protected readonly euro = euro;
  protected readonly dataBreve = dataBreve;
  protected readonly nomiModalita = NOMI_MODALITA;
  protected readonly nomiStato = NOMI_STATO_RATA;
  protected readonly tutteModalita: Modalita[] = ['corpo', 'consuntivo', 'pacchetto', 'canone'];
  protected readonly oggi = oggiIso();

  protected stato: StatoFiltroRate = 'daFatturare';
  protected mese = '';
  protected cliente = '';
  protected centroCosto = '';
  protected modalita = '';
  protected testo = '';

  protected readonly elenco = signal<ElencoRate | null>(null);
  protected readonly clienti = signal<VoceAnagrafica[]>([]);
  protected readonly centri = signal<VoceAnagrafica[]>([]);
  protected readonly errore = signal('');
  protected readonly messaggio = signal('');
  protected readonly inCorso = signal(false);
  protected readonly pannello = signal<Pannello | null>(null);
  protected readonly selezione = signal<string[]>([]);
  protected readonly filtri = signal<Record<string, string>>({ stato: 'daFatturare' });
  /** Campi del pannello aperto. */
  protected f = { data: oggiIso(), numero: '', importoEuro: null as number | null, nota: '', motivo: '' };

  protected readonly selezionate = computed(() => (this.elenco()?.righe ?? []).filter((r) => this.selezione().includes(r._id)));
  protected readonly totaleSelezione = computed(() => this.selezionate().reduce((t, r) => t + r.importoCentesimi, 0));
  protected readonly problemaMultipla = computed(() => problemaFatturaMultipla(this.selezionate()));

  ngOnInit() {
    const q = this.rotta.snapshot.queryParamMap;
    this.stato = (q.get('stato') as StatoFiltroRate | null) ?? 'daFatturare';
    this.testo = q.get('testo') ?? '';
    this.comuni.voci('clienti').subscribe({ next: (c) => this.clienti.set(c), error: () => {} });
    this.comuni.voci('centri-costo').subscribe({ next: (c) => this.centri.set(c), error: () => {} });
    this.carica();
  }

  protected carica() {
    const filtri: Record<string, string> = { stato: this.stato };
    if (this.mese) filtri['mese'] = this.mese;
    if (this.cliente) filtri['cliente'] = this.cliente;
    if (this.centroCosto) filtri['centroCosto'] = this.centroCosto;
    if (this.modalita) filtri['modalita'] = this.modalita;
    if (this.testo.trim()) filtri['testo'] = this.testo.trim();
    this.filtri.set(filtri);
    this.errore.set('');
    this.api.rate(filtri).subscribe({
      next: (e) => {
        this.elenco.set(e);
        const ids = new Set(e.righe.filter((r) => r.permessi.fattura).map((r) => r._id));
        this.selezione.update((s) => s.filter((id) => ids.has(id)));
      },
      error: (e) => this.errore.set(messaggioErrore(e)),
    });
  }

  protected selezionata(r: RigaRata) {
    return this.selezione().includes(r._id);
  }

  protected scegli(r: RigaRata) {
    this.selezione.update((s) => (s.includes(r._id) ? s.filter((x) => x !== r._id) : [...s, r._id]));
  }

  protected apri(p: Pannello) {
    this.messaggio.set('');
    this.f = { data: this.oggi, numero: '', importoEuro: p.tipo === 'fattura' ? p.rata.importoCentesimi / 100 : null, nota: '', motivo: '' };
    this.pannello.set(p);
  }

  protected pannelloSu(r: RigaRata): Pannello | null {
    const p = this.pannello();
    return p && p.tipo !== 'multipla' && p.rata._id === r._id ? p : null;
  }

  protected importoDiverso(r: RigaRata) {
    return this.f.importoEuro !== null && Math.round(this.f.importoEuro * 100) !== r.importoCentesimi;
  }

  protected testoStorni(r: RigaRata) {
    return r.storni.map((s) => `${s.fattura.numero} del ${dataBreve(s.fattura.data)}: ${s.motivo}`).join('\n');
  }

  protected viaLibera(r: RigaRata) {
    this.esegui(this.api.viaLibera(r._id, r.versione), `Rata ${r.numero} di ${r.progetto.codice} da fatturare.`);
  }

  protected fattura(r: RigaRata) {
    const importo = this.importoDiverso(r) ? Math.round(this.f.importoEuro! * 100) : null;
    this.esegui(
      this.api.segnaFatturata(r._id, { versione: r.versione, data: this.f.data, numero: this.f.numero.trim(), importoCentesimi: importo, nota: this.f.nota.trim() || null }),
      `Rata ${r.numero} di ${r.progetto.codice} segnata fatturata con la fattura ${this.f.numero.trim()}.`,
    );
  }

  protected fatturaMultipla() {
    const rate = this.selezionate().map((r) => ({ id: r._id, versione: r.versione }));
    this.esegui(
      this.api.segnaFatturate({ rate, data: this.f.data, numero: this.f.numero.trim(), nota: this.f.nota.trim() || null }),
      `${rate.length} rate segnate fatturate con la fattura ${this.f.numero.trim()}.`,
      () => this.selezione.set([]),
    );
  }

  protected storna(r: RigaRata) {
    this.esegui(this.api.storna(r._id, r.versione, this.f.motivo.trim()), `Fattura stornata: la rata ${r.numero} di ${r.progetto.codice} è di nuovo da fatturare.`);
  }

  protected togli(r: RigaRata) {
    this.esegui(this.api.annullaRata(r._id, this.f.motivo.trim()), `Rata ${r.numero} di ${r.progetto.codice} tolta.`);
  }

  private esegui(o: Observable<unknown>, messaggio: string, dopo?: () => void) {
    this.inCorso.set(true);
    this.errore.set('');
    o.subscribe({
      next: () => {
        this.inCorso.set(false);
        this.pannello.set(null);
        this.messaggio.set(messaggio);
        dopo?.();
        this.carica();
      },
      error: (e) => {
        this.inCorso.set(false);
        this.errore.set(messaggioErrore(e));
      },
    });
  }
}
