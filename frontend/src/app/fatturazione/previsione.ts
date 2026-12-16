import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PulsanteScarica } from '../consuntivazione/pulsante-scarica';
import { messaggioErrore } from '../core/errori';
import { FatturazioneApiService } from './fatturazione-api.service';
import { euroIntero, meseBreve, meseCorrente, partiBarra, type Previsione, type Raggruppa, spostaMese, tacche } from './modelli';

/** Geometria del grafico (unità del viewBox). */
const L = 960;
const H = 300;
const SINISTRA = 64;
const DESTRA = 8;
const ALTO = 16;
const BASSO = 36;

/**
 * Previsione di fatturazione (fase 6, G6; RF-10): grafico a barre di un periodo a scelta (di base 24 mesi: i mesi
 * passati col fatturato registrato, dal mese in corso il previsto: fatturato del mese, rate previste e consuntivi stimati impilati) e
 * tabella per progetto, cliente o centro di costo con gli stessi totali; Excel e CSV. Solo progetti con gli euro visibili.
 */
@Component({
  selector: 'app-previsione',
  imports: [FormsModule, RouterLink, PulsanteScarica],
  template: `
    <p class="naviga"><a routerLink="/fatturazione">← Fatturazione</a></p>
    <h1>Previsione</h1>
    <p class="sottotitolo">
      Fatturato registrato nei mesi passati e previsto da quello in corso: rate alla loro data (quelle in ritardo nel mese in corso) e
      consuntivi stimati dalle allocazioni del Pianificatore o, senza allocazioni, dalla media degli ultimi 3 mesi. Di base 12 mesi
      indietro e 12 avanti; puoi scegliere un altro periodo, fino a 36 mesi.
    </p>
    <div class="filtri">
      <button type="button" title="Un anno prima" (click)="sposta(-12)">←</button>
      <label>Dal <input name="da" type="month" [(ngModel)]="da" (ngModelChange)="carica()" /></label>
      <label>
        Mesi
        <select name="mesi" [(ngModel)]="quanti" (ngModelChange)="carica()">
          @for (n of scelteMesi; track n) {
            <option [ngValue]="n">{{ n }}</option>
          }
        </select>
      </label>
      <button type="button" title="Un anno dopo" (click)="sposta(12)">→</button>
      <button type="button" (click)="periodoBase()">12 indietro e 12 avanti</button>
      <label>
        Per
        <select name="raggruppa" [(ngModel)]="raggruppa" (ngModelChange)="carica()">
          <option value="progetto">Progetto</option>
          <option value="cliente">Cliente</option>
          <option value="centroCosto">Centro di costo</option>
        </select>
      </label>
      <span class="spazio"></span>
      <app-pulsante-scarica base="/api/fatturazione" percorso="previsione" [filtri]="filtri()" />
    </div>
    @if (errore()) {
      <p class="errore">{{ errore() }}</p>
    }
    @if (dati(); as p) {
      <div class="riepilogo">
        <div><span>Fatturato nel periodo</span><strong>{{ euroIntero(p.totali.fatturatoCentesimi) }}</strong></div>
        <div><span>Previsto nel periodo</span><strong>{{ euroIntero(p.totali.previstoCentesimi) }}</strong></div>
        <div><span>di cui consuntivi stimati</span><strong>{{ euroIntero(p.totali.stimatoCentesimi) }}</strong></div>
        <div><span>Rate senza data</span><strong>{{ euroIntero(p.totali.senzaDataCentesimi) }}</strong></div>
      </div>

      <div class="grafico viz-root">
        <div class="legenda">
          <span><i class="campione fatturato"></i>Fatturato</span>
          <span><i class="campione rate"></i>Rate previste</span>
          <span><i class="campione stimato"></i>Consuntivi stimati</span>
        </div>
        <div class="area" (mouseleave)="sopra.set(null)">
          <svg [attr.viewBox]="'0 0 ' + L + ' ' + H" role="img" [attr.aria-label]="'Fatturato e previsto per mese, ' + p.mesi.length + ' mesi'">
            @for (t of scala(); track t) {
              <line class="griglia" [attr.x1]="SINISTRA" [attr.x2]="L - DESTRA" [attr.y1]="y(t)" [attr.y2]="y(t)" />
              <text class="asse" [attr.x]="SINISTRA - 6" [attr.y]="y(t) + 4" text-anchor="end">{{ etichettaScala(t) }}</text>
            }
            @if (xOggi(); as xo) {
              <line class="oggi" [attr.x1]="xo" [attr.x2]="xo" [attr.y1]="ALTO - 6" [attr.y2]="H - BASSO" />
              <text class="asse" [attr.x]="xo + 4" [attr.y]="ALTO + 2">previsto →</text>
              <text class="asse" [attr.x]="xo - 4" [attr.y]="ALTO + 2" text-anchor="end">← fatturato</text>
            }
            @for (b of barre(); track b.mese; let i = $index) {
              <g [attr.data-mese]="b.mese">
                <rect class="bersaglio" [attr.x]="b.x - b.passo / 2" [attr.y]="ALTO" [attr.width]="b.passo" [attr.height]="H - ALTO - BASSO" (mouseenter)="sopra.set(i)" />
                @for (s of b.segmenti; track s.classe) {
                  <path [class]="'segmento ' + s.classe" [attr.d]="s.d" />
                }
                @if (i % passoEtichette() === 0) {
                  <text class="asse" [attr.x]="b.x" [attr.y]="H - BASSO + 16" text-anchor="middle">{{ meseBreve(b.mese) }}</text>
                }
              </g>
            }
            <line class="base" [attr.x1]="SINISTRA" [attr.x2]="L - DESTRA" [attr.y1]="y(0)" [attr.y2]="y(0)" />
          </svg>
          @if (sopra() !== null) {
            @let b = barre()[sopra()!];
            <div class="suggerimento" [style.left.%]="(b.x / L) * 100">
              <div class="titolo">{{ meseBreve(b.mese) }} · {{ b.tipo === 'fatturato' ? 'fatturato' : 'previsto' }}</div>
              @if (b.parti.fatturato) {
                <div><i class="campione fatturato"></i>Fatturato {{ euroIntero(b.parti.fatturato) }}</div>
              }
              @if (b.parti.rate) {
                <div><i class="campione rate"></i>Rate previste {{ euroIntero(b.parti.rate) }}</div>
              }
              @if (b.parti.stimato) {
                <div><i class="campione stimato"></i>Consuntivi stimati {{ euroIntero(b.parti.stimato) }}</div>
              }
              <div class="totale">Totale {{ euroIntero(b.totale) }}</div>
            </div>
          }
        </div>
      </div>

      <div class="tabella">
        <table class="elenco previsione">
          <thead>
            <tr>
              <th class="fisso">{{ titoloGruppo[p.raggruppa] }}</th>
              @for (m of p.mesi; track m.mese) {
                <th class="num" [class.futuro]="m.tipo === 'previsto'">{{ meseBreve(m.mese) }}</th>
              }
              <th class="num">Fatturato</th>
              <th class="num">Previsto</th>
              <th class="num">Senza data</th>
            </tr>
          </thead>
          <tbody>
            @for (r of p.righe; track r.chiave) {
              <tr [attr.data-riga]="r.codice ?? r.nome">
                <td class="fisso"><strong>{{ r.codice }}</strong> {{ r.nome }}</td>
                @for (c of r.mesi; track $index) {
                  <td class="num" [class.futuro]="p.mesi[$index].tipo === 'previsto'" [class.stimato]="c.stimatoCentesimi > 0" [attr.title]="c.stimatoCentesimi ? 'di cui stimati ' + euroIntero(c.stimatoCentesimi) : null">
                    {{ c.importoCentesimi ? euroIntero(c.importoCentesimi) : '' }}
                  </td>
                }
                <td class="num">{{ euroIntero(r.fatturatoCentesimi) }}</td>
                <td class="num"><strong>{{ euroIntero(r.previstoCentesimi) }}</strong></td>
                <td class="num">{{ r.senzaDataCentesimi ? euroIntero(r.senzaDataCentesimi) : '' }}</td>
              </tr>
            } @empty {
              <tr><td [attr.colspan]="p.mesi.length + 4" class="tenue">Nessun progetto con un piano di fatturazione confermato di cui vedi gli importi.</td></tr>
            }
          </tbody>
          @if (p.righe.length) {
            <tfoot>
              <tr>
                <td class="fisso"><strong>Totale</strong></td>
                @for (c of p.totali.mesi; track $index) {
                  <td class="num" [class.futuro]="p.mesi[$index].tipo === 'previsto'">{{ euroIntero(c.importoCentesimi) }}</td>
                }
                <td class="num"><strong>{{ euroIntero(p.totali.fatturatoCentesimi) }}</strong></td>
                <td class="num"><strong>{{ euroIntero(p.totali.previstoCentesimi) }}</strong></td>
                <td class="num">{{ euroIntero(p.totali.senzaDataCentesimi) }}</td>
              </tr>
            </tfoot>
          }
        </table>
      </div>
      <p class="nota">In corsivo i mesi con consuntivi stimati (passa sopra per la parte stimata). Il mese in corso somma le fatture già emesse e il previsto.</p>
    } @else if (!errore()) {
      <p class="tenue">Caricamento…</p>
    }
  `,
  styles: `
    .viz-root { --series-1: #257de0; --series-2: #f47230; --series-3: #00b894; --surface-1: #ffffff; --text-secondary: #5a6478; }
    .sottotitolo { color: var(--testo-tenue, #5a6478); max-width: 820px; }
    .naviga { margin: 0 0 0.25rem; }
    .filtri { display: flex; gap: 12px; align-items: center; margin: 0.75rem 0; }
    .filtri label { display: flex; gap: 6px; align-items: center; }
    .spazio { flex: 1; }
    .riepilogo { display: flex; flex-wrap: wrap; gap: 1rem; margin: 0.5rem 0 1rem; }
    .riepilogo div { display: flex; flex-direction: column; padding: 0.5rem 0.9rem; border: 1px solid #d5dbe7; border-radius: 8px; min-width: 11rem; }
    .riepilogo span { font-size: 0.8rem; color: #5a6478; }
    .riepilogo strong { font-size: 1.15rem; }
    .grafico { border: 1px solid #d5dbe7; border-radius: 8px; padding: 0.5rem 0.75rem; background: var(--surface-1); }
    .legenda { display: flex; gap: 1rem; font-size: 0.85rem; color: #3d4556; margin-bottom: 0.25rem; }
    .campione { display: inline-block; width: 10px; height: 10px; border-radius: 2px; margin-right: 5px; vertical-align: -1px; }
    .campione.fatturato { background: var(--series-1); }
    .campione.rate { background: var(--series-2); }
    .campione.stimato { background: var(--series-3); }
    .area { position: relative; }
    svg { width: 100%; height: auto; display: block; }
    .griglia { stroke: #e9ecf1; stroke-width: 1; }
    .base { stroke: #9aa3b2; stroke-width: 1; }
    .oggi { stroke: #9aa3b2; stroke-width: 1; stroke-dasharray: 3 3; }
    text.asse { font-size: 11px; fill: var(--text-secondary); }
    .bersaglio { fill: transparent; }
    .segmento { stroke: var(--surface-1); stroke-width: 2; pointer-events: none; }
    .segmento.fatturato { fill: var(--series-1); }
    .segmento.rate { fill: var(--series-2); }
    .segmento.stimato { fill: var(--series-3); }
    .suggerimento { position: absolute; top: 8px; transform: translateX(12px); background: #fff; border: 1px solid #d8dde6; border-radius: 6px; padding: 6px 9px; font-size: 0.82rem; box-shadow: 0 2px 6px rgba(0, 0, 0, 0.08); pointer-events: none; white-space: nowrap; }
    .suggerimento .titolo { color: #5a6478; margin-bottom: 2px; }
    .suggerimento .totale { font-weight: 600; margin-top: 2px; }
    .tabella { overflow-x: auto; margin-top: 1rem; }
    table.previsione { font-size: 0.82rem; white-space: nowrap; }
    table.previsione th.futuro, table.previsione td.futuro { background: #fbfcfe; }
    td.stimato { font-style: italic; }
    .fisso { position: sticky; left: 0; background: #fff; z-index: 1; min-width: 14rem; }
    tfoot td { border-top: 2px solid #d5dbe7; }
  `,
})
export class PrevisionePagina {
  private readonly api = inject(FatturazioneApiService);

