import { Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ComuniApiService } from '../comuni/comuni-api.service';
import type { VoceAnagrafica } from '../comuni/modelli';
import { messaggioErrore } from '../core/errori';
import { SessioneService } from '../core/sessione.service';
import type { DatiTestata, Persona } from './modelli';
import { OfferteApiService } from './offerte-api.service';
import { TestataOfferta } from './testata-offerta';

/**
 * Nuova offerta (fase 5, blocco F2), sotto /offerte/nuova: testata; alla creazione il sistema assegna il
 * numero e apre la pagina dell'offerta con la revisione 1 in bozza, pronta per la stima.
 */
@Component({
  selector: 'app-nuova-offerta',
  imports: [RouterLink, TestataOfferta],
  template: `
    <p class="briciole"><a routerLink="/offerte">Offerte e preventivi</a> › <a routerLink="/offerte/elenco">Offerte</a> ›</p>
    <h1>Nuova offerta</h1>
    <p class="nota">Il numero (OFF-anno-progressivo) lo assegna il sistema alla creazione; poi si passa alla stima.</p>
    @if (errore()) {
      <p class="errore">{{ errore() }}</p>
    }
    <app-testata-offerta
      [clienti]="clienti()"
      [centri]="centri()"
      [persone]="persone()"
      [io]="io()"
      [cambiaResponsabile]="pmSenior()"
      [inCorso]="inCorso()"
      etichetta="Crea l'offerta"
      (salva)="crea($event)"
    />
  `,
  styles: `.briciole { margin: 0; font-size: 0.85rem; }`,
})
export class NuovaOfferta {
  private readonly api = inject(OfferteApiService);
  private readonly comuni = inject(ComuniApiService);
  private readonly sessione = inject(SessioneService);
  private readonly router = inject(Router);

  protected readonly io = computed(() => this.sessione.utente()?.id ?? '');
  protected readonly pmSenior = computed(() => this.sessione.utente()?.abilitazione === 'PMSenior');
  protected readonly clienti = signal<VoceAnagrafica[]>([]);
  protected readonly centri = signal<VoceAnagrafica[]>([]);
  protected readonly persone = signal<Persona[]>([]);
  protected readonly errore = signal('');
  protected readonly inCorso = signal(false);

  constructor() {
    const errore = (e: unknown) => this.errore.set(messaggioErrore(e));
    this.comuni.voci('clienti', true).subscribe({ next: (v) => this.clienti.set(v), error: errore });
    this.comuni.voci('centri-costo', true).subscribe({ next: (v) => this.centri.set(v), error: errore });
    this.api.persone().subscribe({ next: (v) => this.persone.set(v), error: errore });
  }

  protected crea(dati: DatiTestata) {
    this.errore.set('');
    this.inCorso.set(true);
    this.api.creaOfferta(dati).subscribe({
      next: (o) => this.router.navigate(['/offerte', o._id]),
      error: (e) => {
        this.inCorso.set(false);
        this.errore.set(messaggioErrore(e));
      },
    });
  }
}
