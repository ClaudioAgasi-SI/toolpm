import { Routes } from '@angular/router';
import { permessoRichiesto } from '../core/accesso';

/**
 * Rotte delle quattro sezioni delle richieste (fase 7), montate sotto /richieste:
 * /richieste/cr (Change request), /richieste/re (Richieste evolutive), /richieste/bf (Bug fixing), /richieste/as (Assistenza).
 * H0: pagina iniziale di ogni sezione; elenchi, pagina della richiesta e form arrivano con H1.
 */
const sezione = (percorso: 'cr' | 're' | 'bf' | 'as', titolo: string) => ({
  path: percorso,
  title: `${titolo} · ToolPM`,
  data: { percorso },
  canActivate: [permessoRichiesto('vedereRichieste')],
  loadComponent: () => import('./richieste-inizio').then((m) => m.RichiesteInizio),
});

export const RICHIESTE_ROUTES: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'cr' },
  sezione('cr', 'Change request'),
  sezione('re', 'Richieste evolutive'),
  sezione('bf', 'Bug fixing'),
  sezione('as', 'Assistenza'),
];
