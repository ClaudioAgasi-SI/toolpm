import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ComuniApiService } from '../comuni/comuni-api.service';
import type { VoceAnagrafica } from '../comuni/modelli';
import { messaggioErrore } from '../core/errori';
import { type DatiTestata, type DettaglioOfferta, giorniTesto, nomePersona, nomeTipo, type Persona, type Revisione } from './modelli';
import { OfferteApiService } from './offerte-api.service';
import { PulsanteScarica, type VoceScarica } from '../consuntivazione/pulsante-scarica';
import { BarraStato } from './barra-stato';
import { RevisioniOfferta } from './revisioni-offerta';
import { StimaOfferta } from './stima-offerta';
import { TestataOfferta } from './testata-offerta';

/**
 * Pagina di un'offerta (fase 5, blocco F2), sotto /offerte/:id: intestazione con numero, stato e revisione;
 * barra di stato con le sole azioni possibili del ciclo di vita (F3); linguette Stima (revisione corrente),
 * Revisioni (storico e confronto, F3) e Dati dell'offerta (testata).
 */
@Component({
  selector: 'app-offerta',
  imports: [RouterLink, BarraStato, PulsanteScarica, RevisioniOfferta, StimaOfferta, TestataOfferta],
  template: `
    <p class="briciole"><a routerLink="/offerte">Offerte e preventivi</a> › <a routerLink="/offerte/elenco">Offerte</a> ›</p>
    @if (errore()) {
      <p class="errore">{{ errore() }}</p>
    }
    @if (dettaglio(); as d) {
      <header class="intestazione">
        <div>
          <h1>{{ d.offerta.numero }} · {{ d.offerta.titolo }}</h1>
          <p class="sottotitolo">
            {{ nomeCliente(d.offerta.clienteId) }} · {{ nomeTipo(d.offerta.tipo) }} · responsabile {{ nomePersona(persona(d.offerta.responsabile.utenteId)) }}
            @if (d.revisione) {
              · revisione {{ d.revisione.numero }} · {{ giorniTesto(giorni()) }} gg
            }
          </p>
        </div>
      </header>
      <app-barra-stato
        [dettaglio]="d"
        [persone]="persone()"
        [versioneStima]="versioneStima()"
        [stimaSalvata]="stimaPulita()"
        (aggiornato)="aggiornato($event)"
      />
      @if (d.permessi.pmProgetto) {
        <p class="nota">Sei PM del progetto nato da questa offerta: la consulti in sola lettura per conoscerne il perimetro.</p>
      }
      @if (!d.permessi.vedeEuro) {
        <p class="nota">Sei tra gli stimatori: stimi i giorni di gruppi e voci; costi, prezzi e margini non sono visibili.</p>
      }

      <nav class="linguette">
        <button type="button" [class.attiva]="linguetta() === 'stima'" (click)="linguetta.set('stima')">Stima</button>
        <button type="button" [class.attiva]="linguetta() === 'revisioni'" (click)="apriRevisioni()">Revisioni ({{ d.revisioni.length }})</button>
        <button type="button" [class.attiva]="linguetta() === 'dati'" (click)="linguetta.set('dati')">Dati dell'offerta</button>
        @if (d.revisione) {
          <span class="scarica-rev">
            <app-pulsante-scarica
              base="/api/offerte"
              [percorso]="d.offerta._id + '/revisioni/' + d.revisione.numero + '/esporta'"
              [voci]="vociScarica()"
              etichetta="Scarica"
            />
          </span>
        }
      </nav>

      @if (linguetta() === 'stima') {
        @if (d.revisione) {
          <app-stima-offerta
            [offertaId]="d.offerta._id"
            [revisione]="d.revisione"
            [ruoli]="ruoli()"
            [permessi]="d.permessi"
            [tipo]="d.offerta.tipo"
            (salvata)="salvata($event)"
            (pulita)="stimaPulita.set($event)"
            (ricarica)="carica()"
          />
        }
      } @else if (linguetta() === 'revisioni') {
        <app-revisioni-offerta [dettaglio]="d" [ruoli]="ruoli()" />
      } @else {
        @if (messaggioTestata()) {
          <p class="nota">{{ messaggioTestata() }}</p>
        }
        <app-testata-offerta
          [offerta]="d.offerta"
          [clienti]="clienti()"
          [centri]="centri()"
          [persone]="persone()"
          [modificabile]="d.permessi.modifica"
          [cambiaResponsabile]="d.permessi.cambiaResponsabile"
          [inCorso]="inCorso()"
          (salva)="salvaTestata($event)"
        />
      }
    } @else if (!errore()) {
      <p class="tenue">Caricamento…</p>
    }
  `,
  styles: `
    .briciole { margin: 0; font-size: 0.85rem; }
    .intestazione { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; }
    .intestazione h1 { margin: 0.4rem 0 0.2rem; }
    .sottotitolo { margin: 0; color: #5a6478; }
    .linguette { display: flex; gap: 0.25rem; border-bottom: 1px solid #d5dbe7; margin: 1rem 0; }
    .linguette button { border: none; border-bottom: 2px solid transparent; border-radius: 0; background: none; padding: 0.5rem 0.9rem; }
    .scarica-rev { margin-left: auto; align-self: center; }
    .linguette button.attiva { border-bottom-color: var(--accento); color: var(--accento); font-weight: 600; }
  `,
})
export class OffertaPagina {
  private readonly api = inject(OfferteApiService);
  private readonly comuni = inject(ComuniApiService);
  private readonly route = inject(ActivatedRoute);

