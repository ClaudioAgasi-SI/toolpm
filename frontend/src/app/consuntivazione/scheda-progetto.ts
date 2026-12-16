import { Component, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { etichettaStato } from '../comuni/modelli';
import { messaggioErrore } from '../core/errori';
import { ConsuntivazioneApiService } from './consuntivazione-api.service';
import { AndamentoEvmComponent } from './andamento-evm';
import { EvmProgettoComponent } from './evm-progetto';
import { PulsanteScarica } from './pulsante-scarica';
import { RiepilogoFatturazione } from '../fatturazione/riepilogo-fatturazione';
import { SessioneService } from '../core/sessione.service';
import type { SchedaProgetto as Scheda, TotaliReport, VistaReport } from './modelli';
import { oggi, totaleOre } from './ore';
import { avvisoValorizzare, calcolato, euro, gg, nomeMese, quota } from './report-testi';

/**
 * Scheda costi del progetto (fase 4, blocchi E1, E2 ed E3; RF-14, RF-22, RF-24, RF-25, RF-29–32): stime contro consuntivato
 * dall'inizio, indicatori EVM e loro andamento, dettaglio nel periodo per attività, risorsa, ruolo, tipologia e mese. Il TL vede solo ore e giorni.
 */
@Component({
  selector: 'app-scheda-progetto',
  imports: [FormsModule, RouterLink, EvmProgettoComponent, AndamentoEvmComponent, PulsanteScarica, RiepilogoFatturazione],
  templateUrl: './scheda-progetto.html',
  styleUrl: './scheda-progetto.scss',
})
export class SchedaProgetto {
  private readonly api = inject(ConsuntivazioneApiService);
  protected readonly sessione = inject(SessioneService);
  readonly id = input.required<string>();

  protected readonly etichettaStato = etichettaStato;
  protected readonly euro = euro;
  protected readonly gg = gg;
  protected readonly quota = quota;
  protected readonly totaleOre = totaleOre;
  protected readonly nomeMese = nomeMese;
  protected readonly avvisoValorizzare = avvisoValorizzare;

  protected da = `${oggi().slice(0, 4)}-01-01`;
  protected a = oggi();
  protected provvisoria = false;
  protected readonly scheda = signal<Scheda | null>(null);
  protected readonly caricamento = signal(true);
  protected readonly errore = signal('');

  ngOnInit() {
    this.carica();
  }

  protected carica() {
    this.caricamento.set(true);
    this.errore.set('');
    const vista: VistaReport = this.provvisoria ? 'provvisoria' : 'approvata';
    this.api.schedaProgetto(this.id(), { vista, da: this.da, a: this.a }).subscribe({
      next: (s) => {
        this.scheda.set(s);
        this.caricamento.set(false);
      },
      error: (e) => {
        this.errore.set(messaggioErrore(e));
        this.caricamento.set(false);
      },
    });
  }

  protected calcolato(s: Scheda) {
    return calcolato(s.calcolatoIl);
  }

  protected data(d: string | null) {
    return d ? new Date(d).toLocaleDateString('it-IT', { timeZone: 'UTC' }) : '—';
  }

  /** Margine previsto dell'offerta, con un decimale ("37,1%"). */
  protected percentoOfferta(p: number) {
    return `${p.toLocaleString('it-IT', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
  }

  /** Larghezza della barra del consuntivato rispetto alla stima (al massimo 100). */
  protected barra(fatto: number | null | undefined, stima: number | null | undefined) {
    const q = quota(fatto, stima);
    return q === null ? 0 : Math.min(q, 100);
  }

  protected percento(v: number | null) {
    return v === null ? '—' : `${v}%`;
  }

  protected costo(t: TotaliReport) {
    return euro(t.costoCentesimi);
  }
}
