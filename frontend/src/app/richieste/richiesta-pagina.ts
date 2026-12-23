import { Component, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { VoceAnagrafica } from '../comuni/modelli';
import { PulsanteScarica } from '../consuntivazione/pulsante-scarica';
import type { DatiRevisione, PermessiOfferta, Revisione } from '../offerte/modelli';
import { StimaOfferta } from '../offerte/stima-offerta';
import { RouterLink } from '@angular/router';
import { descriviModifica, NOMI_OPERAZIONE, quando } from '../consuntivazione/storico-testi';
import { messaggioErrore } from '../core/errori';
import {
  type Azione,
  AZIONI,
  dataBreve,
  dataCampo,
  datiDaModulo,
  euro,
  giornate,
  NOMI_ORIGINE,
  NOMI_PRIORITA,
  NOMI_STATO,
  type Richiesta,
  type RisorsaDaAssegnare,
  type VoceStoricoRichiesta,
} from './modelli';
import { type CampiRichiesta, ModuloRichiesta } from './modulo-richiesta';
import { RichiesteApiService } from './richieste-api.service';
import { STILE_ETICHETTE } from './stile';
import { TIPI } from './tipi';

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

/** Modulo aperto di un passaggio di stato. */
interface PassaggioAperto {
  azione: Azione;
  motivo: string;
  riferimento: string;
  assegnati: Set<string>;
  stimaGiorni: number | null;
  previstaIl: string;
}

/** Modulo di risorse, stima e data prevista della lavorazione. */
interface LavorazioneAperta {
  assegnati: Set<string>;
  stimaGiorni: number | null;
  previstaIl: string;
}

/**
 * Pagina di una richiesta (fase 7): intestazione con numero, stato e priorità e i passaggi di stato possibili (H2);
 * linguette Dettaglio (lettura o modifica per chi può), Lavorazione (attività del progetto, risorse, stima, giornate
 * consuntivate; H2) e Storico. Stima, fatturazione e SLA si aggiungono con i blocchi H3–H5.
 */
@Component({
  selector: 'app-richiesta-pagina',
  imports: [FormsModule, RouterLink, ModuloRichiesta, StimaOfferta, PulsanteScarica],
  template: `
    <p class="naviga"><a routerLink="/richieste">← Richieste</a></p>
    @if (errore() && !r()) {
      <p class="errore">{{ errore() }}</p>
    }
    @if (r(); as r) {
      <p class="tipo-riga"><span class="tipo-ric" [attr.data-tipo]="r.tipo">{{ r.numero.slice(0, 2) }}</span> {{ nomeDelTipo(r.tipo) }}</p>
      <h1>{{ r.numero }} · {{ r.titolo }}</h1>
      <p class="intestazione">
        <span class="stato-ric" [attr.data-stato]="r.stato">{{ nomiStato[r.stato] }}</span>
        <span class="priorita" [attr.data-priorita]="r.priorita">Priorità {{ nomiPriorita[r.priorita].toLowerCase() }}</span>
        <span>Progetto <strong>{{ r.progetto.codice }}</strong> {{ r.progetto.titolo }}</span>
        @if (r.cliente?.nome) {
          <span class="tenue">{{ r.cliente!.nome }}</span>
        }
        @if (r.daChiudere) {
          <span class="da-chiudere">Risolta da più di 30 giorni: da chiudere</span>
        }
      </p>

      @if (r.azioni.length) {
        <div class="azioni-stato">
          @for (a of r.azioni; track a) {
            <button type="button" [attr.data-azione]="a" [class.primario]="!secondarie.includes(a)" [disabled]="inCorso() || !stimaPulita()" (click)="apriPassaggio(a, r)">
              {{ azioni[a].nome }}
            </button>
          }
        </div>
      }
      @if (passaggio(); as pa) {
        <form class="pannello" (submit)="$event.preventDefault(); conferma(r)">
          <strong>{{ azioni[pa.azione].nome }}</strong>
          <p class="tenue">{{ azioni[pa.azione].spiegazione }}</p>
          @if (pa.azione === 'prendiInCarico') {
            <div class="campi">
              <div>
                <span class="etichetta-campo">Risorse assegnate</span>
                <div class="scelta-risorse">
                  @for (ris of risorse(); track ris._id) {
                    <label><input type="checkbox" [checked]="pa.assegnati.has(ris._id)" (change)="alterna(pa.assegnati, ris._id)" /> {{ ris.nome }}</label>
                  }
                </div>
              </div>
              <label>Stima (giornate) <input type="number" name="stimaGiorni" min="0.5" step="0.5" [(ngModel)]="pa.stimaGiorni" /></label>
              <label>Prevista per il <input type="date" name="previstaIl" [(ngModel)]="pa.previstaIl" /></label>
            </div>
          }
          @if (pa.azione === 'accettata') {
            <label class="motivo">Riferimento dell'approvazione <input name="riferimento" maxlength="500" placeholder="es. mail del cliente del 10/01" [(ngModel)]="pa.riferimento" /></label>
          }
          @if (azioni[pa.azione].motivo !== 'no') {
            <label class="motivo">
              {{ azioni[pa.azione].etichettaMotivo ?? 'Motivo' }}{{ azioni[pa.azione].motivo === 'facoltativo' && !azioni[pa.azione].etichettaMotivo ? ' (facoltativo)' : '' }}
              <textarea name="motivo" rows="2" maxlength="1000" [(ngModel)]="pa.motivo"></textarea>
            </label>
          }
          @if (errore()) {
            <p class="errore">{{ errore() }}</p>
          }
          <div class="azioni">
            <button
              type="submit"
              class="primario"
              [disabled]="inCorso() || (azioni[pa.azione].motivo === 'obbligatorio' && !pa.motivo.trim()) || (pa.azione === 'prendiInCarico' && !pa.assegnati.size)"
            >
              Conferma
            </button>
            <button type="button" (click)="passaggio.set(null)">Annulla</button>
          </div>
        </form>
      }

      <nav class="linguette">
        <button type="button" [class.attiva]="linguetta() === 'dettaglio'" (click)="linguetta.set('dettaglio')">Dettaglio</button>
        @if (r.stima) {
          <button type="button" [class.attiva]="linguetta() === 'stima'" (click)="apriStima()">Stima e preventivo</button>
        }
        <button type="button" [class.attiva]="linguetta() === 'lavorazione'" (click)="linguetta.set('lavorazione')">Lavorazione</button>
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
      } @else if (linguetta() === 'stima' && r.stima) {
        @if (r.preventivo; as pv) {
          <div class="preventivo">
            <span>Preventivo <strong>versione {{ pv.numero }}</strong></span>
            @if (pv.inviatoIl) {
              <span>pronto il {{ quando(pv.inviatoIl) }}</span>
            } @else if (r.stato === 'inApprovazione') {
              <span class="da-chiudere">in attesa dell'approvazione di un PMSenior</span>
            } @else {
              <span class="tenue">in preparazione</span>
            }
            @if (pv.approvazioneInterna?.nota) {
              <span class="tenue">Nota di approvazione: {{ pv.approvazioneInterna!.nota }}</span>
            }
            @if (pv.approvazioneInterna?.motivo) {
              <span class="tenue">Respinto: {{ pv.approvazioneInterna!.motivo }}</span>
            }
            @if (pv.esitoCliente; as e) {
              <span>
                {{ e.esito === 'approvata' ? 'Approvato' : 'Rifiutato' }} dal cliente il {{ quando(e.il) }}{{ e.riferimento ? ' · ' + e.riferimento : '' }}{{ e.motivo ? ' · ' + e.motivo : '' }}
              </span>
            }
            @if (r.permessi.word) {
              <app-pulsante-scarica base="/api/richieste" [percorso]="r._id + '/preventivo.docx'" [voci]="vociWord" etichetta="Scarica" />
            }
          </div>
          @if (pv.precedenti.length) {
            <p class="tenue precedenti">
              Versioni precedenti:
              @for (x of pv.precedenti; track x.numero) {
                <span>
                  v{{ x.numero }}: {{ giornate(x.giorni) }} gg{{ x.prezzoCentesimi != null ? ', ' + euro(x.prezzoCentesimi) : '' }}{{ x.esito ? ', ' + (x.esito === 'approvata' ? 'approvata' : 'rifiutata') : '' }}{{ x.motivo ? ' — ' + x.motivo : '' }}
                </span>
              }
            </p>
          }
        }
        <app-stima-offerta
          [offertaId]="r._id"
          [revisione]="r.stima"
          [ruoli]="ruoli()"
          [permessi]="permessiStima(r)"
          tipo="corpo"
          testoBloccato="Preventivo fissato: la stima non si modifica"
          [salvataggio]="salvaStima"
          etichettaCondizioni="Condizioni del preventivo (tempi di consegna, esclusioni…)"
          testoTariffeFisse="fotografate all'invio del preventivo"
          testoTariffeOggi="dall'invio del preventivo resteranno quelle di quel giorno"
          (salvata)="stimaSalvata($event)"
          (pulita)="stimaPulita.set($event)"
          (ricarica)="carica(r._id)"
        />
      } @else if (linguetta() === 'lavorazione') {
        <dl class="dati">
          <dt>Attività del progetto</dt>
          <dd>
            @if (r.lavorazione; as l) {
              <strong>{{ l.attivita.codice }}</strong> · {{ l.attivita.stato === 'attiva' ? 'aperta alle ore' : 'chiusa' }}
            } @else {
              Nasce con la presa in carico
            }
          </dd>
          <dt>Assegnata a</dt>
          <dd>{{ r.assegnati.length ? nomi(r.assegnati) : '—' }}</dd>
          <dt>Stima</dt>
          <dd>{{ r.stimaGiorni === null ? '—' : giornate(r.stimaGiorni) + ' gg' }}</dd>
          <dt>Prevista per il</dt>
          <dd>{{ dataBreve(r.previstaIl) || '—' }}</dd>
          @if (r.lavorazione; as l) {
            <dt>Consuntivate</dt>
            <dd>
              {{ giornate(l.giornate) }} gg, di cui {{ giornate(l.giornateApprovate) }} approvate
              @if (l.costoCentesimi !== undefined) {
                · costo {{ euro(l.costoCentesimi) }}
              }
            </dd>
            <dt>Avanzamento</dt>
            <dd>{{ l.attivita.percentualeCompletamento }}% <span class="tenue">(si aggiorna come per le altre attività)</span></dd>
          }
          @if (r.risoltaIl) {
            <dt>Risolta il</dt>
            <dd>{{ quando(r.risoltaIl) }}</dd>
          }
          @if (r.chiusura) {
            <dt>Chiusa il</dt>
            <dd>{{ quando(r.chiusura.il) }}{{ r.chiusura.motivo ? ' · ' + r.chiusura.motivo : '' }}</dd>
          }
          @if (r.annullamento) {
            <dt>Annullata il</dt>
            <dd>{{ quando(r.annullamento.il) }}{{ r.annullamento.motivo ? ' · ' + r.annullamento.motivo : '' }}</dd>
          }
        </dl>
        @if (lavorazione(); as lv) {
          <form class="pannello" (submit)="$event.preventDefault(); salvaLavorazione(r)">
            <div class="campi">
              @if (r.attivitaId) {
                <div>
                  <span class="etichetta-campo">Risorse assegnate</span>
                  <div class="scelta-risorse">
                    @for (ris of risorse(); track ris._id) {
                      <label><input type="checkbox" [checked]="lv.assegnati.has(ris._id)" (change)="alterna(lv.assegnati, ris._id)" /> {{ ris.nome }}</label>
                    }
                  </div>
                </div>
              }
              <label>Stima (giornate) <input type="number" name="lavStima" min="0.5" step="0.5" [(ngModel)]="lv.stimaGiorni" /></label>
              <label>Prevista per il <input type="date" name="lavPrevista" [(ngModel)]="lv.previstaIl" /></label>
            </div>
            @if (errore()) {
              <p class="errore">{{ errore() }}</p>
            }
            <div class="azioni">
              <button type="submit" class="primario" [disabled]="inCorso() || (!!r.attivitaId && !lv.assegnati.size)">Salva</button>
              <button type="button" (click)="lavorazione.set(null)">Annulla</button>
            </div>
          </form>
        } @else if (r.permessi.lavorazione) {
          <button type="button" (click)="apriLavorazione(r)">{{ r.attivitaId ? 'Cambia risorse e stima' : 'Cambia stima e data prevista' }}</button>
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
    .tipo-riga { margin: 0.5rem 0 0; color: #5a6478; display: flex; gap: 8px; align-items: center; }
    .intestazione { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; }
    .linguette { display: flex; gap: 0.25rem; border-bottom: 1px solid #d5dbe7; margin: 1rem 0; }
    .linguette button { border: none; border-bottom: 2px solid transparent; border-radius: 0; background: none; padding: 0.5rem 0.9rem; }
    .linguette button.attiva { border-bottom-color: var(--accento); color: var(--accento); font-weight: 600; }
    .dati { display: grid; grid-template-columns: 11rem 1fr; gap: 8px 16px; max-width: 820px; }
    .dati dt { color: #5a6478; }
    .dati dd { margin: 0; }
    .testo-lungo { white-space: pre-wrap; }
    .azioni { display: flex; gap: 12px; margin-top: 16px; }
    .azioni-stato { display: flex; gap: 8px; flex-wrap: wrap; margin: 0.5rem 0; }
    .pannello { border: 1px solid #d5dbe7; border-radius: 8px; padding: 12px 16px; margin: 0.75rem 0; max-width: 820px; background: #fff; }
    .pannello p { margin: 0.25rem 0 0.5rem; }
    .campi { display: flex; gap: 16px; flex-wrap: wrap; align-items: flex-start; }
    .campi label, .motivo { display: grid; gap: 4px; font-size: 0.9rem; color: #5a6478; }
    .motivo { margin-top: 8px; }
    .etichetta-campo { font-size: 0.9rem; color: #5a6478; }
    .scelta-risorse { max-height: 12rem; min-width: 16rem; overflow-y: auto; border: 1px solid #d5dbe7; border-radius: 6px; padding: 0.3rem 0.5rem; margin-top: 4px; display: flex; flex-direction: column; }
    /* Casella e nome sulla stessa riga (le regole di .campi label valgono per i campi, non per le caselle). */
    .campi .scelta-risorse label { display: flex; flex-direction: row; align-items: center; gap: 8px; padding: 2px 0; font-size: 0.95rem; color: #1a1f2b; white-space: nowrap; cursor: pointer; }
    .scelta-risorse input[type='checkbox'] { width: auto; margin: 0; flex: none; }
    .preventivo { display: flex; flex-wrap: wrap; gap: 8px 16px; align-items: center; margin-bottom: 0.75rem; }
    .precedenti span { margin-left: 8px; }
    .da-chiudere { color: #8a6d00; background: #fff9db; border-radius: 10px; padding: 1px 8px; font-size: 0.8rem; }
    ${STILE_ETICHETTE}
  `,
})
export class RichiestaPagina {
  private readonly api = inject(RichiesteApiService);

  readonly id = input.required<string>();

  protected readonly r = signal<Richiesta | null>(null);
  protected readonly linguetta = signal<'dettaglio' | 'stima' | 'lavorazione' | 'storico'>('dettaglio');
  protected readonly ruoli = signal<VoceAnagrafica[]>([]);
  /** Falso mentre la stima ha modifiche non ancora salvate: i passaggi di stato aspettano. */
  protected readonly stimaPulita = signal(true);
  protected readonly secondarie: Azione[] = ['annulla', 'riapri', 'respingiStima', 'rifiutata', 'riapriStima'];
  protected readonly vociWord = [{ formato: 'docx', etichetta: 'Preventivo in Word (.docx)' }];
  protected readonly salvaStima = (dati: DatiRevisione) => this.api.salvaStima(this.id(), dati);
  protected readonly passaggio = signal<PassaggioAperto | null>(null);
  protected readonly lavorazione = signal<LavorazioneAperta | null>(null);
  protected readonly risorse = signal<RisorsaDaAssegnare[]>([]);
  protected readonly azioni = AZIONI;
  protected readonly giornate = giornate;
  protected readonly euro = euro;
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
  protected readonly nomeDelTipo = (t: string) => TIPI.find((x) => x.tipo === t)?.nome ?? t;

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => this.carica(id));
    });
  }

  protected carica(id: string) {
    this.errore.set('');
    this.campi.set(null);
    this.passaggio.set(null);
    this.lavorazione.set(null);
    this.linguetta.set('dettaglio');
    this.api.richiesta(id).subscribe({ next: (r) => this.r.set(r), error: (e) => this.errore.set(messaggioErrore(e)) });
  }

  private caricaRisorse() {
    if (!this.risorse().length) this.api.risorse().subscribe({ next: (r) => this.risorse.set(r) });
  }

  protected alterna(insieme: Set<string>, id: string) {
    if (insieme.has(id)) insieme.delete(id);
    else insieme.add(id);
  }

  protected apriPassaggio(azione: Azione, r: Richiesta) {
    this.errore.set('');
    this.lavorazione.set(null);
    if (azione === 'prendiInCarico') this.caricaRisorse();
    this.passaggio.set({ azione, motivo: '', riferimento: '', assegnati: new Set(r.assegnati.map((a) => a._id)), stimaGiorni: r.stimaGiorni, previstaIl: dataCampo(r.previstaIl) });
  }

  protected conferma(r: Richiesta) {
    const pa = this.passaggio();
    if (!pa) return;
    const corpo: Record<string, unknown> = {};
    if (pa.motivo.trim()) corpo['motivo'] = pa.motivo.trim();
    if (pa.azione === 'accettata' && pa.riferimento.trim()) corpo['riferimento'] = pa.riferimento.trim();
    if (pa.azione === 'prendiInCarico') {
      corpo['assegnatariIds'] = [...pa.assegnati];
      corpo['stimaGiorni'] = pa.stimaGiorni || null;
      corpo['previstaIl'] = pa.previstaIl || null;
    }
    this.errore.set('');
    this.inCorso.set(true);
    this.api.azione(r._id, pa.azione, corpo).subscribe({
      next: (nuova) => {
        this.inCorso.set(false);
        this.r.set(nuova);
        this.passaggio.set(null);
        if (pa.azione === 'prendiInCarico') this.linguetta.set('lavorazione');
        if (pa.azione === 'avviaStima' || pa.azione === 'riapriStima') this.apriStima();
      },
      error: (e) => {
        this.inCorso.set(false);
        this.errore.set(messaggioErrore(e));
      },
    });
  }

  protected apriStima() {
    this.linguetta.set('stima');
    if (!this.ruoli().length) this.api.ruoli().subscribe({ next: (r) => this.ruoli.set(r) });
  }

  /** Permessi della griglia di stima (la stessa delle offerte): giornate a chi gestisce, il resto al PM. */
  protected permessiStima(r: Richiesta): PermessiOfferta {
    return { modifica: r.permessi.stimaCompleta, stima: r.permessi.stima, vedeEuro: r.permessi.vedeEuro, cambiaResponsabile: false, pmProgetto: false };
  }

  /**
   * Dopo un salvataggio della stima la richiesta ha una versione nuova. La stima resta lo stesso oggetto: la
   * griglia tiene i suoi dati (ricaricarla mentre si scrive farebbe perdere le battute successive).
   */
  protected stimaSalvata(st: Revisione) {
    const r = this.r();
    if (r) this.r.set({ ...r, versione: st.versione });
  }

  protected apriLavorazione(r: Richiesta) {
    this.errore.set('');
    this.caricaRisorse();
    this.lavorazione.set({ assegnati: new Set(r.assegnati.map((a) => a._id)), stimaGiorni: r.stimaGiorni, previstaIl: dataCampo(r.previstaIl) });
  }

  protected salvaLavorazione(r: Richiesta) {
    const lv = this.lavorazione();
    if (!lv) return;
    this.errore.set('');
    this.inCorso.set(true);
    const dati = {
      ...(r.attivitaId ? { assegnatariIds: [...lv.assegnati] } : {}),
      stimaGiorni: lv.stimaGiorni || null,
      previstaIl: lv.previstaIl || null,
    };
    this.api.lavorazione(r._id, dati).subscribe({
      next: (nuova) => {
        this.inCorso.set(false);
        this.r.set(nuova);
        this.lavorazione.set(null);
      },
      error: (e) => {
        this.inCorso.set(false);
        this.errore.set(messaggioErrore(e));
      },
    });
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
