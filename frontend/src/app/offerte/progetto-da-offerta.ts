import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ComuniApiService } from '../comuni/comuni-api.service';
import type { VoceAnagrafica } from '../comuni/modelli';
import { messaggioErrore } from '../core/errori';
import { type AnteprimaProgetto, euro, giorniTesto } from './modelli';
import { OfferteApiService } from './offerte-api.service';

interface Bozza {
  codice: string;
  titolo: string;
  descrizione: string;
  centroCostoId: string;
  pmRisorsaId: string;
  attivita: { codice: string; descrizione: string; stimaGiorni: number }[];
}

/**
 * Dall'offerta vinta al progetto (fase 5, blocco F4), sotto /offerte/:id/progetto: anteprima del progetto In
 * valutazione da correggere (codice, titolo, descrizione, centro di costo, PM, codici e descrizioni delle
 * attività) e confermare. Stime manageriali e stime delle attività vengono dall'offerta e non si cambiano qui:
 * dopo la creazione si modificano nel progetto, come sempre.
 */
@Component({
  selector: 'app-progetto-da-offerta',
  imports: [FormsModule, RouterLink],
  template: `
    <p class="briciole"><a routerLink="/offerte">Offerte e preventivi</a> › <a routerLink="/offerte/elenco">Offerte</a> ›
      @if (anteprima(); as a) {
        <a [routerLink]="['/offerte', a.offerta._id]">{{ a.offerta.numero }}</a> ›
      }
    </p>
    <h1>Nuovo progetto dall'offerta vinta</h1>
    @if (errore()) {
      <p class="errore">{{ errore() }}</p>
    }
    @if (anteprima(); as a) {
      <p class="nota">
        Dati dall'offerta {{ a.offerta.numero }}, revisione {{ a.offerta.revisione }} inviata al cliente. Il progetto nasce In valutazione, collegato all'offerta;
        il prezzo resta sull'offerta e la scheda costi del progetto lo mostra come ricavo previsto.
      </p>
      <form (ngSubmit)="crea(a)">
        <div class="griglia">
          <label>Codice del progetto <input name="codice" required maxlength="40" [(ngModel)]="b.codice" /></label>
          <label class="largo">Titolo <input name="titolo" required maxlength="200" [(ngModel)]="b.titolo" /></label>
          <label>Cliente <input name="cliente" [value]="a.proposta.cliente ?? ''" disabled /></label>
          <label>
            Centro di costo
            <select name="centroCostoId" required [(ngModel)]="b.centroCostoId">
              <option value="" disabled>Scegli</option>
              @for (c of centri(); track c._id) {
                <option [value]="c._id">{{ c.codice }} — {{ c.descrizione }}</option>
              }
            </select>
          </label>
          <label>
            PM del progetto
            <select name="pmRisorsaId" required [(ngModel)]="b.pmRisorsaId">
              <option value="" disabled>Scegli</option>
              @for (p of a.pmPossibili; track p.risorsaId) {
                <option [value]="p.risorsaId">{{ p.nome }} ({{ p.abilitazione }})</option>
              }
            </select>
            @if (!a.proposta.pmRisorsaId) {
              <small>Il responsabile dell'offerta non è un PM con una risorsa: scegli chi gestirà il progetto.</small>
            }
          </label>
          <label class="largo">Descrizione <textarea name="descrizione" rows="2" maxlength="2000" [(ngModel)]="b.descrizione"></textarea></label>
        </div>

        <h2>Stime manageriali</h2>
        <p class="stime">
          <strong>{{ giorniTesto(a.proposta.stime.managerialeGiorni) }} gg</strong> (giorni con contingenza)
          @if (a.proposta.stime.managerialeCentesimi != null) {
            · <strong>{{ euro(a.proposta.stime.managerialeCentesimi) }}</strong> (costo stimato: è il budget che l'EVM confronta con il consuntivato)
          }
          · stima definitiva vuota: la imposta il PM dopo l'analisi.
        </p>

        <h2>Attività</h2>
        <table class="elenco attivita">
          <thead>
            <tr>
              <th style="width: 12rem">Codice</th>
              <th>Descrizione</th>
              <th class="numero" style="width: 9rem">Stima (gg)</th>
            </tr>
          </thead>
          <tbody>
            @for (x of b.attivita; track $index) {
              <tr>
                <td><input [attr.name]="'att-codice-' + $index" required maxlength="40" [(ngModel)]="x.codice" [ngModelOptions]="{ standalone: true }" /></td>
                <td><input [attr.name]="'att-descr-' + $index" required maxlength="500" [(ngModel)]="x.descrizione" [ngModelOptions]="{ standalone: true }" /></td>
                <td class="numero">{{ giorniTesto(x.stimaGiorni) }}</td>
              </tr>
            }
          </tbody>
        </table>
        <p class="tenue">Una per gruppo della stima, con i giorni del gruppo compresa la contingenza. Le allocazioni del Pianificatore non si creano in automatico.</p>

        <div class="azioni">
          <button type="submit" class="primario" [disabled]="inCorso() || !pronta()">Crea il progetto</button>
          <a class="bottone" [routerLink]="['/offerte', a.offerta._id]">Annulla</a>
        </div>
      </form>
    } @else if (!errore()) {
      <p class="tenue">Caricamento…</p>
    }
  `,
  styles: `
    .briciole { margin: 0; font-size: 0.85rem; }
    .griglia { display: grid; grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr)); gap: 0.75rem 1rem; align-items: start; }
    .griglia label { display: grid; gap: 0.25rem; font-size: 0.85rem; color: #5a6478; }
    .griglia label > input, .griglia label > select, .griglia label > textarea { color: #212529; }
    .largo { grid-column: 1 / -1; }
    small { color: #8a93a6; font-size: 0.75rem; }
    textarea { font: inherit; font-size: 0.9rem; padding: 6px 10px; border: 1px solid #ced4da; border-radius: 6px; }
    h2 { font-size: 1.05rem; margin: 1.5rem 0 0.5rem; }
    .stime { margin: 0; }
    .attivita input { width: 100%; box-sizing: border-box; }
    .numero { text-align: right; font-variant-numeric: tabular-nums; }
    .azioni { display: flex; gap: 0.5rem; margin-top: 1rem; }
  `,
})
export class ProgettoDaOfferta {
  private readonly api = inject(OfferteApiService);
  private readonly comuni = inject(ComuniApiService);
  private readonly router = inject(Router);
  private readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id')!;

