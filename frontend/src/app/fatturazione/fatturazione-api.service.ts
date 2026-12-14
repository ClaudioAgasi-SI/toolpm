import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { DatiMilestone, ElencoMilestone, Milestone, VistaPiano, VocePiano } from './modelli';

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
}
