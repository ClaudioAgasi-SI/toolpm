import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';
import { permessoRichiesto } from '../core/accesso';

/**
 * Rotte della sezione Richieste (fase 7; decisione 2 cambiata il 22/12/2026: una sola sezione per i quattro tipi),
 * montate sotto /richieste: elenco unico (?tipo=bf,as per filtrare), "nuova" (?tipo= e ?progetto=) e la pagina
 * della richiesta. I vecchi indirizzi delle quattro sezioni (/richieste/cr, /re, /bf, /as e /richieste/<sigla>/<id>)
 * portano all'elenco filtrato o alla richiesta.
 */
const vecchiaSezione = (sigla: 'cr' | 're' | 'bf' | 'as') => [
  { path: sigla, pathMatch: 'full' as const, redirectTo: () => inject(Router).createUrlTree(['/richieste'], { queryParams: { tipo: sigla } }) },
  { path: `${sigla}/nuova`, redirectTo: () => inject(Router).createUrlTree(['/richieste/nuova'], { queryParams: { tipo: sigla } }) },
  { path: `${sigla}/:id`, redirectTo: '/richieste/:id' },
];

export const RICHIESTE_ROUTES: Routes = [
  {
    path: '',
    canActivate: [permessoRichiesto('vedereRichieste')],
    children: [
      { path: '', title: 'Richieste · ToolPM', loadComponent: () => import('./richieste-elenco').then((m) => m.RichiesteElenco) },
      { path: 'nuova', title: 'Nuova richiesta · ToolPM', loadComponent: () => import('./nuova-richiesta').then((m) => m.NuovaRichiesta) },
      ...vecchiaSezione('cr'),
      ...vecchiaSezione('re'),
      ...vecchiaSezione('bf'),
      ...vecchiaSezione('as'),
      { path: ':id', title: 'Richiesta · ToolPM', loadComponent: () => import('./richiesta-pagina').then((m) => m.RichiestaPagina) },
    ],
  },
];
