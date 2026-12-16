import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PulsanteScarica } from '../consuntivazione/pulsante-scarica';
import { messaggioErrore } from '../core/errori';
import { FatturazioneApiService } from './fatturazione-api.service';
import { euroIntero, meseBreve, partiBarra, type Previsione, type Raggruppa, tacche } from './modelli';

/** Geometria del grafico (unità del viewBox). */
const L = 960;
const H = 300;
const SINISTRA = 64;
const DESTRA = 8;
const ALTO = 16;
const BASSO = 36;

/**
 * Previsione di fatturazione (fase 6, G6; RF-10): grafico a barre di 24 mesi (12 passati col fatturato registrato, il
 * mese in corso e gli 11 successivi col previsto: fatturato del mese, rate previste e consuntivi stimati impilati) e
 * tabella per progetto, cliente o centro di costo con gli stessi totali; Excel e CSV. Solo progetti con gli euro visibili.
 */
@Component({
  selector: 'app-previsione',
  imports: [FormsModule, RouterLink, PulsanteScarica],
  template: `
    <p class="naviga"><a routerLink="/fatturazione">← Fatturazione</a></p>
    <h1>Previsione</h1>
    <p class="sottotitolo">
      Fatturato registrato nei 12 mesi passati e previsto nei prossimi 12: rate alla loro data (quelle in ritardo nel mese in corso) e
      consuntivi stimati dalle allocazioni del Pianificatore o, senza allocazioni, dalla media degli ultimi 3 mesi.
    </p>
    <div class="filtri">
      <label>
        Per
        <select name="raggruppa" [(ngModel)]="raggruppa" (ngModelChange)="carica()">
          <option value="progetto">Progetto</option>
          <option value="cliente">Cliente</option>
          <option value="centroCosto">Centro di costo</option>
        </select>
      </label>
      <span class="spazio"></span>
      <app-pulsante-scarica base="/api/fatturazione" percorso="previsione" [filtri]="{ raggruppa: raggruppa }" />
    </div>
    @if (errore()) {
      <p class="errore">{{ errore() }}</p>
    }
    @if (dati(); as p) {
      <div class="riepilogo">
        <div><span>Fatturato 12 mesi</span><strong>{{ euroIntero(p.totali.fatturatoCentesimi) }}</strong></div>
        <div><span>Previsto 12 mesi</span><strong>{{ euroIntero(p.totali.previstoCentesimi) }}</strong></div>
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
          <svg [attr.viewBox]="'0 0 ' + L + ' ' + H" role="img" aria-label="Fatturato e previsto per mese, 24 mesi">
            @for (t of scala(); track t) {
              <line class="griglia" [attr.x1]="SINISTRA" [attr.x2]="L - DESTRA" [attr.y1]="y(t)" [attr.y2]="y(t)" />
              <text class="asse" [attr.x]="SINISTRA - 6" [attr.y]="y(t) + 4" text-anchor="end">{{ etichettaScala(t) }}</text>
            }
            <line class="oggi" [attr.x1]="xOggi()" [attr.x2]="xOggi()" [attr.y1]="ALTO - 6" [attr.y2]="H - BASSO" />
            <text class="asse" [attr.x]="xOggi() + 4" [attr.y]="ALTO + 2">previsto →</text>
            <text class="asse" [attr.x]="xOggi() - 4" [attr.y]="ALTO + 2" text-anchor="end">← fatturato</text>
            @for (b of barre(); track b.mese; let i = $index) {
              <g [attr.data-mese]="b.mese">
                <rect class="bersaglio" [attr.x]="b.x - b.passo / 2" [attr.y]="ALTO" [attr.width]="b.passo" [attr.height]="H - ALTO - BASSO" (mouseenter)="sopra.set(i)" />
                @for (s of b.segmenti; track s.classe) {
                  <path [class]="'segmento ' + s.classe" [attr.d]="s.d" />
                }
                @if (i % 2 === 0 || barre().length <= 12) {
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
                  <td class="num" [class.futuro]="$index >= 12" [class.stimato]="c.stimatoCentesimi > 0" [attr.title]="c.stimatoCentesimi ? 'di cui stimati ' + euroIntero(c.stimatoCentesimi) : null">
                    {{ c.importoCentesimi ? euroIntero(c.importoCentesimi) : '' }}
                  </td>
                }
                <td class="num">{{ euroIntero(r.fatturatoCentesimi) }}</td>
                <td class="num"><strong>{{ euroIntero(r.previstoCentesimi) }}</strong></td>
                <td class="num">{{ r.senzaDataCentesimi ? euroIntero(r.senzaDataCentesimi) : '' }}</td>
              </tr>
            } @empty {
              <tr><td [attr.colspan]="28" class="tenue">Nessun progetto con un piano di fatturazione confermato di cui vedi gli importi.</td></tr>
            }
          </tbody>
          @if (p.righe.length) {
            <tfoot>
              <tr>
                <td class="fisso"><strong>Totale</strong></td>
                @for (c of p.totali.mesi; track $index) {
                  <td class="num" [class.futuro]="$index >= 12">{{ euroIntero(c.importoCentesimi) }}</td>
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

  protected readonly xOggi = computed(() => {
    const p = this.dati();
    const n = p?.mesi.length || 24;
    const passati = p?.mesi.filter((m) => m.tipo === 'fatturato').length ?? 12;
    return SINISTRA + ((L - SINISTRA - DESTRA) / n) * passati;
  });

  ngOnInit() {
    this.carica();
  }

  protected carica() {
    this.errore.set('');
    this.api.previsione(this.raggruppa).subscribe({ next: (p) => this.dati.set(p), error: (e) => this.errore.set(messaggioErrore(e)) });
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
