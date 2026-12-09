import { HttpClient, HttpParams } from '@angular/common/http';
import { Component, ElementRef, inject, input, signal } from '@angular/core';
import { messaggioErrore } from '../core/errori';

/** Nome del file dall'intestazione Content-Disposition (attachment; filename="..."). */
export function nomeDaIntestazione(valore: string | null, ripiego: string) {
  return /filename="?([^";]+)"?/.exec(valore ?? '')?.[1] ?? ripiego;
}

/** Voce del menu: il valore di `formato` da mandare e il testo da mostrare. */
export interface VoceScarica {
  formato: string;
  etichetta: string;
}

const VOCI_REPORT: VoceScarica[] = [
  { formato: 'xlsx', etichetta: 'Excel (.xlsx)' },
  { formato: 'csv', etichetta: 'CSV (separato da ;)' },
];

/**
 * Pulsante "Scarica" (fase 4, blocco E6; dalla fase 5 anche per le offerte): menu dei formati, file con gli
 * stessi filtri della pagina. Il file arriva dal backend già con la riservatezza degli euro e il nome giusto.
 * `base` è la radice delle API (predefinita: la Consuntivazione); `voci` i formati del menu.
 */
@Component({
  selector: 'app-pulsante-scarica',
  host: { '(document:click)': 'chiudiFuori($event)' },
  template: `
    <span class="scarica">
      <button type="button" (click)="aperto.set(!aperto())" [disabled]="lavoro()" [attr.aria-expanded]="aperto()">
        {{ lavoro() ? 'Preparazione…' : etichetta() }} ▾
      </button>
      @if (aperto()) {
        <span class="menu" role="menu">
          @for (v of voci(); track v.formato + v.etichetta) {
            <button type="button" role="menuitem" (click)="scarica(v.formato)">{{ v.etichetta }}</button>
          }
        </span>
      }
      @if (errore()) {
        <span class="errore piccolo">{{ errore() }}</span>
      }
    </span>
  `,
  styles: `
    .scarica { position: relative; display: inline-flex; gap: 0.5rem; align-items: center; }
    .menu { position: absolute; top: 100%; right: 0; z-index: 5; display: flex; flex-direction: column; background: #fff; border: 1px solid #d8dde6;
      border-radius: 6px; box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1); padding: 4px; margin-top: 4px; min-width: 12rem;
      button { background: none; border: none; text-align: left; padding: 6px 10px; cursor: pointer; border-radius: 4px; white-space: nowrap; }
      button:hover { background: #eef3fa; } }
    .piccolo { font-size: 0.8rem; }
  `,
})
export class PulsanteScarica {
  private readonly http = inject(HttpClient);
  /** Radice delle API, es. "/api/offerte". */
  readonly base = input('/api/consuntivazione');
  /** Percorso sotto la radice, es. "report/costi". */
  readonly percorso = input.required<string>();
  readonly voci = input<VoceScarica[]>(VOCI_REPORT);
  readonly filtri = input<Record<string, string | undefined>>({});
  readonly etichetta = input('Scarica');

  protected readonly aperto = signal(false);
  protected readonly lavoro = signal(false);
  protected readonly errore = signal('');

  private readonly elemento = inject(ElementRef<HTMLElement>);

  /** Un clic fuori dal pulsante chiude il menu. */
  protected chiudiFuori(e: Event) {
    if (this.aperto() && !(this.elemento.nativeElement as HTMLElement).contains(e.target as Node)) this.aperto.set(false);
  }

  protected scarica(formato: string) {
    this.aperto.set(false);
    this.lavoro.set(true);
    this.errore.set('');
    let params = new HttpParams().set('formato', formato);
    for (const [k, v] of Object.entries(this.filtri())) if (v) params = params.set(k, v);
    const url = this.percorso() ? `${this.base()}/${this.percorso()}` : this.base();
    this.http.get(url, { params, responseType: 'blob', observe: 'response' }).subscribe({
      next: (r) => {
        const url = URL.createObjectURL(r.body!);
        const a = document.createElement('a');
        a.href = url;
        a.download = nomeDaIntestazione(r.headers.get('Content-Disposition'), `toolpm.${formato}`);
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
        this.lavoro.set(false);
      },
      error: async (e) => {
        // L'errore arriva come blob: si legge il messaggio JSON.
        let messaggio = messaggioErrore(e);
        try {
          const corpo = JSON.parse(await (e.error as Blob).text()) as { message?: string | string[] };
          if (corpo.message) messaggio = Array.isArray(corpo.message) ? corpo.message.join('; ') : corpo.message;
        } catch {
          /* resta il messaggio generico */
        }
        this.errore.set(messaggio);
        this.lavoro.set(false);
      },
    });
  }
}
