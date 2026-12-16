import { Routes } from '@angular/router';
import { permessoRichiesto } from '../core/accesso';

/**
 * Rotte della sezione Fatturazione e SAL (fase 6), montate sotto /fatturazione.
 * G0: pagina iniziale; G2: elenco dei piani (/fatturazione/progetti) e piano del progetto (/fatturazione/progetti/:id);
 * G3: da fatturare (/fatturazione/da-fatturare); G4: ricavo maturato (/fatturazione/maturato); G5: SAL per il cliente
 * (/fatturazione/sal, /fatturazione/sal/:id); G6: previsione (/fatturazione/previsione).
 * Le milestone di progetto (G1) stanno nella scheda del progetto (decisione 15).
 */
export const FATTURAZIONE_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: 'Fatturazione · ToolPM',
    canActivate: [permessoRichiesto('vedereFatturazione')],
    loadComponent: () => import('./fatturazione-inizio').then((m) => m.FatturazioneInizio),
  },
  {
    path: 'progetti',
    title: 'Piani di fatturazione · ToolPM',
    canActivate: [permessoRichiesto('vedereFatturazione')],
    loadComponent: () => import('./piani-elenco').then((m) => m.PianiElenco),
  },
  {
    path: 'progetti/:id',
    title: 'Piano di fatturazione · ToolPM',
    canActivate: [permessoRichiesto('vedereFatturazione')],
    loadComponent: () => import('./piano-progetto').then((m) => m.PianoProgetto),
  },
  {
    path: 'da-fatturare',
    title: 'Da fatturare · ToolPM',
    canActivate: [permessoRichiesto('vedereFatturazione')],
    loadComponent: () => import('./da-fatturare').then((m) => m.DaFatturare),
  },
  {
    path: 'maturato',
    title: 'Ricavo maturato · ToolPM',
    canActivate: [permessoRichiesto('vedereFatturazione')],
    loadComponent: () => import('./ricavo-maturato').then((m) => m.RicavoMaturato),
  },
  {
    path: 'sal',
    title: 'SAL per il cliente · ToolPM',
    canActivate: [permessoRichiesto('vedereFatturazione')],
    loadComponent: () => import('./sal-elenco').then((m) => m.SalElenco),
  },
  {
    path: 'sal/:id',
    title: 'SAL · ToolPM',
    canActivate: [permessoRichiesto('vedereFatturazione')],
    loadComponent: () => import('./sal-pagina').then((m) => m.SalPagina),
  },
  {
    path: 'previsione',
    title: 'Previsione di fatturazione · ToolPM',
    canActivate: [permessoRichiesto('vedereFatturazione')],
    loadComponent: () => import('./previsione').then((m) => m.PrevisionePagina),
  },
];
