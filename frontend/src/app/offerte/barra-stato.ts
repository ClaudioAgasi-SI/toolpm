import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import type { Observable } from 'rxjs';
import { messaggioErrore } from '../core/errori';
import { type Azione, dataIt, type DettaglioOfferta, NOMI_STATO, nomePersona, type Persona, TONO_STATO } from './modelli';
import { OfferteApiService } from './offerte-api.service';

const NOMI_AZIONE: Record<Azione, string> = {
  inviaInApprovazione: 'Invia in approvazione',
  approva: 'Approva',
  respingi: 'Respingi',
  segnaInviata: 'Segna inviata al cliente',
  nuovaRevisione: 'Nuova revisione',
  vinta: 'Vinta',
  persa: 'Persa',
  ritira: 'Ritira',
  creaProgetto: 'Crea il progetto',
};
const PRIMARIE: Azione[] = ['inviaInApprovazione', 'approva', 'segnaInviata', 'vinta', 'creaProgetto'];

/**
 * Barra di stato di un'offerta (fase 5, blocco F3): stato, riepilogo di approvazione, rifiuto, invio, validità
 * ed esito, e i soli pulsanti delle azioni possibili per chi guarda (le decide il backend). Ogni azione apre
 * un piccolo modulo di conferma; la risposta è il dettaglio aggiornato, che la pagina riceve con `aggiornato`.
 */
