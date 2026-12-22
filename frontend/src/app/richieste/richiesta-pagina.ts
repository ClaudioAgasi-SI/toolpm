import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { descriviModifica, NOMI_OPERAZIONE, quando } from '../consuntivazione/storico-testi';
import { messaggioErrore } from '../core/errori';
import { dataBreve, dataCampo, datiDaModulo, NOMI_ORIGINE, NOMI_PRIORITA, NOMI_STATO, type Richiesta, type VoceStoricoRichiesta } from './modelli';
import { type CampiRichiesta, ModuloRichiesta } from './modulo-richiesta';
import { RichiesteApiService } from './richieste-api.service';
import { STILE_ETICHETTE } from './stile';
import { infoDaPercorso, TIPI } from './tipi';

const campiDa = (r: Richiesta): CampiRichiesta => ({
  titolo: r.titolo,
  descrizione: r.descrizione ?? '',
  priorita: r.priorita,
  origine: r.origine,
  richiedenteNome: r.richiedente?.nome ?? '',
  richiedenteContatto: r.richiedente?.contatto ?? '',
  ricevutaIl: dataCampo(r.ricevutaIl),
  desiderataIl: dataCampo(r.desiderataIl),
  link: r.link.map((l) => ({ url: l.url, descrizione: l.descrizione ?? '' })),
});

/**
 * Pagina di una richiesta (fase 7, H1): intestazione con numero, stato e priorità; linguette Dettaglio (lettura o
 * modifica per chi può) e Storico. Stima, lavorazione, fatturazione e SLA si aggiungono con i blocchi H2–H5.
 */
@Component({
  selector: 'app-richiesta-pagina',
  imports: [RouterLink, ModuloRichiesta],
  template: `
    <p class="naviga"><a [routerLink]="['/richieste', info().percorso]">← {{ info().nome }}</a></p>
    @if (errore() && !r()) {
      <p class="errore">{{ errore() }}</p>
    }
    @if (r(); as r) {
      @if (r.tipo !== info().tipo) {
        <p class="nota">Questa richiesta è della sezione <a [routerLink]="['/richieste', percorsoDelTipo(r.tipo), r._id]">{{ nomeDelTipo(r.tipo) }}</a>.</p>
      }
      <h1>{{ r.numero }} · {{ r.titolo }}</h1>
      <p class="intestazione">
        <span class="stato-ric" [attr.data-stato]="r.stato">{{ nomiStato[r.stato] }}</span>
        <span class="priorita" [attr.data-priorita]="r.priorita">Priorità {{ nomiPriorita[r.priorita].toLowerCase() }}</span>
        <span>Progetto <strong>{{ r.progetto.codice }}</strong> {{ r.progetto.titolo }}</span>
        @if (r.cliente?.nome) {
          <span class="tenue">{{ r.cliente!.nome }}</span>
        }
      </p>

      <nav class="linguette">
        <button type="button" [class.attiva]="linguetta() === 'dettaglio'" (click)="linguetta.set('dettaglio')">Dettaglio</button>
        <button type="button" [class.attiva]="linguetta() === 'storico'" (click)="apriStorico()">Storico</button>
      </nav>

      @if (linguetta() === 'dettaglio') {
        @if (campi(); as c) {
          <form (submit)="$event.preventDefault(); salva()">
            <app-modulo-richiesta [campi]="c" />
            @if (errore()) {
              <p class="errore">{{ errore() }}</p>
            }
            <div class="azioni">
              <button type="submit" class="primario" [disabled]="inCorso() || !c.titolo.trim()">Salva</button>
              <button type="button" (click)="campi.set(null)">Annulla</button>
            </div>
          </form>
        } @else {
          <dl class="dati">
            <dt>Descrizione</dt>
            <dd class="testo-lungo">{{ r.descrizione || '—' }}</dd>
            <dt>Richiedente</dt>
            <dd>{{ testoRichiedente(r) }}</dd>
            <dt>Arrivata per</dt>
            <dd>
              {{ nomiOrigine[r.origine] }}
              @if (r.riferimentoEsterno) {
                · {{ r.sistemaEsterno }} {{ r.riferimentoEsterno }}
              }
            </dd>
            <dt>Ricevuta il</dt>
            <dd>{{ dataBreve(r.ricevutaIl) }}</dd>
            <dt>Desiderata per il</dt>
            <dd>{{ dataBreve(r.desiderataIl) || '—' }}</dd>
            <dt>Assegnata a</dt>
            <dd>{{ r.assegnati.length ? nomi(r.assegnati) : 'Nessuno: si assegna alla presa in carico' }}</dd>
            <dt>Link</dt>
            <dd>
              @for (l of r.link; track $index) {
                <div><a [href]="l.url" target="_blank" rel="noopener">{{ l.descrizione || l.url }}</a></div>
              } @empty {
                —
              }
            </dd>
            <dt>Registrata</dt>
            <dd>{{ r.creatoIl ? quando(r.creatoIl) : '' }}{{ r.autore ? ' da ' + r.autore : '' }}</dd>
          </dl>
          @if (r.permessi.modifica) {
            <button type="button" (click)="campi.set(campiDa(r))">Modifica i dati</button>
          }
        }
      } @else {
        <table class="elenco">
          <thead>
            <tr>
              <th style="width: 10rem">Quando</th>
              <th style="width: 12rem">Chi</th>
              <th style="width: 12rem">Cosa</th>
              <th>Dettaglio</th>
            </tr>
          </thead>
          <tbody>
            @for (v of storico(); track $index) {
              <tr>
                <td>{{ quando(v.il) }}</td>
                <td>{{ v.nomeUtente }}</td>
                <td>{{ nomiOperazione[v.operazione] ?? v.operazione }}</td>
                <td class="tenue">{{ descriviModifica(v.prima, v.dopo) }}{{ v.motivazione ? ' — ' + v.motivazione : '' }}</td>
              </tr>
            } @empty {
              <tr><td colspan="4" class="tenue">Caricamento…</td></tr>
            }
          </tbody>
        </table>
      }
    }
  `,
  styles: `
    .naviga { margin: 0 0 0.25rem; }
    .intestazione { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; }
    .linguette { display: flex; gap: 0.25rem; border-bottom: 1px solid #d5dbe7; margin: 1rem 0; }
    .linguette button { border: none; border-bottom: 2px solid transparent; border-radius: 0; background: none; padding: 0.5rem 0.9rem; }
    .linguette button.attiva { border-bottom-color: var(--accento); color: var(--accento); font-weight: 600; }
    .dati { display: grid; grid-template-columns: 11rem 1fr; gap: 8px 16px; max-width: 820px; }
    .dati dt { color: #5a6478; }
    .dati dd { margin: 0; }
    .testo-lungo { white-space: pre-wrap; }
    .azioni { display: flex; gap: 12px; margin-top: 16px; }
    ${STILE_ETICHETTE}
  `,
})
export class RichiestaPagina {
  private readonly api = inject(RichiesteApiService);

