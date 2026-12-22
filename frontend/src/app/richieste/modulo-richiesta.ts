import { Component, input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NOMI_ORIGINE, NOMI_PRIORITA, ORIGINI_MANUALI, type Origine, PRIORITA, type Priorita } from './modelli';

/** Campi del modulo di una richiesta, come li scrive la persona. */
export interface CampiRichiesta {
  titolo: string;
  descrizione: string;
  priorita: Priorita;
  origine: Origine;
  richiedenteNome: string;
  richiedenteContatto: string;
  ricevutaIl: string;
  desiderataIl: string;
  link: { url: string; descrizione: string }[];
}

export const campiVuoti = (oggi: string): CampiRichiesta => ({
  titolo: '',
  descrizione: '',
  priorita: 'media',
  origine: 'mail',
  richiedenteNome: '',
  richiedenteContatto: '',
  ricevutaIl: oggi,
  desiderataIl: '',
  link: [],
});

/**
 * Campi di una richiesta (fase 7, H1), usati per registrarla e per modificarla. Lavora direttamente sull'oggetto
 * `campi` ricevuto: chi lo usa legge i valori al salvataggio.
 */
@Component({
  selector: 'app-modulo-richiesta',
  imports: [FormsModule],
  template: `
    @let c = campi();
    <div class="griglia">
      <label class="largo">
        Titolo
        <input name="titolo" [(ngModel)]="c.titolo" maxlength="200" required placeholder="In poche parole, cosa chiede il cliente" />
      </label>
      <label class="largo">
        Descrizione
        <textarea name="descrizione" rows="5" [(ngModel)]="c.descrizione" maxlength="10000"></textarea>
      </label>
      <label>
        Priorità
        <select name="priorita" [(ngModel)]="c.priorita">
          @for (p of priorita; track p) {
            <option [value]="p">{{ nomiPriorita[p] }}</option>
          }
        </select>
      </label>
      <label>
        Arrivata per
        <select name="origine" [(ngModel)]="c.origine" [disabled]="c.origine === 'esterna'">
          @for (o of origini; track o) {
            <option [value]="o">{{ nomiOrigine[o] }}</option>
          }
          @if (c.origine === 'esterna') {
            <option value="esterna">{{ nomiOrigine.esterna }}</option>
          }
        </select>
      </label>
      <label>
        Richiedente
        <input name="richiedenteNome" [(ngModel)]="c.richiedenteNome" maxlength="120" placeholder="Nome e cognome" />
      </label>
      <label>
        Contatto
        <input name="richiedenteContatto" [(ngModel)]="c.richiedenteContatto" maxlength="200" placeholder="Mail o telefono" />
      </label>
      <label>
        Ricevuta il
        <input type="date" name="ricevutaIl" [(ngModel)]="c.ricevutaIl" required />
      </label>
      <label>
        Desiderata per il
        <input type="date" name="desiderataIl" [(ngModel)]="c.desiderataIl" />
      </label>
    </div>
    <fieldset class="link">
      <legend>Link (mail, documenti, cartelle condivise)</legend>
      @for (l of c.link; track $index) {
        <div class="riga-link">
          <input [attr.name]="'url' + $index" [(ngModel)]="l.url" placeholder="https://… oppure \\\\server\\cartella" />
          <input [attr.name]="'descr' + $index" [(ngModel)]="l.descrizione" placeholder="Descrizione" maxlength="200" />
          <button type="button" class="tenue" (click)="c.link.splice($index, 1)" title="Togli il link">✕</button>
        </div>
      }
      @if (c.link.length < 20) {
        <button type="button" (click)="c.link.push({ url: '', descrizione: '' })">Aggiungi un link</button>
      }
    </fieldset>
  `,
  styles: `
    .griglia { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 16px; max-width: 820px; }
    .largo { grid-column: 1 / -1; }
    label { display: grid; gap: 4px; font-size: 0.9rem; color: #5a6478; }
    input, select, textarea { font: inherit; color: #1a1f2b; }
    .link { max-width: 820px; margin-top: 12px; border: 1px solid #d5dbe7; border-radius: 8px; padding: 8px 12px 12px; }
    .link legend { font-size: 0.9rem; color: #5a6478; padding: 0 4px; }
    .riga-link { display: grid; grid-template-columns: 2fr 1fr auto; gap: 8px; margin-bottom: 8px; }
  `,
})
export class ModuloRichiesta {
  readonly campi = input.required<CampiRichiesta>();
  protected readonly priorita = PRIORITA;
  protected readonly nomiPriorita = NOMI_PRIORITA;
  protected readonly origini = ORIGINI_MANUALI;
  protected readonly nomiOrigine = NOMI_ORIGINE;
}
