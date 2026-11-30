import { Component, computed, effect, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { VoceAnagrafica } from '../comuni/modelli';
import { type DatiTestata, nomePersona, type Offerta, type Persona, TIPI_OFFERTA, type TipoOfferta } from './modelli';

interface Bozza {
  clienteId: string;
  titolo: string;
  descrizione: string;
  tipo: TipoOfferta;
  centroCostoId: string;
  dataRichiesta: string;
  scadenzaRisposta: string;
  validitaGiorni: number | null;
  responsabileId: string;
  stimatori: string[];
}

/**
 * Testata di un'offerta (fase 5, blocco F2): usata per la nuova offerta e nella pagina dell'offerta.
 * In sola lettura quando `modificabile` è falso. Cliente e tipo si cambiano solo in bozza; il responsabile
 * lo sceglie un PMSenior. Non chiama le API: emette `salva` con i dati.
 */
@Component({
  selector: 'app-testata-offerta',
  imports: [FormsModule],
  template: `
    <form class="griglia" (ngSubmit)="invia()">
      <label class="largo">
        Titolo
        <input name="titolo" required maxlength="200" [(ngModel)]="b.titolo" [disabled]="!modificabile()" />
      </label>
      <label>
        Cliente
        <select name="clienteId" required [(ngModel)]="b.clienteId" [disabled]="!modificabile() || !inBozza()">
          <option value="" disabled>Scegli il cliente</option>
          @for (c of clienti(); track c._id) {
            <option [value]="c._id">{{ c.codice }} — {{ c.ragioneSociale }}</option>
          }
        </select>
      </label>
      <label>
        Tipo
        <select name="tipo" [(ngModel)]="b.tipo" [disabled]="!modificabile() || !inBozza()">
          @for (t of tipi; track t.valore) {
            <option [value]="t.valore">{{ t.nome }}</option>
          }
        </select>
        <small>{{ spiegazioneTipo() }}</small>
      </label>
      <label>
        Responsabile
        <select name="responsabileId" [(ngModel)]="b.responsabileId" [disabled]="!modificabile() || !cambiaResponsabile()">
          @for (p of responsabiliPossibili(); track p.id) {
            <option [value]="p.id">{{ nomePersona(p) }}</option>
          }
        </select>
      </label>
      <label>
        Centro di costo previsto
        <select name="centroCostoId" [(ngModel)]="b.centroCostoId" [disabled]="!modificabile()">
          <option value="">—</option>
          @for (c of centri(); track c._id) {
            <option [value]="c._id">{{ c.codice }} — {{ c.descrizione }}</option>
          }
        </select>
      </label>
      <label>
        Data della richiesta
        <input type="date" name="dataRichiesta" [(ngModel)]="b.dataRichiesta" [disabled]="!modificabile()" />
      </label>
      <label>
        Scadenza per la risposta
        <input type="date" name="scadenzaRisposta" [(ngModel)]="b.scadenzaRisposta" [disabled]="!modificabile()" />
      </label>
      <label>
        Validità (giorni dall'invio)
        <input type="number" name="validitaGiorni" min="1" max="365" step="1" [(ngModel)]="b.validitaGiorni" [disabled]="!modificabile()" [placeholder]="offerta() ? '' : 'predefinita'" />
      </label>
      <label class="largo">
        Descrizione
        <textarea name="descrizione" rows="2" maxlength="5000" [(ngModel)]="b.descrizione" [disabled]="!modificabile()"></textarea>
      </label>
      <div class="largo stimatori">
        <span class="titolo-campo">Stimatori</span>
        <small>Stimano i giorni di gruppi e voci; non vedono costi, prezzi né margini.</small>
        <div class="chip">
          @for (id of b.stimatori; track id) {
            <span class="pallino" data-tono="nessuno">
              {{ nomePersona(persona(id)) }}
              @if (modificabile()) {
                <button type="button" class="togli" title="Togli" (click)="togliStimatore(id)">×</button>
              }
            </span>
          } @empty {
            <span class="tenue">Nessuno</span>
          }
          @if (modificabile()) {
            <select name="nuovoStimatore" [ngModel]="''" (ngModelChange)="aggiungiStimatore($event)">
              <option value="">Aggiungi…</option>
              @for (p of stimatoriPossibili(); track p.id) {
                <option [value]="p.id">{{ nomePersona(p) }}{{ p.abilitazione ? ' (' + p.abilitazione + ')' : '' }}</option>
              }
            </select>
          }
        </div>
      </div>
      @if (modificabile()) {
        <div class="largo azioni">
          <button type="submit" class="primario" [disabled]="!b.titolo.trim() || !b.clienteId || inCorso()">{{ etichetta() }}</button>
          @if (offerta() && modificata()) {
            <button type="button" (click)="ripristina()">Annulla le modifiche</button>
          }
        </div>
      }
    </form>
  `,
  styles: `
    .griglia { display: grid; grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr)); gap: 0.75rem 1rem; align-items: start; }
    .griglia label { display: grid; gap: 0.25rem; font-size: 0.85rem; color: #5a6478; }
    .griglia label > input, .griglia label > select, .griglia label > textarea { color: #212529; }
    .largo { grid-column: 1 / -1; }
    small { color: #8a93a6; font-size: 0.75rem; }
    .stimatori { display: grid; gap: 0.25rem; }
    .titolo-campo { font-size: 0.85rem; color: #5a6478; }
    .chip { display: flex; flex-wrap: wrap; gap: 0.4rem; align-items: center; }
    .togli { border: none; background: none; padding: 0 0 0 0.25rem; font-size: 0.9rem; line-height: 1; color: inherit; }
    .azioni { display: flex; gap: 0.5rem; }
    textarea { font: inherit; font-size: 0.9rem; padding: 6px 10px; border: 1px solid #ced4da; border-radius: 6px; }
  `,
})
export class TestataOfferta {
  /** Offerta esistente; null per una nuova. */
  readonly offerta = input<Offerta | null>(null);
  readonly clienti = input.required<VoceAnagrafica[]>();
  readonly centri = input.required<VoceAnagrafica[]>();
  readonly persone = input.required<Persona[]>();
  readonly modificabile = input(true);
  readonly cambiaResponsabile = input(false);
  /** Utente che crea l'offerta: responsabile proposto per una nuova. */
  readonly io = input<string>('');
  readonly etichetta = input('Salva');
  readonly inCorso = input(false);

  readonly salva = output<DatiTestata>();

  protected readonly tipi = TIPI_OFFERTA;
  protected readonly nomePersona = nomePersona;
  protected b: Bozza = this.vuota();
  /** Cresce a ogni modifica, per ricalcolare i computed che leggono la bozza. */
  private readonly giro = signal(0);

  protected readonly inBozza = computed(() => !this.offerta() || this.offerta()!.stato === 'bozza');
  protected readonly responsabiliPossibili = computed(() => this.persone().filter((p) => p.puoEssereResponsabile));
  protected readonly stimatoriPossibili = computed(() => {
    this.giro();
    return this.persone().filter((p) => p.id !== this.b.responsabileId && !this.b.stimatori.includes(p.id));
  });
  protected readonly spiegazioneTipo = computed(() => {
    this.giro();
    return TIPI_OFFERTA.find((t) => t.valore === this.b.tipo)?.spiegazione ?? '';
  });

  constructor() {
    effect(() => {
      this.offerta();
      this.io();
      this.ripristina();
    });
  }

  protected persona(id: string) {
    return this.persone().find((p) => p.id === id);
  }

  protected aggiungiStimatore(id: string) {
    if (id && !this.b.stimatori.includes(id)) this.b.stimatori = [...this.b.stimatori, id];
    this.giro.update((n) => n + 1);
  }

  protected togliStimatore(id: string) {
    this.b.stimatori = this.b.stimatori.filter((x) => x !== id);
    this.giro.update((n) => n + 1);
  }

  protected modificata() {
    const o = this.offerta();
    return !!o && JSON.stringify(this.dati()) !== JSON.stringify(this.dati(this.daOfferta(o)));
  }

  protected ripristina() {
    const o = this.offerta();
    this.b = o ? this.daOfferta(o) : this.vuota();
    this.giro.update((n) => n + 1);
  }

  protected invia() {
    this.salva.emit(this.dati());
  }

  private dati(b: Bozza = this.b): DatiTestata {
    return {
      clienteId: b.clienteId,
      titolo: b.titolo.trim(),
      descrizione: b.descrizione.trim() || null,
      tipo: b.tipo,
      centroCostoId: b.centroCostoId || null,
      dataRichiesta: b.dataRichiesta || null,
      scadenzaRisposta: b.scadenzaRisposta || null,
      validitaGiorni: b.validitaGiorni || null,
      responsabileId: b.responsabileId,
      stimatori: b.stimatori,
    };
  }

  private daOfferta(o: Offerta): Bozza {
    return {
      clienteId: o.clienteId,
      titolo: o.titolo,
      descrizione: o.descrizione ?? '',
      tipo: o.tipo,
      centroCostoId: o.centroCostoId ?? '',
      dataRichiesta: o.dataRichiesta?.slice(0, 10) ?? '',
      scadenzaRisposta: o.scadenzaRisposta?.slice(0, 10) ?? '',
      validitaGiorni: o.validitaGiorni,
      responsabileId: o.responsabile.utenteId,
      stimatori: [...o.stimatori],
    };
  }

  private vuota(): Bozza {
    return {
      clienteId: '',
      titolo: '',
      descrizione: '',
      tipo: 'corpo',
      centroCostoId: '',
      dataRichiesta: new Date().toISOString().slice(0, 10),
      scadenzaRisposta: '',
      validitaGiorni: null,
      responsabileId: this.io(),
      stimatori: [],
    };
  }
}