  protected readonly L = L;
  protected readonly H = H;
  protected readonly SINISTRA = SINISTRA;
  protected readonly DESTRA = DESTRA;
  protected readonly ALTO = ALTO;
  protected readonly BASSO = BASSO;
  protected readonly euroIntero = euroIntero;
  protected readonly meseBreve = meseBreve;
  protected readonly titoloGruppo: Record<Raggruppa, string> = { progetto: 'Progetto', cliente: 'Cliente', centroCosto: 'Centro di costo' };

  protected raggruppa: Raggruppa = 'progetto';
  protected readonly scelteMesi = [6, 12, 18, 24, 36];
  protected da = spostaMese(meseCorrente(), -12);
  protected quanti = 24;
  protected readonly filtri = signal<Record<string, string>>({ da: this.da, mesi: '24', raggruppa: 'progetto' });
  protected readonly dati = signal<Previsione | null>(null);
  protected readonly errore = signal('');
  protected readonly sopra = signal<number | null>(null);

  protected readonly scala = computed(() => tacche(Math.max(0, ...(this.dati()?.totali.mesi.map((c) => c.importoCentesimi) ?? [0]))));
  private readonly massimo = computed(() => this.scala().at(-1) || 1);

  protected readonly barre = computed(() => {
    const p = this.dati();
    if (!p) return [];
    const passo = (L - SINISTRA - DESTRA) / p.mesi.length;
    const larghezza = Math.max(passo * 0.6, 4);
    return p.mesi.map((m, i) => {
      const c = p.totali.mesi[i];
      const parti = partiBarra(c, m.tipo);
      const x = SINISTRA + passo * (i + 0.5);
      const segmenti: { classe: string; d: string }[] = [];
      let base = 0;
      const ordine = [
        ['fatturato', parti.fatturato],
        ['rate', parti.rate],
        ['stimato', parti.stimato],
      ] as const;
      const ultimo = [...ordine].reverse().find(([, v]) => v > 0)?.[0];
      for (const [classe, valore] of ordine) {
        if (valore <= 0) continue;
        segmenti.push({ classe, d: this.rettangolo(x - larghezza / 2, this.y(base + valore), larghezza, this.y(base) - this.y(base + valore), classe === ultimo) });
        base += valore;
      }
      return { mese: m.mese, tipo: m.tipo, x, passo, parti, totale: c.importoCentesimi, segmenti };
    });
  });