  protected readonly euro = euro;
  protected readonly giorniTesto = giorniTesto;
  protected readonly anteprima = signal<AnteprimaProgetto | null>(null);
  protected readonly centri = signal<VoceAnagrafica[]>([]);
  protected readonly errore = signal('');
  protected readonly inCorso = signal(false);
  protected b: Bozza = { codice: '', titolo: '', descrizione: '', centroCostoId: '', pmRisorsaId: '', attivita: [] };

  constructor() {
    this.comuni.voci('centri-costo', true).subscribe({ next: (c) => this.centri.set(c), error: (e) => this.errore.set(messaggioErrore(e)) });
    this.api.anteprimaProgetto(this.id).subscribe({
      next: (a) => {
        const p = a.proposta;
        this.b = {
          codice: p.codice,
          titolo: p.titolo,
          descrizione: p.descrizione ?? '',
          centroCostoId: p.centroCostoId ?? '',
          pmRisorsaId: p.pmRisorsaId ?? '',
          attivita: p.attivita.map((x) => ({ ...x })),
        };
        this.anteprima.set(a);
      },
      error: (e) => this.errore.set(messaggioErrore(e)),
    });
  }

  protected pronta() {
    const b = this.b;
    return !!(b.codice.trim() && b.titolo.trim() && b.centroCostoId && b.pmRisorsaId && b.attivita.every((x) => x.codice.trim() && x.descrizione.trim()));
  }

  protected crea(a: AnteprimaProgetto) {
    this.errore.set('');
    this.inCorso.set(true);
    this.api
      .creaProgetto(a.offerta._id, {
        codice: this.b.codice.trim(),
        titolo: this.b.titolo.trim(),
        descrizione: this.b.descrizione.trim() || null,
        centroCostoId: this.b.centroCostoId,
        pmRisorsaId: this.b.pmRisorsaId,
        attivita: this.b.attivita.map((x) => ({ codice: x.codice.trim(), descrizione: x.descrizione.trim() })),
      })
      .subscribe({
        next: (r) => this.router.navigate(['/comuni/progetti', r.progetto._id]),
        error: (e) => {
          this.inCorso.set(false);
          this.errore.set(messaggioErrore(e));
        },
      });
  }
}
