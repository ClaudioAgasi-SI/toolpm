import { Routes } from '@angular/router';
import { permessoRichiesto } from '../core/accesso';

/**
 * Rotte della sezione Offerte e preventivi (fase 5), montate sotto /offerte.
 * F0: pagina iniziale; F1: listino di vendita (/offerte/listino); F2: elenco (/offerte/elenco), nuova offerta
 * (/offerte/nuova) e pagina dell'offerta con la stima (/offerte/:id, sempre per ultima); F4: progetto
 * dall'offerta vinta (/offerte/:id/progetto). Poi ciclo di vita (F3),
 * progetto (F4), pipeline ed esportazioni (F5).
 */
export const OFFERTE_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: 'Offerte · ToolPM',
    canActivate: [permessoRichiesto('vedereOfferte')],
    loadComponent: () => import('./offerte-inizio').then((m) => m.OfferteInizio),
  },
  {
    path: 'elenco',
    title: 'Offerte · ToolPM',
    canActivate: [permessoRichiesto('vedereOfferte')],
    loadComponent: () => import('./offerte-elenco').then((m) => m.OfferteElenco),
  },
  {
    path: 'nuova',
    title: 'Nuova offerta · ToolPM',
    canActivate: [permessoRichiesto('creareOfferte')],
    loadComponent: () => import('./nuova-offerta').then((m) => m.NuovaOfferta),
  },
  {
    path: 'listino',
    title: 'Listino di vendita · ToolPM',
    canActivate: [permessoRichiesto('vedereListino')],
    loadComponent: () => import('./listino').then((m) => m.Listino),
  },
  {
    path: ':id/progetto',
    title: 'Progetto dall\'offerta · ToolPM',
    canActivate: [permessoRichiesto('vedereOfferte')],
    loadComponent: () => import('./progetto-da-offerta').then((m) => m.ProgettoDaOfferta),
  },
  {
    path: ':id',
    title: 'Offerta · ToolPM',
    canActivate: [permessoRichiesto('vedereOfferte')],
    loadComponent: () => import('./offerta').then((m) => m.OffertaPagina),
  },
];
