import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type {
  AnteprimaProgetto,
  DatiEsito,
  DatiProgettoDaOfferta,
  DatiRevisione,
  DatiTestata,
  DatiVoceListino,
  DettaglioOfferta,
  FiltriElenco,
  EsitoApprovazione,
  ListinoApplicabile,
  Offerta,
  OffertaInElenco,
  Persona,
  Pipeline,
  ProgettoCreato,
  Revisione,
  VoceListino,
} from './modelli';

/** Accesso alle API della sezione Offerte e preventivi (/api/offerte). */
@Injectable({ providedIn: 'root' })
export class OfferteApiService {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/offerte';

  // Listino di vendita (blocco F1)
  /** `cliente`: id del cliente o "standard"; senza, tutto il listino. */
  listino(filtro: { cliente?: string; ruolo?: string } = {}) {
    let params = new HttpParams();
    if (filtro.cliente) params = params.set('cliente', filtro.cliente);
    if (filtro.ruolo) params = params.set('ruolo', filtro.ruolo);
    return this.http.get<VoceListino[]>(`${this.base}/listino`, { params });
  }
  listinoApplicabile(cliente: string | null, data: string) {
    const params = new HttpParams().set('cliente', cliente ?? 'standard').set('data', data);
    return this.http.get<ListinoApplicabile>(`${this.base}/listino/applicabili`, { params });
  }
  creaVoceListino(ruoloId: string, clienteId: string | null, dati: DatiVoceListino) {
    return this.http.post<VoceListino>(`${this.base}/listino`, { ...dati, ruoloId, clienteId });
  }
  modificaVoceListino(id: string, dati: DatiVoceListino) {
    return this.http.put<VoceListino>(`${this.base}/listino/${id}`, dati);
  }
  eliminaVoceListino(id: string) {
    return this.http.delete<void>(`${this.base}/listino/${id}`);
  }

  // Offerte e stima (blocco F2)
  offerte(filtro: FiltriElenco = {}) {
    return this.http.get<OffertaInElenco[]>(this.base, { params: parametri(filtro) });
  }
  pipeline(filtro: FiltriElenco = {}) {
    return this.http.get<Pipeline>(`${this.base}/pipeline`, { params: parametri(filtro) });
  }
  persone() {
    return this.http.get<Persona[]>(`${this.base}/persone`);
  }
  creaOfferta(dati: DatiTestata) {
    return this.http.post<Offerta>(this.base, dati);
  }
  offerta(id: string) {
    return this.http.get<DettaglioOfferta>(`${this.base}/${id}`);
  }
  modificaOfferta(id: string, dati: DatiTestata) {
    return this.http.put<Offerta>(`${this.base}/${id}`, dati);
  }
  revisione(id: string, n: number) {
    return this.http.get<Revisione>(`${this.base}/${id}/revisioni/${n}`);
  }
  salvaRevisione(id: string, n: number, dati: DatiRevisione) {
    return this.http.put<Revisione>(`${this.base}/${id}/revisioni/${n}`, dati);
  }

  // Ciclo di vita (blocco F3): ogni azione risponde con il dettaglio aggiornato
  inviaInApprovazione(id: string, n: number, versione: number) {
    return this.http.post<DettaglioOfferta>(`${this.base}/${id}/revisioni/${n}/approvazione`, { versione });
  }
  esitoApprovazione(id: string, n: number, dati: EsitoApprovazione) {
    return this.http.post<DettaglioOfferta>(`${this.base}/${id}/revisioni/${n}/esito-approvazione`, dati);
  }
  segnaInviata(id: string, data: string) {
    return this.http.post<DettaglioOfferta>(`${this.base}/${id}/invio`, { data });
  }
  nuovaRevisione(id: string) {
    return this.http.post<DettaglioOfferta>(`${this.base}/${id}/revisioni`, {});
  }
  esito(id: string, dati: DatiEsito) {
    return this.http.post<DettaglioOfferta>(`${this.base}/${id}/esito`, dati);
  }

  // Dall'offerta vinta al progetto (blocco F4)
  anteprimaProgetto(id: string) {
    return this.http.get<AnteprimaProgetto>(`${this.base}/${id}/progetto`);
  }
  creaProgetto(id: string, dati: DatiProgettoDaOfferta) {
    return this.http.post<ProgettoCreato>(`${this.base}/${id}/progetto`, dati);
  }
}

function parametri(filtro: object) {
  let params = new HttpParams();
  for (const [k, v] of Object.entries(filtro) as [string, string | undefined][]) if (v) params = params.set(k, v);
  return params;
}