@Component({
  selector: 'app-barra-stato',
  imports: [FormsModule, RouterLink],
  template: `
    @let d = dettaglio();
    @let o = d.offerta;
    @let r = d.revisione;
    <section class="barra-stato">
      <div class="riepilogo">
        <span class="pallino" [attr.data-tono]="toni[o.stato]">{{ nomiStato[o.stato] }}</span>
        @if (o.scaduta) {
          <span class="pallino" data-tono="attenzione">Scaduta</span>
        }
        @if (o.esito) {
          <span>
            {{ nomiStato[o.esito.stato] }} il {{ dataIt(o.esito.data) }} ({{ nome(o.esito.da) }}){{ o.esito.motivo ? ' · ' + o.esito.motivo : '' }}{{ o.esito.nota ? ' · ' + o.esito.nota : '' }}
          </span>
        } @else if (o.inviataIl) {
          <span>Inviata il {{ dataIt(o.inviataIl) }}{{ o.fineValidita ? ', valida fino al ' + dataIt(o.fineValidita) : '' }}</span>
        }
        @if (r?.approvazione; as a) {
          <span>Rev. {{ r!.numero }} approvata da {{ nome(a.da) }} il {{ dataIt(a.il) }}{{ a.nota ? ' · «' + a.nota + '»' : '' }}</span>
        } @else if (r?.stato === 'inApprovazione') {
          <span>Rev. {{ r!.numero }} in approvazione, preparata da {{ nome(r!.preparataDa) }}</span>
        }
        @if (d.progetto; as pr) {
          <span>Progetto <a [routerLink]="['/comuni/progetti', pr._id]">{{ pr.codice }}</a></span>
        }
        @if (r?.stato === 'bozza' && r?.rifiuto; as rf) {
          <span class="respinta">Respinta da {{ nome(rf.da) }} il {{ dataIt(rf.il) }}: {{ rf.motivo }}</span>
        }
      </div>

      @if (d.azioni.length) {
        <div class="azioni">
          @for (a of d.azioni; track a) {
            @if (a === 'creaProgetto') {
              <a class="bottone primario" [routerLink]="['/offerte', o._id, 'progetto']">{{ nomiAzione[a] }}</a>
            } @else {
              <button type="button" [class.primario]="primarie.includes(a)" [class.scelta]="aperta() === a" (click)="apri(a)">{{ nomiAzione[a] }}</button>
            }
          }
        </div>
      }
      @if (d.notaAzioni) {
        <p class="nota">{{ d.notaAzioni }}</p>
      }

      @if (aperta(); as a) {
        <form class="modulo" (ngSubmit)="conferma(a)">
          @switch (a) {
            @case ('inviaInApprovazione') {
              <p>Tariffe e totali restano fotografati a oggi e la stima non si modifica più, salvo rifiuto. Approva un PMSenior.</p>
              @if (!stimaSalvata()) {
                <p class="errore">La stima ha modifiche non ancora salvate: attendi "Salvato".</p>
              }
            }
            @case ('approva') {
              @if (r?.sottoMargineMinimo) {
                <p class="pallino" data-tono="attenzione">Margine sotto il minimo del {{ r?.margineMinimoPercento }}%: la nota è obbligatoria.</p>
              }
              <label>Nota{{ r?.sottoMargineMinimo ? '' : ' (facoltativa)' }}<textarea name="nota" rows="2" maxlength="2000" [(ngModel)]="nota"></textarea></label>
            }
            @case ('respingi') {
              <label>Motivo del rifiuto<textarea name="motivo" rows="2" maxlength="2000" required [(ngModel)]="motivo"></textarea></label>
              <p class="tenue">La revisione torna in bozza al responsabile; le tariffe si ricalcolano da oggi.</p>
            }
            @case ('segnaInviata') {
              <label>Data d'invio <input type="date" name="data" [max]="oggi" [(ngModel)]="data" required /></label>
              <p class="tenue">Da qui parte la validità di {{ o.validitaGiorni ?? '—' }} giorni e la revisione {{ r?.numero }} non si modifica più.</p>
            }
            @case ('nuovaRevisione') {
              <p>La revisione {{ r?.numero }} diventa superata; la {{ (r?.numero ?? 0) + 1 }} parte come sua copia, in bozza.</p>
            }
            @case ('persa') {
              <label>
                Motivo
                <select name="motivo" required [(ngModel)]="motivo">
                  <option value="" disabled>Scegli</option>
                  @for (m of d.motiviPerdita; track m) {
                    <option [value]="m">{{ m }}</option>
                  }
                </select>
              </label>
              <label>Data <input type="date" name="data" [max]="oggi" [(ngModel)]="data" /></label>
              <label>Nota (facoltativa)<textarea name="nota" rows="2" maxlength="2000" [(ngModel)]="nota"></textarea></label>
            }
            @case ('vinta') {
              <label>Data <input type="date" name="data" [max]="oggi" [(ngModel)]="data" /></label>
              <label>Nota (facoltativa)<textarea name="nota" rows="2" maxlength="2000" [(ngModel)]="nota"></textarea></label>
              <p class="tenue">Dopo la conferma si apre l'anteprima del progetto da creare.</p>
            }
            @case ('ritira') {
              <label>Nota (facoltativa)<textarea name="nota" rows="2" maxlength="2000" [(ngModel)]="nota"></textarea></label>
              <p class="tenue">Un'offerta ritirata è chiusa: non si riapre.</p>
            }
          }
          <div class="pulsanti">
            <button type="submit" class="primario" [disabled]="inCorso() || !pronta(a)">Conferma: {{ nomiAzione[a].toLowerCase() }}</button>
            <button type="button" (click)="chiudi()">Annulla</button>
          </div>
        </form>
      }
      @if (errore()) {
        <div class="errore">
          {{ errore() }}
          @if (problemi().length > 1) {
            <ul>
              @for (p of problemi(); track p) {
                <li>{{ p }}</li>
              }
            </ul>
          }
        </div>
      }
    </section>
  `,
  styles: `
    .barra-stato { border: 1px solid #d5dbe7; border-radius: 8px; padding: 0.6rem 0.9rem; background: #f8f9fb; margin: 0.75rem 0; display: grid; gap: 0.5rem; }
    .riepilogo { display: flex; flex-wrap: wrap; gap: 0.4rem 1rem; align-items: center; font-size: 0.9rem; color: #343a40; }
    .respinta { color: #b42318; }
    .azioni { display: flex; flex-wrap: wrap; gap: 0.5rem; }
    .scelta { outline: 2px solid var(--accento); outline-offset: 1px; }
    .modulo { display: grid; gap: 0.5rem; max-width: 40rem; padding-top: 0.25rem; border-top: 1px solid #e3e7ef; }
    .modulo p { margin: 0; }
    .modulo label { display: grid; gap: 0.25rem; font-size: 0.85rem; color: #5a6478; }
    .modulo label input[type='date'] { max-width: 11rem; }
    textarea { font: inherit; font-size: 0.9rem; padding: 6px 10px; border: 1px solid #ced4da; border-radius: 6px; color: #212529; }
    .pulsanti { display: flex; gap: 0.5rem; }
    .errore ul { margin: 0.25rem 0 0; padding-left: 1.2rem; }
    .pallino { white-space: normal; }
  `,
})
export class BarraStato {
  private readonly api = inject(OfferteApiService);
  private readonly router = inject(Router);