  readonly percorso = input<string>();
  readonly id = input.required<string>();

  protected readonly info = computed(() => infoDaPercorso(this.percorso()));
  protected readonly r = signal<Richiesta | null>(null);
  protected readonly linguetta = signal<'dettaglio' | 'storico'>('dettaglio');
  protected readonly campi = signal<CampiRichiesta | null>(null);
  protected readonly storico = signal<VoceStoricoRichiesta[]>([]);
  protected readonly errore = signal('');
  protected readonly inCorso = signal(false);

  protected readonly nomiStato = NOMI_STATO;
  protected readonly nomiPriorita = NOMI_PRIORITA;
  protected readonly nomiOrigine = NOMI_ORIGINE;
  protected readonly nomiOperazione = NOMI_OPERAZIONE;
  protected readonly dataBreve = dataBreve;
  protected readonly quando = quando;
  protected readonly descriviModifica = descriviModifica;
  protected readonly campiDa = campiDa;
  protected readonly testoRichiedente = (r: Richiesta) => (r.richiedente ? [r.richiedente.nome, r.richiedente.contatto].filter(Boolean).join(' · ') : '') || '—';
  protected readonly nomi = (a: { nome: string }[]) => a.map((x) => x.nome).join(', ');
  protected readonly percorsoDelTipo = (t: string) => TIPI.find((x) => x.tipo === t)?.percorso ?? 'cr';
  protected readonly nomeDelTipo = (t: string) => TIPI.find((x) => x.tipo === t)?.nome ?? t;

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => this.carica(id));
    });
  }

  private carica(id: string) {
    this.errore.set('');
    this.campi.set(null);
    this.linguetta.set('dettaglio');
    this.api.richiesta(id).subscribe({ next: (r) => this.r.set(r), error: (e) => this.errore.set(messaggioErrore(e)) });
  }

  protected apriStorico() {
    this.linguetta.set('storico');
    this.storico.set([]);
    this.api.storico(this.id()).subscribe({ next: (s) => this.storico.set(s), error: (e) => this.errore.set(messaggioErrore(e)) });
  }

  protected salva() {
    const r = this.r();
    const c = this.campi();
    if (!r || !c) return;
    this.errore.set('');
    this.inCorso.set(true);
    const dati = datiDaModulo(c);
    // Origine "esterna" (integrazione futura) non si sceglie a mano: non la rimando.
    const { origine, ...resto } = dati;
    this.api.modifica(r._id, { ...resto, ...(origine === 'esterna' ? {} : { origine }), versione: r.versione }).subscribe({
      next: (nuova) => {
        this.inCorso.set(false);
        this.r.set(nuova);
        this.campi.set(null);
      },
      error: (e) => {
        this.inCorso.set(false);
        this.errore.set(messaggioErrore(e));
      },
    });
  }
}
