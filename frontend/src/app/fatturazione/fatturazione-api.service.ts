import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { DatiMilestone, ElencoMaturato, Previsione, RigaSal, Sal, ElencoMilestone, ElencoRate, MaturatoProgetto, Milestone, RigaRata, VistaPiano, VocePiano } from './modelli';

/** Chiamate a /api/fatturazione (fase 6). */
@Injectable({ providedIn: 'root' })
export class FatturazioneApiService {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/fatturazione';

  // ---- Milestone di progetto (G1) ----
  milestone(progettoId: string) {
    return this.http.get<ElencoMilestone>(`${this.base}/progetti/${progettoId}/milestone`);
  }
  creaMilestone(progettoId: string, dati: DatiMilestone) {
    return this.http.post<Milestone>(`${this.base}/progetti/${progettoId}/milestone`, dati);
  }
  modificaMilestone(id: string, dati: Partial<DatiMilestone> & { versione: number }) {
    return this.http.put<Milestone>(`${this.base}/milestone/${id}`, dati);
  }
  milestoneRaggiunta(id: string, dataEffettiva: string) {
    return this.http.post<Milestone>(`${this.base}/milestone/${id}/raggiunta`, { dataEffettiva });
  }
  annullaMilestone(id: string, motivo: string) {
    return this.http.post<Milestone>(`${this.base}/milestone/${id}/annulla`, { motivo });
  }
  ripristinaMilestone(id: string) {
    return this.http.post<Milestone>(`${this.base}/milestone/${id}/ripristina`, {});
  }

  // ---- Piani di fatturazione (G2) ----
  piani() {
    return this.http.get<VocePiano[]>(`${this.base}/piani`);
  }
  piano(progettoId: string) {
    return this.http.get<VistaPiano>(`${this.base}/progetti/${progettoId}/piano`);
  }
  salvaPiano(progettoId: string, corpo: unknown) {
    return this.http.put<VistaPiano>(`${this.base}/progetti/${progettoId}/piano`, corpo);
  }
  confermaPiano(progettoId: string, versione: number) {
    return this.http.post<VistaPiano>(`${this.base}/progetti/${progettoId}/piano/conferma`, { versione });
  }
  annullaRata(id: string, motivo: string) {
    return this.http.post<VistaPiano>(`${this.base}/rate/${id}/annulla`, { motivo });
  }
  ripristinaRata(id: string) {
    return this.http.post<VistaPiano>(`${this.base}/rate/${id}/ripristina`, {});
  }

  // ---- Ciclo delle rate e Da fatturare (G3) ----

  rate(filtri: Record<string, string>) {
    return this.http.get<ElencoRate>(`${this.base}/rate`, { params: filtri });
  }
  viaLibera(id: string, versione: number) {
    return this.http.post<RigaRata>(`${this.base}/rate/${id}/pronta`, { versione });
  }
  segnaFatturata(id: string, dati: { versione: number; data: string; numero: string; importoCentesimi?: number | null; nota?: string | null }) {
    return this.http.post<RigaRata>(`${this.base}/rate/${id}/fatturata`, dati);
  }
  segnaFatturate(dati: { rate: { id: string; versione: number }[]; data: string; numero: string; nota?: string | null }) {
    return this.http.post<{ fatturate: number }>(`${this.base}/rate/fatturate`, dati);
  }
  storna(id: string, versione: number, motivo: string) {
    return this.http.post<RigaRata>(`${this.base}/rate/${id}/storno`, { versione, motivo });
  }

  // ---- Ricavo maturato (G4) ----

  maturato(filtri: Record<string, string>) {
    return this.http.get<ElencoMaturato>(`${this.base}/maturato`, { params: filtri });
  }
  maturatoProgetto(id: string, mese?: string) {
    return this.http.get<MaturatoProgetto>(`${this.base}/progetti/${id}/maturato`, { params: mese ? { mese } : {} });
  }

  // ---- SAL per il cliente (G5) ----

  sal(stato?: string) {
    return this.http.get<{ righe: RigaSal[] }>(`${this.base}/sal`, { params: stato ? { stato } : {} });
  }
  salDelProgetto(progettoId: string) {
    return this.http.get<{ progetto: { _id: string; codice: string; titolo: string }; righe: RigaSal[]; permessi: { crea: boolean } }>(`${this.base}/progetti/${progettoId}/sal`);
  }
  creaSal(progettoId: string) {
    return this.http.post<Sal>(`${this.base}/progetti/${progettoId}/sal`, {});
  }
  dettaglioSal(id: string) {
    return this.http.get<Sal>(`${this.base}/sal/${id}`);
  }
  salvaSal(id: string, corpo: object) {
    return this.http.put<Sal>(`${this.base}/sal/${id}`, corpo);
  }
  eliminaSal(id: string) {
    return this.http.delete<{ eliminato: boolean }>(`${this.base}/sal/${id}`);
  }
  inviaSal(id: string, versione: number, data: string) {
    return this.http.post<Sal>(`${this.base}/sal/${id}/invio`, { versione, data });
  }
  esitoSal(id: string, dati: { versione: number; esito: 'approvato' | 'contestato'; data: string; riferimento?: string | null; motivo?: string | null }) {
    return this.http.post<Sal>(`${this.base}/sal/${id}/esito`, dati);
  }
  nuovoSal(id: string) {
    return this.http.post<Sal>(`${this.base}/sal/${id}/nuovo`, {});
  }

  // ---- Previsione (G6) ----

  previsione(filtri: Record<string, string>) {
    return this.http.get<Previsione>(`${this.base}/previsione`, { params: filtri });
  }
}
