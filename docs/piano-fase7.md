# ToolPM — Piano della fase 7: Richieste evolutive

Piano CONFERMATO il 21/12/2026, con le scelte tecniche T1–T6. Copia della Claude Doc [ToolPM — Piano della fase 7: Richieste evolutive](https://claude.ai/artifact/JxNHosyatE9StxA4MkR5LR). Aggiunto il blocco H2b (sezione unica) il 22/12/2026.

La fase 7 realizza le quattro sezioni Change request, Richieste evolutive, Bug fixing e Assistenza in nove blocchi, da H0 a H8, secondo l’[analisi definitiva del 21/12/2026](https://claude.ai/artifact/5w5MHhtmzqcLCA9wDs7gYb). Ogni blocco si verifica sul PC prima del successivo. Piano e scelte tecniche T1–T6 confermati il 21/12/2026.

## Avanzamento

I blocchi si fanno in quest’ordine: ognuno usa quello che consegnano i precedenti. H6 (notifiche) può anticipare H5 se serve.

| Blocco | Contenuto | Stato | Note |
| --- | --- | --- | --- |
| H0 | Fondamenta: migrazione, permessi, modulo e quattro sezioni vuote | Fatto (21/12/2026), verificato il 21/12 | Commit 429689c: migrazione 013-richieste, permesso vedereRichieste e regole per progetto, quattro voci di menu; test 439 backend, 44 frontend |
| H1 | Registrazione, numerazione per tipo, elenchi e pagina della richiesta | Fatto (22/12/2026), verificato il 22/12 | Commit b779799: API /api/richieste, quattro elenchi con contatori e filtri, pagina con Dettaglio e Storico, sezione Richieste nel progetto, prova e2e/richieste.py; corretto il collegamento del menu alle sezioni; test 452 backend, 47 frontend |
| H2 | Ciclo di vita e lavorazione: la richiesta diventa un’attività | Fatto (22/12/2026), verificato il 22/12 | Commit 729dd47: passaggi di stato per tipo e profilo, presa in carico che crea l’attività, chiusura e riapertura dell’attività, giornate e costo consuntivati, proposta di chiusura dopo 30 giorni; test 461 backend, 47 frontend |
| H2b | Sezione unica Richieste: una voce di menu, elenco unico filtrabile per tipo, Nuova richiesta con la scelta del tipo (decisione 2 cambiata il 22/12) | Fatto (22/12/2026), verificato il 22/12 | Voce di menu Richieste, elenco unico con colonna e filtro per tipo (anche più tipi), contatori dei tipi scelti, Nuova richiesta con l'elenco dei tipi, pagina /richieste/<id>, vecchi indirizzi rediretti; test 461 backend, 49 frontend; tutte le prove nel browser passano |
| H3 | Stima e preventivo delle CR | Fatto (22/12/2026), verificato il 23/12 | Stima nella richiesta con la griglia delle offerte (giornate al TL, importi al PM), invio del preventivo con tariffe fotografate, approvazione del PMSenior sotto il margine minimo, Word senza costi, esito del cliente, riapertura con le versioni precedenti; test 469 backend, 49 frontend; tutte le prove nel browser passano |
| H4 | Fatturazione delle richieste | Da fare |  |
| H5 | Livelli di servizio dell’assistenza | Da fare |  |
| H6 | Notifiche in ToolPM | Da fare |  |
| H7 | Report, esportazioni e cruscotto | Da fare |  |
| H8 | Test, guida e documentazione | Da fare |  |

## Blocchi

### H0 — Fondamenta

- Migrazione `013-richieste`: collection `richieste`, `sla_progetti` e `notifiche` con validatori e indici (numero unico; progetto + tipo + stato; coppia sistemaEsterno + riferimentoEsterno unica quando c’è); indice su `attivita.richiestaId`; parametro `richieste` {sogliaScadenzaPercento 80, giorniPropostaChiusura 30, oraInizio 9, oraFine 18}.
- Permessi in `src/permessi/regole.ts`: permesso globale `vedereRichieste`; regole per progetto `registraRichiesta` (PM, PMSenior, TL, commerciale del cliente, risorse assegnate al progetto), `gestisceRichiesta` (PM, PMSenior, TL), `vedeEuroRichiesta` (come la Fatturazione: mai il TL), `approvaStimaSottoMargine` (PMSenior), `gestisceFatturazioneRichiesta` (PM, PMSenior).
- Modulo vuoto `src/richieste/` sotto `/api/richieste`; frontend `app/richieste/` con le quattro voci di menu “In preparazione”.
- **Verifica**: `npm run migra` passa; il menu mostra le quattro sezioni a chi ha il permesso.

### H1 — Registrazione ed elenchi

- Schema `Richiesta`; numerazione `CR|RE|BF|AS-AAAA-NNNN` con `contatori` (chiave `richieste-TIPO-AAAA`) nella stessa transazione della creazione.
- API: `POST /`, `GET /?tipo=` con filtri e paginazione, `GET /:id`, `PATCH /:id` con versione.
- Frontend: per ogni sezione elenco con filtri e contatori per stato, form Nuova richiesta (progetto aperto, titolo, descrizione, priorità, richiedente, origine, date, link); pagina della richiesta con schede Dettaglio e Storico; scheda Richieste nella pagina del progetto.
- Storico: etichette `CR-2027-0001 · titolo` e testi.
- **Verifica**: una risorsa assegnata registra un BF; un utente senza ruolo nel progetto riceve 403; i numeri crescono per tipo.

### H2 — Ciclo di vita e lavorazione

- `richieste/ciclo.ts` puro: passaggi consentiti per tipo, azioni possibili per utente, motivi obbligatori (annullata, chiusa per tipo sbagliato).
- Presa in carico (o approvazione del cliente per le CR): crea l’attività del progetto (codice = numero, descrizione = titolo, stimaGiorni, risorse assegnate, `richiestaId`) nella stessa transazione.
- Chiusa o Annullata → attività chiusa; riapertura (Risolta → In lavorazione) → attività riaperta.
- Proposta di chiusura nell’elenco per le Risolte da 30 giorni.
- Pagine del progetto: filtro “mostra le attività da richieste”.
- **Verifica**: un RE preso in carico compare tra le attività in consuntivazione; chiuso, non accetta più ore.

### H2b — Sezione unica Richieste

Richiesta dell’utente del 22/12/2026, prima di H3: i quattro tipi restano distinti (numero, percorso, regole) ma stanno in una sola sezione.

- Menu: una voce **Richieste** al posto delle quattro; `/richieste` apre l’elenco unico con tutti i tipi e le richieste aperte.
- Elenco: colonna Tipo (etichetta CR, RE, BF, AS), filtro per tipo con più tipi insieme, contatori per stato dei tipi scelti; il backend accetta `tipo` come elenco separato da virgole.
- **Nuova richiesta**: apre l’elenco dei quattro tipi con una riga di spiegazione; il modulo è `/richieste/nuova?tipo=` (con `progetto=` facoltativo).
- Pagina della richiesta `/richieste/<id>` con il tipo nell’intestazione; la sezione del progetto ha un solo pulsante Nuova richiesta.
- Gli indirizzi `/richieste/cr`, `/re`, `/bf`, `/as` portano all’elenco filtrato su quel tipo.
- **Verifica**: un solo elenco con BF e CR insieme; filtro “solo BF + AS”; Nuova richiesta → Assistenza registra un AS.

### H3 — Stima e preventivo delle CR

- Scheda Stima e preventivo con il componente di stima delle offerte (gruppi, voci, contingenza, prezzo a corpo, sconto) e i calcoli di `offerte/stima.ts` e `offerte/calcoli.ts`; tariffe da `ListinoService.tariffePerStima` con il cliente del progetto.
- Invio in approvazione: il PM manda da solo se il margine è almeno il minimo; sotto serve un PMSenior. Tariffe fotografate all’invio.
- Preventivo in Word con `offerte/word.ts` (mai costi né margini); esito del cliente; stima rifiutata riapribile, versione precedente conservata.
- Il TL invitato vede e scrive solo le giornate.
- **Verifica**: CR con margine 20% → serve il PMSenior; il Word non contiene costi; il TL non riceve importi dalle API.

### H4 — Fatturazione delle richieste

- Scheda Fatturazione: modo proposto dal tipo (CR → preventivo; RE → consuntivo o pacchetto se il piano li ha; BF → non fatturata; AS → non fatturata o consuntivo), modificabile finché nulla è fatturato.
- Preventivo: all’approvazione del cliente nasce nel piano un accordo a corpo `CR-…` con il prezzo e senza rate; segnalazione nella richiesta, nel piano e in Da fatturare finché le rate non coprono il prezzo.
- Condizione di rata nuova “Alla richiesta risolta” (`richiestaRisolta`), maturata dal passaggio a Risolta.
- Consuntivo o pacchetto: l’attività entra nell’elenco di attività dell’accordo scelto; avviso se l’accordo non elenca attività (conta già tutte le ore). Nessuna modifica al calcolo della Fatturazione (decisione 9).
- Progetto senza l’accordo richiesto: richiesta lavorabile, con segnalazione.
- **Verifica**: CR approvata → accordo nel piano; rata “alla richiesta risolta” in Da fatturare dopo Risolta; RE a pacchetto consuma le giornate.

### H5 — Livelli di servizio

- `richieste/sla/orario.ts` puro: somma di ore lavorative (lun–ven 9–18, festività di `festivita()` già usata dal Pianificato), scadenza da un istante e da un numero di ore, minuti sospesi.
- Tabella SLA per progetto (`GET`/`PUT /api/progetti/:id/sla`) con valori di partenza; scadenze ricalcolate a ogni evento (apertura, presa in carico, attesa cliente, ripresa, cambio di priorità, risolta).
- Stato in tempo / in scadenza / violato, badge negli elenchi e nella pagina.
- **Verifica**: alta 4 h aperta venerdì alle 17 → presa in carico entro lunedì alle 12; attesa del cliente sposta la scadenza della risoluzione.

### H6 — Notifiche in ToolPM

- Collection `notifiche` generica (destinatario, testo, link, letta, creataIl) e `NotificheService` riusabile da altre sezioni.
- Campanella nella barra in alto con il numero delle non lette, elenco, segna come letta; aggiornamento ogni 60 secondi.
- Eventi: richiesta nuova (PM e TL), stima da approvare (PMSenior), esito del cliente (PM, commerciale), richiesta risolta (richiedente interno), SLA in scadenza o violato (PM e TL).
- `SlaJob` ogni 15 minuti in orario lavorativo, una sola notifica per soglia.
- **Verifica**: ticket bloccante non preso in carico → notifica “in scadenza” poi “violato”, una volta ciascuna.

### H7 — Report, esportazioni e cruscotto

- Report su tutti i tipi: arretrato aperto, tempi medi di presa in carico e risoluzione, SLA rispettati per priorità, costo dei BF in garanzia per progetto e mese, valore delle CR approvate e rifiutate; Excel e CSV; importi solo a chi li vede.
- Esportazione degli elenchi di ogni sezione.
- Riquadro nel cruscotto con richieste aperte e ticket in scadenza o violati del proprio perimetro.
- **Verifica**: il TL vede giornate e SLA, mai importi.

### H8 — Test, guida e documentazione

- Test d’integrazione sui permessi (nessun importo al TL), prova nel browser `e2e/richieste.py` con `backend/scripts/e2e-richieste.mjs`; tutte le prove delle fasi 2–7.
- Guida `docs/richieste.md`; README, architettura, database, backend e frontend aggiornati; criteri spuntati nel piano.

## Scelte tecniche (confermate il 21/12/2026)

| # | Scelta | Proposta | Perché |
| --- | --- | --- | --- |
| T1 | Dati delle quattro sezioni | Una sola collection `richieste` con il campo `tipo`; le sezioni sono viste filtrate con le loro pagine | Report, SLA, storico e permessi si scrivono una volta sola |
| T2 | Dove sta la stima delle CR | Dentro la richiesta, con le versioni rifiutate in un elenco; si riusano `stima.ts`, `calcoli.ts` e `word.ts` delle offerte, non `offerte_revisioni` | Una CR non ha pipeline né numero d’offerta |
| T3 | Notifiche | Collection `notifiche` generica; il frontend chiede le non lette ogni 60 secondi; niente websocket | Semplice, e pronta per il futuro riepilogo per mail |
| T4 | Calcolo SLA | Funzioni pure in `richieste/sla/orario.ts` con `festivita()` spostata in `comuni/`; scadenze salvate e ricalcolate a ogni evento; `SlaJob` ogni 15 minuti solo per stati e notifiche | Le scadenze si leggono senza ricalcolo e si testano senza database |
| T5 | Accordo della CR nel piano | Nuovo metodo `PianiService.aggiungiAccordo` nella transazione dell’esito; se il progetto non ha un piano lo crea in bozza | Riusa i controlli del piano senza passare dal salvataggio completo |
| T6 | Attività della richiesta | Creata e chiusa dalla richiesta, nella stessa transazione; nel form delle attività è in sola lettura per codice e descrizione | Codice e stato restano allineati alla richiesta |

## Criteri di completamento

- [ ] Le quattro sezioni registrano, numerano per tipo e seguono il ciclo di vita del proprio tipo
- [ ] Ogni richiesta presa in carico ha la sua attività, che si chiude e si riapre con lei
- [ ] Una CR si stima, si approva internamente sotto il margine minimo e produce il preventivo Word senza costi
- [ ] I quattro modi di fatturazione creano o collegano gli accordi giusti nel piano, senza cambiare i calcoli della Fatturazione
- [ ] Le scadenze SLA rispettano ore lavorative, festività e attesa del cliente
- [ ] Le notifiche arrivano una volta per evento
- [ ] Report ed esportazioni funzionano; il TL non riceve mai importi
- [ ] Test backend e frontend, lint e tutte le prove nel browser passano
- [ ] Guida e documentazione aggiornate su GitHub e su Claude

## Rischi e punti di attenzione

- **Ore delle richieste non fatturate.** Un accordo a consuntivo o a pacchetto che non elenca attività conta anche le ore di BF e AS non fatturati (decisione 9). H4 lo segnala nella pagina della richiesta; tocca al PM elencare le attività.
- **Molte attività da ticket.** Con tanta assistenza le pagine del progetto si allungano: il filtro di H2 le nasconde di base.
- **Modifiche a codice già consegnato.** H4 tocca piani e maturazione della Fatturazione (condizione nuova, `aggiungiAccordo`), H5 sposta `festivita()`: si ripetono le prove nel browser delle fasi precedenti.
- **Fusi orari.** Le scadenze SLA si calcolano in ora di Roma e si salvano in UTC; i test coprono il cambio dell’ora legale.
