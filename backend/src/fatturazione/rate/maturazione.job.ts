import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { eseguiCome } from '../../infrastruttura/contesto-utente.js';
import { PianiService } from '../piani/piani.service.js';
import { MaturazioneService } from './maturazione.service.js';

/**
 * Lavoro notturno della fatturazione (fase 6, G3; scelta tecnica T2): alle 2:30 (ora italiana) e all'avvio
 * rigenera le rate dei canoni (la finestra dei mesi avanza) e rende da fatturare le rate arrivate alla data.
 * Gira come utente tecnico "sistema:fatturazione". All'avvio si salta con FATTURAZIONE_ALL_AVVIO=false.
 */
@Injectable()
export class MaturazioneJob implements OnApplicationBootstrap {
  private readonly log = new Logger('Fatturazione');
  private inCorso = false;

  constructor(
    private readonly piani: PianiService,
    private readonly maturazione: MaturazioneService,
  ) {}

  onApplicationBootstrap() {
    if (process.env.VITEST || process.env.FATTURAZIONE_ALL_AVVIO === 'false') return;
    setTimeout(() => void this.esegui('avvio'), 15_000).unref();
  }

  @Cron('30 2 * * *', { name: 'fatturazione-giornaliera', timeZone: 'Europe/Rome' })
  notturna() {
    if (process.env.VITEST) return;
    return this.esegui('notturna');
  }

  /** Un giro completo (anche dai test): canoni, poi maturazione per data. */
  async esegui(avviataDa: string, oggi = new Date()): Promise<{ piani: number; mature: number } | null> {
    if (this.inCorso) return null;
    this.inCorso = true;
    try {
      return await eseguiCome('sistema:fatturazione', async () => {
        const piani = await this.piani.rigeneraCanoni();
        const mature = await this.maturazione.perData(oggi);
        this.log.log(`Rate di fatturazione (${avviataDa}): ${piani} piani con canoni, ${mature} rate diventate da fatturare`);
        return { piani, mature };
      });
    } catch (err) {
      this.log.warn(`Rate di fatturazione (${avviataDa}) non completate: ${(err as Error).message}`);
      return null;
    } finally {
      this.inCorso = false;
    }
  }
}
