import { Routes } from '@angular/router';
import { permessoRichiesto } from '../core/accesso';

/**
 * Rotte delle quattro sezioni delle richieste (fase 7), montate sotto /richieste:
 * /richieste/cr (Change request), /re (Richieste evolutive), /bf (Bug fixing), /as (Assistenza).
 * In ogni sezione: elenco, "nuova" (registrazione, con ?progetto= facoltativo) e la pagina della richiesta.
 * La sezione arriva ai componenti come input `percorso` dai dati della rotta.
 */
const sezione = (percorso: 'cr' | 're' | 'bf' | 'as', titolo: string) => ({
  path: percorso,
  data: { percorso },
  canActivate: [permessoRichiesto('vedereRichieste')],
  children: [
    { path: '', title: `${titolo} · ToolPM`, loadComponent: () => import('./richieste-elenco').then((m) => m.RichiesteElenco) },
    { path: 'nuova', title: `Nuova richiesta · ToolPM`, loadComponent: () => import('./nuova-richiesta').then((m) => m.NuovaRichiesta) },
    { path: ':id', title: `Richiesta · ToolPM`, loadComponent: () => import('./richiesta-pagina').then((m) => m.RichiestaPagina) },
  ],
});

export const RICHIESTE_ROUTES: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'cr' },
  sezione('cr', 'Change request'),
  sezione('re', 'Richieste evolutive'),
  sezione('bf', 'Bug fixing'),
  sezione('as', 'Assistenza'),
];
