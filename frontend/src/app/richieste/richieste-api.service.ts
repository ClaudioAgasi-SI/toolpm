import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { DatiRevisione, Revisione } from '../offerte/modelli';
import type { VoceAnagrafica } from '../comuni/modelli';
import type { Azione, DatiRichiesta, ElencoRichieste, ProgettoRegistrabile, Richiesta, RisorsaDaAssegnare, VoceStoricoRichiesta } from './modelli';
import type { TipoRichiesta } from './tipi';

/** Chiamate a /api/richieste (fase 7). */
@Injectable({ providedIn: 'root' })
export class RichiesteApiService {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/richieste';

  elenco(filtri: Record<string, string | number | undefined>) {
    const params: Record<string, string> = {};
    for (const [k, v] of Object.entries(filtri)) if (v !== undefined && v !== '') params[k] = String(v);
    return this.http.get<ElencoRichieste>(this.base, { params });
  }
  progettiRegistrabili() {
    return this.http.get<ProgettoRegistrabile[]>(`${this.base}/progetti`);
  }
  crea(tipo: TipoRichiesta, progettoId: string, dati: DatiRichiesta) {
    return this.http.post<Richiesta>(this.base, { tipo, progettoId, ...dati });
  }
  richiesta(id: string) {
    return this.http.get<Richiesta>(`${this.base}/${id}`);
  }
  modifica(id: string, dati: Partial<DatiRichiesta> & { versione: number }) {
    return this.http.patch<Richiesta>(`${this.base}/${id}`, dati);
  }
  storico(id: string) {
    return this.http.get<VoceStoricoRichiesta[]>(`${this.base}/${id}/storico`);
  }
  azione(id: string, azione: Azione, corpo: Record<string, unknown> = {}) {
    return this.http.post<Richiesta>(`${this.base}/${id}/azioni/${azione}`, corpo);
  }
  lavorazione(id: string, dati: { assegnatariIds?: string[]; stimaGiorni?: number | null; previstaIl?: string | null }) {
    return this.http.patch<Richiesta>(`${this.base}/${id}/lavorazione`, dati);
  }
  risorse() {
    return this.http.get<RisorsaDaAssegnare[]>(`${this.base}/risorse`);
  }
  salvaStima(id: string, dati: DatiRevisione) {
    return this.http.put<Revisione>(`${this.base}/${id}/stima`, dati);
  }
  ruoli() {
    return this.http.get<VoceAnagrafica[]>(`${this.base}/ruoli`);
  }
}