  readonly dettaglio = input.required<DettaglioOfferta>();
  readonly persone = input.required<Persona[]>();
  /** Versione della stima corrente come la vede la pagina (dopo l'ultimo salvataggio automatico). */
  readonly versioneStima = input.required<number>();
  /** Falso mentre la stima ha modifiche non ancora salvate. */
  readonly stimaSalvata = input(true);

  readonly aggiornato = output<DettaglioOfferta>();

  protected readonly nomiStato = NOMI_STATO;
  protected readonly toni = TONO_STATO;
  protected readonly nomiAzione = NOMI_AZIONE;
  protected readonly primarie = PRIMARIE;
  protected readonly dataIt = dataIt;
  protected readonly oggi = new Date().toISOString().slice(0, 10);

  protected readonly aperta = signal<Exclude<Azione, 'creaProgetto'> | null>(null);
  protected readonly inCorso = signal(false);
  protected readonly errore = signal('');
  protected readonly problemi = signal<string[]>([]);
  protected nota = '';
  protected motivo = '';
  protected data = this.oggi;

  protected readonly revisione = computed(() => this.dettaglio().revisione);

  protected nome(id: string | null | undefined) {
    return id ? nomePersona(this.persone().find((p) => p.id === id)) || 'utente' : '';
  }

  protected apri(a: Azione) {
    if (a === 'creaProgetto') return;
    this.errore.set('');
    this.problemi.set([]);
    this.nota = '';
    this.motivo = '';
    this.data = this.oggi;
    this.aperta.set(this.aperta() === a ? null : a);
  }

  protected chiudi() {
    this.aperta.set(null);
  }

  protected pronta(a: Exclude<Azione, 'creaProgetto'>) {
    if (a === 'inviaInApprovazione') return this.stimaSalvata();
    if (a === 'approva') return !this.revisione()?.sottoMargineMinimo || !!this.nota.trim();
    if (a === 'respingi') return !!this.motivo.trim();
    if (a === 'persa') return !!this.motivo;
    if (a === 'segnaInviata') return !!this.data;
    return true;
  }

  protected conferma(a: Exclude<Azione, 'creaProgetto'>) {
    const d = this.dettaglio();
    const id = d.offerta._id;
    const n = d.revisione?.numero ?? d.offerta.revisioneCorrente;
    const versione = d.revisione?.stato === 'bozza' ? this.versioneStima() : (d.revisione?.versione ?? 0);
    const nota = this.nota.trim() || null;
    const richieste: Record<Exclude<Azione, 'creaProgetto'>, () => Observable<DettaglioOfferta>> = {
      inviaInApprovazione: () => this.api.inviaInApprovazione(id, n, versione),
      approva: () => this.api.esitoApprovazione(id, n, { decisione: 'approva', versione, nota }),
      respingi: () => this.api.esitoApprovazione(id, n, { decisione: 'respingi', versione, motivo: this.motivo.trim() }),
      segnaInviata: () => this.api.segnaInviata(id, this.data),
      nuovaRevisione: () => this.api.nuovaRevisione(id),
      vinta: () => this.api.esito(id, { stato: 'vinta', data: this.data || undefined, nota }),
      persa: () => this.api.esito(id, { stato: 'persa', motivo: this.motivo, data: this.data || undefined, nota }),
      ritira: () => this.api.esito(id, { stato: 'ritirata', nota }),
    };
    this.inCorso.set(true);
    this.errore.set('');
    this.problemi.set([]);
    richieste[a]().subscribe({
      next: (nuovo) => {
        this.inCorso.set(false);
        this.aperta.set(null);
        this.aggiornato.emit(nuovo);
        // Vinta: si passa subito all'anteprima del progetto (analisi: "vinta propone la creazione del progetto").
        if (a === 'vinta' && nuovo.azioni.includes('creaProgetto')) this.router.navigate(['/offerte', id, 'progetto']);
      },
      error: (e: unknown) => {
        this.inCorso.set(false);
        const problemi = e instanceof HttpErrorResponse && Array.isArray(e.error?.problemi) ? (e.error.problemi as string[]) : [];
        this.problemi.set(problemi);
        this.errore.set(problemi.length > 1 ? 'Non si può ancora inviare in approvazione:' : messaggioErrore(e));
      },
    });
  }
}
