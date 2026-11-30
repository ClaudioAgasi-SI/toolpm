import type { Revisione } from './modelli';

/** Riga del confronto tra due revisioni: valori della prima (a) e della seconda (b) e differenza b − a. */
export interface RigaConfronto {
  chiave: string;
  nome: string;
  a: number | null;
  b: number | null;
  differenza: number | null;
}

export interface Confronto {
  gruppi: RigaConfronto[];
  ruoli: RigaConfronto[];
  /** Giorni con contingenza e, se ci sono (chi vede gli euro), costo, prezzo e margine. */
  totali: RigaConfronto[];
}

const arrotonda = (n: number) => Math.round(n * 100) / 100;

function riga(chiave: string, nome: string, a: number | null | undefined, b: number | null | undefined): RigaConfronto {
  const va = a ?? null;
  const vb = b ?? null;
  return { chiave, nome, a: va, b: vb, differenza: va === null || vb === null ? null : arrotonda(vb - va) };
}

/**
 * Confronto di due revisioni (fase 5, blocco F3): giorni con contingenza per gruppo (gli stessi gruppi hanno lo
 * stesso id tra una revisione e la sua copia; un gruppo che c'è solo da una parte ha l'altra vuota), per ruolo,
 * e totali. Gli importi compaiono solo se la risposta li contiene.
 */
export function confronta(a: Revisione, b: Revisione, nomeRuolo: (id: string) => string): Confronto {
  const gruppiA = new Map(a.gruppi.map((g, i) => [g._id, { nome: g.nome, giorni: a.totali.perGruppo[i]?.giorniConContingenza ?? 0 }]));
  const gruppiB = new Map(b.gruppi.map((g, i) => [g._id, { nome: g.nome, giorni: b.totali.perGruppo[i]?.giorniConContingenza ?? 0 }]));
  const gruppi = [...new Set([...gruppiA.keys(), ...gruppiB.keys()])].map((id) =>
    riga(id, gruppiB.get(id)?.nome ?? gruppiA.get(id)!.nome, gruppiA.get(id)?.giorni ?? null, gruppiB.get(id)?.giorni ?? null),
  );
  const ruoliA = new Map(a.totali.perRuolo.map((r) => [r.ruoloId, r.giorniConContingenza]));
  const ruoliB = new Map(b.totali.perRuolo.map((r) => [r.ruoloId, r.giorniConContingenza]));
  const ruoli = [...new Set([...ruoliA.keys(), ...ruoliB.keys()])].map((id) => riga(id, nomeRuolo(id), ruoliA.get(id) ?? null, ruoliB.get(id) ?? null));
  const totali = [riga('giorni', 'Giorni con contingenza', a.totali.giorniConContingenza, b.totali.giorniConContingenza)];
  if ('prezzoCentesimi' in b.totali || 'prezzoCentesimi' in a.totali) {
    totali.push(
      riga('costo', 'Costo', a.totali.costoCentesimi, b.totali.costoCentesimi),
      riga('prezzo', 'Prezzo', a.totali.prezzoCentesimi, b.totali.prezzoCentesimi),
      riga('margine', 'Margine', a.totali.margineCentesimi, b.totali.margineCentesimi),
      riga('marginePercento', 'Margine %', a.totali.marginePercento, b.totali.marginePercento),
    );
  }
  return { gruppi, ruoli, totali };
}
