import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { DatiMilestone, ElencoMilestone, Milestone } from './modelli';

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
}
