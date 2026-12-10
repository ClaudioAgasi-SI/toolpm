import { Component, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { messaggioErrore } from '../core/errori';
import { FatturazioneApiService } from './fatturazione-api.service';
import { dataBreve, dataCampo, type Milestone, NOMI_STATO_MILESTONE, oggiCampo, testoScostamento } from './modelli';

/** Attività del progetto da proporre nelle milestone. */
export interface AttivitaPerMilestone {
  _id: string;
  codice: string;
  descrizione: string;
}

interface Bozza {
  nome: string;
  descrizione: string;
  dataPrevista: string;
  attivita: Set<string>;
}

/** Riga dell'elenco con i suoi moduli aperti (modifica, raggiunta, annullamento). */
interface Riga {
  m: Milestone;
  aperto: 'modifica' | 'raggiunta' | 'annulla' | null;
  bozza: Bozza;
  dataEffettiva: string;
  motivo: string;
}

const bozzaVuota = (): Bozza => ({ nome: '', descrizione: '', dataPrevista: '', attivita: new Set() });
const bozzaDa = (m: Milestone): Bozza => ({ nome: m.nome, descrizione: m.descrizione ?? '', dataPrevista: dataCampo(m.dataPrevista), attivita: new Set(m.attivitaIds) });

/**
 * Milestone di progetto (fase 6, blocco G1; decisioni 13 e 15): sviluppi, rilasci e consegne del progetto, separati
 * dalle rate di fatturazione. Sezione della pagina del progetto: la vede chi vede la fatturazione del progetto
 * (altrimenti non compare); PM del progetto e PMSenior aggiungono, modificano e segnano le milestone.
 */
@Component({
  selector: 'app-milestone-progetto',
  imports: [FormsModule],
  template: `
    @if (visibile()) {
      <section class="blocco milestone">
        <h2>Milestone di progetto</h2>
        <p class="nota">
          Sviluppi, rilasci e consegne pianificati: finiscono nel SAL per il cliente. Sono separati dalle rate di fatturazione,
          che si legano a una milestone solo se lo si sceglie.
        </p>
        @if (errore()) {
          <p class="errore">{{ errore() }}</p>
        }
        <table class="elenco">
          <thead>
            <tr>
              <th style="width: 3rem">N.</th>
              <th>Milestone</th>
              <th style="width: 14rem">Attività</th>
              <th style="width: 8rem">Data prevista</th>
              <th style="width: 15rem">Stato</th>
              <th style="width: 14rem"></th>
            </tr>
          </thead>
          <tbody>
            @if (gestisce()) {
              <tr class="nuova">
                <td></td>
                <td>
                  <input name="nm-nome" placeholder="Nome (es. Collaudo)" [(ngModel)]="nuova.nome" />
                  <input name="nm-descr" placeholder="Descrizione (facoltativa)" [(ngModel)]="nuova.descrizione" />
                </td>
                <td>
                  <div class="scelta-attivita">
                    @for (a of attivita(); track a._id) {
                      <label><input type="checkbox" [checked]="nuova.attivita.has(a._id)" (change)="alterna(nuova, a._id)" /> {{ a.codice }}</label>
                    } @empty {
                      <span class="tenue">Nessuna attività</span>
                    }
                  </div>
                </td>
                <td><input name="nm-data" type="date" [(ngModel)]="nuova.dataPrevista" /></td>
                <td></td>
                <td>
                  <button type="button" class="primario" [disabled]="!nuova.nome.trim() || !nuova.dataPrevista || inCorso()" (click)="crea()">Aggiungi</button>
                </td>
              </tr>
            }
            @for (r of righe(); track r.m._id) {
              <tr [class.disattivo]="r.m.stato === 'annullata'" [attr.data-milestone]="r.m.numero">
                <td><strong>M{{ r.m.numero }}</strong></td>
                @if (r.aperto === 'modifica') {
                  <td>
                    <input [attr.name]="'n-' + r.m._id" [(ngModel)]="r.bozza.nome" />
                    <input [attr.name]="'d-' + r.m._id" placeholder="Descrizione" [(ngModel)]="r.bozza.descrizione" />
                  </td>
                  <td>
                    <div class="scelta-attivita">
                      @for (a of attivita(); track a._id) {
                        <label><input type="checkbox" [checked]="r.bozza.attivita.has(a._id)" (change)="alterna(r.bozza, a._id)" /> {{ a.codice }}</label>
                      }
                    </div>
                  </td>
                  <td><input type="date" [attr.name]="'p-' + r.m._id" [(ngModel)]="r.bozza.dataPrevista" /></td>
                } @else {
                  <td>
                    {{ r.m.nome }}
                    @if (r.m.descrizione) {
                      <div class="tenue">{{ r.m.descrizione }}</div>
                    }
                  </td>
                  <td>
                    @for (id of r.m.attivitaIds; track id) {
                      <span class="etichetta" [title]="descrizioneAttivita(id)">{{ codiceAttivita(id) }}</span>
                    }
                  </td>
                  <td>{{ dataBreve(r.m.dataPrevista) }}</td>
                }
                <td>
                  <span class="stato" [attr.data-stato]="r.m.inRitardo ? 'ritardo' : r.m.stato">{{ nomiStato[r.m.stato] }}</span>
                  @if (r.m.stato === 'raggiunta') {
                    <span class="tenue"> il {{ dataBreve(r.m.dataEffettiva) }}</span>
                  }
                  @if (scostamento(r.m); as t) {
                    <div class="scostamento" [class.ritardo]="r.m.inRitardo">{{ t }}</div>
                  }
                  @if (r.m.annullamento?.motivo) {
                    <div class="tenue">{{ r.m.annullamento?.motivo }}</div>
                  }
                </td>
                <td class="azioni">
                  @switch (r.aperto) {
                    @case ('modifica') {
                      <button type="button" class="primario" [disabled]="!r.bozza.nome.trim() || !r.bozza.dataPrevista || inCorso()" (click)="salva(r)">Salva</button>
                      <button type="button" (click)="chiudi(r)">Annulla</button>
                    }
                    @case ('raggiunta') {
                      <label class="campo">Raggiunta il <input type="date" [attr.name]="'e-' + r.m._id" [max]="oggi" [(ngModel)]="r.dataEffettiva" /></label>
                      <button type="button" class="primario" [disabled]="!r.dataEffettiva || inCorso()" (click)="raggiunta(r)">Conferma</button>
                      <button type="button" (click)="chiudi(r)">Annulla</button>
                    }
                    @case ('annulla') {
                      <input [attr.name]="'m-' + r.m._id" placeholder="Motivo dell'annullamento" [(ngModel)]="r.motivo" />
                      <button type="button" class="primario" [disabled]="!r.motivo.trim() || inCorso()" (click)="annulla(r)">Conferma</button>
                      <button type="button" (click)="chiudi(r)">Indietro</button>
                    }
                    @default {
                      @if (r.m.azioni.includes('modifica')) {
                        <button type="button" (click)="apri(r, 'modifica')">Modifica</button>
                      }
                      @if (r.m.azioni.includes('raggiunta')) {
                        <button type="button" (click)="apri(r, 'raggiunta')">Raggiunta</button>
                      }
                      @if (r.m.azioni.includes('annulla')) {
                        <button type="button" (click)="apri(r, 'annulla')">Annulla</button>
                      }
                      @if (r.m.azioni.includes('ripristina')) {
                        <button type="button" (click)="ripristina(r)">Riporta a pianificata</button>
                      }
                    }
                  }
                </td>
              </tr>
            } @empty {
              <tr><td colspan="6" class="tenue">Nessuna milestone pianificata.</td></tr>
            }
          </tbody>
        </table>
        <p class="nota">Le milestone le gestiscono il PM del progetto e i PMSenior; le leggono anche i TL del progetto, il controller e i commerciali del cliente.</p>
      </section>
    }
  `,
  styles: `
    .milestone td input + input { margin-top: 4px; }
    .scelta-attivita { display: flex; flex-wrap: wrap; gap: 2px 10px; font-size: 0.85rem; }
    .scelta-attivita label { white-space: nowrap; }
    .stato { display: inline-block; padding: 1px 8px; border-radius: 10px; font-size: 0.8rem; background: #edf2ff; color: #364fc7; }
    .stato[data-stato='raggiunta'] { background: #ebfbee; color: #2b8a3e; }
    .stato[data-stato='annullata'] { background: #f1f3f5; color: #868e96; }
    .stato[data-stato='ritardo'] { background: #fff5f5; color: var(--pericolo); }
    .scostamento { font-size: 0.85rem; color: var(--testo-tenue); }
    .scostamento.ritardo { color: var(--pericolo); }
    .azioni { white-space: nowrap; }
    .azioni button { margin: 0 4px 4px 0; }
    .azioni .campo { display: block; font-size: 0.85rem; margin-bottom: 4px; }
    .azioni input { width: 100%; box-sizing: border-box; margin-bottom: 4px; }
  `,
})
export class MilestoneProgetto {
  private readonly api = inject(FatturazioneApiService);
  protected readonly dataBreve = dataBreve;
  protected readonly nomiStato = NOMI_STATO_MILESTONE;
  protected readonly oggi = oggiCampo();

  readonly progettoId = input.required<string>();
  readonly attivita = input<AttivitaPerMilestone[]>([]);

  protected readonly visibile = signal(false);
  protected readonly gestisce = signal(false);
  protected readonly righe = signal<Riga[]>([]);
  protected readonly errore = signal('');
  protected readonly inCorso = signal(false);
  protected nuova: Bozza = bozzaVuota();

  constructor() {
    effect(() => {
      const id = this.progettoId();
      untracked(() => this.carica(id));
    });
  }

  private carica(id: string) {
    this.api.milestone(id).subscribe({
      next: (e) => {
        this.visibile.set(true);
        this.gestisce.set(e.permessi.gestisce);
        this.righe.set(e.milestone.map((m) => this.riga(m)));
      },
      // Chi non vede la fatturazione del progetto (404/403) non vede la sezione.
      error: (e: { status?: number }) => {
        if (e.status === 404 || e.status === 403) this.visibile.set(false);
        else {
          this.visibile.set(true);
          this.errore.set(messaggioErrore(e));
        }
      },
    });
  }

  private riga(m: Milestone): Riga {
    return { m, aperto: null, bozza: bozzaDa(m), dataEffettiva: this.oggi, motivo: '' };
  }

  protected scostamento = (m: Milestone) => testoScostamento(m);

  protected codiceAttivita(id: string) {
    return this.attivita().find((a) => a._id === id)?.codice ?? '?';
  }
  protected descrizioneAttivita(id: string) {
    return this.attivita().find((a) => a._id === id)?.descrizione ?? '';
  }

  protected alterna(b: Bozza, id: string) {
    if (b.attivita.has(id)) b.attivita.delete(id);
    else b.attivita.add(id);
  }

  protected apri(r: Riga, cosa: Riga['aperto']) {
    r.bozza = bozzaDa(r.m);
    r.dataEffettiva = this.oggi;
    r.motivo = '';
    r.aperto = cosa;
  }
  protected chiudi(r: Riga) {
    r.aperto = null;
  }

  protected crea() {
    const b = this.nuova;
    this.esegui(
      this.api.creaMilestone(this.progettoId(), { nome: b.nome.trim(), descrizione: b.descrizione.trim() || null, dataPrevista: b.dataPrevista, attivitaIds: [...b.attivita] }),
      () => (this.nuova = bozzaVuota()),
    );
  }

  protected salva(r: Riga) {
    const b = r.bozza;
    this.esegui(
      this.api.modificaMilestone(r.m._id, {
        versione: r.m.versione,
        nome: b.nome.trim(),
        descrizione: b.descrizione.trim() || null,
        dataPrevista: b.dataPrevista,
        attivitaIds: [...b.attivita],
      }),
    );
  }

  protected raggiunta(r: Riga) {
    this.esegui(this.api.milestoneRaggiunta(r.m._id, r.dataEffettiva));
  }
  protected annulla(r: Riga) {
    this.esegui(this.api.annullaMilestone(r.m._id, r.motivo.trim()));
  }
  protected ripristina(r: Riga) {
    this.esegui(this.api.ripristinaMilestone(r.m._id));
  }

  /** Esegue un comando e ricarica l'elenco (ordine, ritardi e azioni li decide il backend). */
  private esegui(o: ReturnType<FatturazioneApiService['ripristinaMilestone']>, fatto?: () => void) {
    this.inCorso.set(true);
    this.errore.set('');
    o.subscribe({
      next: () => {
        this.inCorso.set(false);
        fatto?.();
        this.carica(this.progettoId());
      },
      error: (e) => {
        this.inCorso.set(false);
        this.errore.set(messaggioErrore(e));
        if ((e as { status?: number }).status === 409) this.carica(this.progettoId());
      },
    });
  }
}