  protected readonly nomeTipo = nomeTipo;
  protected readonly nomePersona = nomePersona;
  protected readonly giorniTesto = giorniTesto;

  protected readonly dettaglio = signal<DettaglioOfferta | null>(null);
  protected readonly ultimaSalvata = signal<Revisione | null>(null);
  protected readonly clienti = signal<VoceAnagrafica[]>([]);
  protected readonly centri = signal<VoceAnagrafica[]>([]);
  protected readonly ruoli = signal<VoceAnagrafica[]>([]);
  protected readonly persone = signal<Persona[]>([]);
  protected readonly linguetta = signal<'stima' | 'revisioni' | 'dati'>('stima');
  protected readonly stimaPulita = signal(true);
  protected readonly errore = signal('');
  protected readonly messaggioTestata = signal('');
  protected readonly inCorso = signal(false);

  /**
   * Scarica della revisione corrente (F5): Excel della stima a chi vede l'offerta (importi solo a chi li vede);
   * documento d'offerta in Word a chi vede gli euro, da una revisione approvata, inviata o superata.
   */
  protected readonly vociScarica = computed<VoceScarica[]>(() => {
    const d = this.dettaglio();
    const voci: VoceScarica[] = [{ formato: 'xlsx', etichetta: d?.permessi.vedeEuro ? 'Stima in Excel (.xlsx)' : 'Stima in Excel, solo giorni (.xlsx)' }];
    if (d?.permessi.vedeEuro && d.revisione && ['approvata', 'inviata', 'superata'].includes(d.revisione.stato)) {
      voci.push({ formato: 'docx', etichetta: "Documento d'offerta (.docx)" });
    }
    return voci;
  });
  protected readonly versioneStima = computed(() => this.ultimaSalvata()?.versione ?? this.dettaglio()?.revisione?.versione ?? 0);
  protected readonly giorni = computed(() => (this.ultimaSalvata() ?? this.dettaglio()?.revisione)?.totali.giorniConContingenza ?? 0);

  private readonly id = this.route.snapshot.paramMap.get('id')!;

  constructor() {
    const errore = (e: unknown) => this.errore.set(messaggioErrore(e));
    this.comuni.voci('clienti').subscribe({ next: (v) => this.clienti.set(v), error: errore });
    this.comuni.voci('centri-costo').subscribe({ next: (v) => this.centri.set(v), error: errore });
    this.comuni.voci('ruoli', true).subscribe({ next: (v) => this.ruoli.set(v), error: errore });
    this.api.persone().subscribe({ next: (v) => this.persone.set(v), error: errore });
    this.carica();
  }

  protected carica() {
    this.api.offerta(this.id).subscribe({
      next: (d) => {
        this.ultimaSalvata.set(null);
        this.dettaglio.set(d);
      },
      error: (e) => this.errore.set(messaggioErrore(e)),
    });
  }

  protected nomeCliente(id: string) {
    return this.clienti().find((c) => c._id === id)?.ragioneSociale ?? '';
  }

  protected persona(id: string) {
    return this.persone().find((p) => p.id === id);
  }

  protected salvata(r: Revisione) {
    this.ultimaSalvata.set(r);
  }

  /** Le revisioni si rileggono all'apertura: i numeri della corrente cambiano a ogni salvataggio della stima. */
  protected apriRevisioni() {
    this.linguetta.set('revisioni');
    this.carica();
  }

  /** Dopo un'azione del ciclo di vita: il backend risponde con il dettaglio aggiornato. */
  protected aggiornato(d: DettaglioOfferta) {
    this.ultimaSalvata.set(null);
    this.stimaPulita.set(true);
    this.dettaglio.set(d);
  }

  protected salvaTestata(dati: DatiTestata) {
    const d = this.dettaglio();
    if (!d) return;
    this.errore.set('');
    this.messaggioTestata.set('');
    this.inCorso.set(true);
    this.api.modificaOfferta(d.offerta._id, { ...dati, versione: d.offerta.versione }).subscribe({
      next: () => {
        this.inCorso.set(false);
        this.messaggioTestata.set('Dati dell\'offerta salvati.');
        // Ricarica tutto: cambiare cliente, tipo o responsabile cambia tariffe e permessi.
        this.carica();
      },
      error: (e) => {
        this.inCorso.set(false);
        this.errore.set(messaggioErrore(e));
      },
    });
  }
}