  /** Linea tra fatturato e previsto, solo se il periodo li ha entrambi. */
  protected readonly xOggi = computed(() => {
    const p = this.dati();
    if (!p) return null;
    const passati = p.mesi.filter((m) => m.tipo === 'fatturato').length;
    if (!passati || passati === p.mesi.length) return null;
    return SINISTRA + ((L - SINISTRA - DESTRA) / p.mesi.length) * passati;
  });

  /** Etichette dei mesi: tutte fino a 12 mesi, una ogni due fino a 24, una ogni tre oltre. */
  protected readonly passoEtichette = computed(() => {
    const n = this.dati()?.mesi.length ?? 24;
    return n <= 12 ? 1 : n <= 24 ? 2 : 3;
  });

  ngOnInit() {
    this.carica();
  }

  protected sposta(n: number) {
    this.da = spostaMese(this.da || meseCorrente(), n);
    this.carica();
  }

  protected periodoBase() {
    this.da = spostaMese(meseCorrente(), -12);
    this.quanti = 24;
    this.carica();
  }

  protected carica() {
    if (!this.da) return;
    this.errore.set('');
    this.sopra.set(null);
    this.filtri.set({ da: this.da, mesi: String(this.quanti), raggruppa: this.raggruppa });
    this.api.previsione(this.filtri()).subscribe({ next: (p) => this.dati.set(p), error: (e) => this.errore.set(messaggioErrore(e)) });
  }

  protected y(valore: number) {
    return H - BASSO - ((H - ALTO - BASSO) * valore) / this.massimo();
  }

  protected etichettaScala(c: number) {
    const euro = c / 100;
    return euro >= 1000 ? `${(euro / 1000).toLocaleString('it-IT', { maximumFractionDigits: 1 })}k €` : `${euro} €`;
  }

  /** Rettangolo; quello in cima alla barra con gli angoli alti arrotondati (4 px). */
  private rettangolo(x: number, y: number, w: number, h: number, inCima: boolean) {
    const r = inCima ? Math.min(4, w / 2, h) : 0;
    return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
  }
}
