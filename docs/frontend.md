# Frontend (Angular)

Cartella: `frontend/`

## Stack

| Componente | Versione / scelta |
|---|---|
| Angular | 22, **componenti standalone** (nessun NgModule) |
| Stato | **signals** (`signal`, `computed`, `input`, `model`, `effect`) |
| Template | nuova sintassi di controllo (`@if`, `@for`, `@let`) |
| Form | `FormsModule` (`ngModel`), template-driven |
| HTTP | `HttpClient` (`provideHttpClient`) |
| Stili | SCSS; variabili CSS globali in `src/styles.scss` |
| Build | `@angular/build` (application builder) |
| Test | Vitest (`ng test`); prove nel browser con Playwright in [`e2e/`](../e2e/README.md) |

## Struttura

```
frontend/src/
├── index.html, main.ts, styles.scss
└── app/
    ├── app.ts / app.html / app.scss   shell ToolPM: barra con sezioni, utente, "Password" ed "Esci" + <router-outlet>
    ├── app.config.ts                  provider: router (con input binding), HttpClient con interceptor 401, lettura della sessione all'avvio
    ├── app.routes.ts                  rotte di primo livello: accesso + (dietro l'accesso) home, cambio password, sezioni (lazy)
    ├── sezioni.ts                     elenco delle sezioni (menu e home)
    ├── core/                          sessione e accesso (fase 1, blocco B6)
    │   ├── sessione.service.ts        SessioneService: utente, permessi globali, login, logout, cambio password
    │   ├── accesso.ts                 interceptor401, guard accessoRichiesto, permessoRichiesto(), ruoloRichiesto()
    │   └── errori.ts                  messaggioErrore()
    ├── accesso/                       pagine Accesso e Cambia password
    ├── home/                          pagina iniziale con le schede delle sezioni
    ├── comuni/                        sezione "Anagrafiche" (modulo Comuni del backend)
    │   ├── comuni.routes.ts, comuni-layout.ts
    │   ├── comuni-api.service.ts      chiamate a /api/comuni e /api/utenti
    │   ├── modelli.ts                 tipi: progetti, attività, risorse, voci, utenti, avanzamenti
    │   ├── permessi.ts                regole sui progetti per mostrare i comandi (come il backend)
    │   ├── anagrafica-semplice.ts     clienti, centri di costo, ruoli (configurati dalla rotta)
    │   ├── progetti/                  elenco e scheda del progetto
    │   ├── risorse/                   elenco e scheda anagrafica delle risorse
    │   └── utenti/                    gestione utenti (solo amministratore)
    ├── consuntivazione/               sezione "Consuntivazione" (fase 2)
    │   ├── consuntivazione.routes.ts, consuntivazione-layout.ts
    │   ├── consuntivazione-api.service.ts  chiamate a /api/consuntivazione
    │   ├── modelli.ts                 tipi: tipologie di costo, tariffe, report (fase 4); euroOra(), tariffaValida()
    │   ├── progetti-report.ts         "Progetti: costi e avanzamento" (fase 4, E1): elenco dei progetti con stime e consuntivato
    │   ├── scheda-progetto.ts/.html/.scss  scheda costi di un progetto (fase 4, E1)
    │   ├── report-testi.ts            formati dei report: euro e giorni (punto delle migliaia), quota, mese, "calcolato il", avviso da valorizzare
    │   ├── evm-progetto.ts            indicatori EVM nella scheda del progetto (fase 4, E2): stati, spiegazione, tabella, attività
    │   ├── report-costi.ts            Report dei costi (fase 4, E4): periodo, raggruppamenti pronti o personalizzati, filtri, albero espandibile con i totali (+ spec)
    │   ├── report-pianificato.ts      Pianificato e consuntivato (fase 4, E5): risorsa × mese con il dettaglio per progetto e gli scostamenti (+ spec)
    │   ├── pulsante-scarica.ts        pulsante "Scarica" dei report (fase 4, E6): Excel o CSV con gli stessi filtri, nome del file dal backend (+ spec); da F5 anche `base`, `voci` (formati ed etichette) ed `etichetta`, usato pure dalle Offerte
    │   ├── report-schede.ts           schede dei report (Costi, Pianificato e consuntivato)
    │   ├── andamento-evm.ts           andamento nel tempo nella scheda (fase 4, E3): grafici di PV/EV/AC e SPI/CPI con le fasce delle soglie, "aggiornato al", tabella
    │   ├── grafico-linee.ts           grafico a linee in SVG su un asse: fasce, nomi a fine linea, legenda, mirino e suggerimento (+ spec delle tacche)
    │   ├── esecuzioni-andamento.ts    procedura notturna dell'andamento nella pagina Periodi (fase 4, E3): ultima esecuzione, avvisi, Esegui ora
    │   ├── evm-testi.ts               etichette e toni degli stati EVM, indici, spiegazione a parole (+ spec)
    │   ├── consuntivazione-inizio.ts  pagina iniziale: funzioni del profilo, con link a quelle già disponibili
    │   ├── mio-consuntivo.ts/.html/.scss  "Il mio consuntivo": griglia righe × giorni (vista settimana o giorno), salvataggio delle giornate cambiate, copia, proposte, invio e ritiro, avanzamento delle mie attività
    │   ├── approvazioni.ts/.html/.scss    pagina Approvazioni (fase 3): righe da lavorare per risorsa e settimana, selezione multipla, via libera, approvazione, rifiuto motivato
    │   ├── periodi.ts                 pagina Periodi (fase 3): chiusura e riapertura dei mesi per il controller
    │   ├── storico.ts                 pagina Storico delle modifiche (fase 3) per controller e PMSenior
    │   ├── cronologia-riga.ts         cronologia di una riga di consuntivo (componente)
    │   ├── storico-testi.ts           nomi di operazioni e dati (anche offerte, stime e listino della fase 5), descrizione delle modifiche (+ spec)
    │   ├── contatore-approvazioni.ts  numero di righe in attesa per il sottomenu (servizio condiviso)
    │   ├── consuntivi-risorse.ts      consuntivi di una risorsa per settimana, con tariffa e costo di ogni riga (controller, sola lettura)
    │   ├── da-valorizzare.ts          righe senza costo raggruppate per risorsa, ruolo, tipologia e motivo; ricalcolo con anteprima e conferma (controller)
    │   ├── ore.ts                     funzioni pure: lettura delle ore (8, 7,5, 7:30), date della settimana, oggi in Italia (ore.spec.ts)
    │   ├── tipologie-costo.ts         tipologie di costo (controller)
    │   ├── tariffe.ts                 tariffe standard (matrice ruolo × tipologia alla data) e personalizzate (con tariffe applicabili)
    │   └── elenco-tariffe.ts          elenco dei periodi di un ruolo o di una risorsa, con inserimento e modifica in riga
    ├── offerte/                       sezione "Offerte e preventivi" (fase 5)
    │   ├── offerte.routes.ts          rotte della sezione (sotto /offerte)
    │   ├── offerte-inizio.ts          pagina iniziale: funzioni del profilo (Offerte, Listino, Pipeline = elenco filtrato sulle aperte)
    │   ├── offerte-api.service.ts     chiamate a /api/offerte
    │   ├── modelli.ts                 tipi e funzioni di formato (€/gg, margine della giornata)
    │   ├── listino.ts                 listino di vendita: tariffe alla data per ruolo, avvisi, periodi del ruolo
    │   ├── elenco-listino.ts          periodi di un ruolo in un listino, con inserimento e modifica in riga
    │   ├── offerte-elenco.ts          elenco con filtri (stato, cliente, responsabile, tipo, periodo, testo), riquadri della pipeline, scadenze, Scarica Excel/CSV (F5); filtri anche dall'indirizzo (?stato=aperte)
    │   ├── nuova-offerta.ts           nuova offerta (testata), poi apre la pagina dell'offerta
    │   ├── offerta.ts                 pagina dell'offerta: intestazione, linguette Stima e Dati dell'offerta, menu Scarica della revisione (stima in Excel, documento Word)
    │   ├── testata-offerta.ts         campi della testata (anche per la nuova offerta), stimatori
    │   ├── stima-offerta.ts           griglia gruppi × voci con salvataggio automatico, totali, riquadro di costo, prezzo e margine
    │   ├── barra-stato.ts             stato, riepilogo (approvazione, rifiuto, invio, validità, esito) e azioni possibili con i loro moduli (F3)
    │   ├── revisioni-offerta.ts       storico delle revisioni, confronto di due revisioni, lettura di una revisione (F3)
    │   ├── confronto.ts               confronto puro di due revisioni per gruppo, ruolo e totali (con test)
    │   └── progetto-da-offerta.ts     anteprima del progetto dall'offerta vinta, da correggere e confermare (F4)
    ├── fatturazione/                  sezione "Fatturazione e SAL" (fase 6)
    │   ├── fatturazione.routes.ts     rotte della sezione (sotto /fatturazione), con il permesso vedereFatturazione
    │   ├── fatturazione-inizio.ts     pagina iniziale: funzioni del profilo, "In preparazione" fino ai blocchi G4–G6
    │   ├── da-fatturare.ts            rate da fatturare: filtri, fattura su una o più rate, storno, file (G3)
    │   ├── ricavo-maturato.ts         ricavo maturato del mese per progetto, cliente, centro di costo (G4)
    │   ├── riepilogo-fatturazione.ts  numeri della fatturazione del progetto nel mese, rendiconto (G4; piano e scheda costi)
    │   ├── sal-elenco.ts              SAL per il cliente, di tutti i progetti o di uno (G5)
    │   ├── sal-pagina.ts              un SAL: bozza, invio, esito, nuovo SAL, Word (G5)
    │   ├── previsione.ts              previsione di 24 mesi: grafico SVG a barre impilate e tabella (G6)
    │   ├── fatturazione-api.service.ts chiamate a /api/fatturazione
    │   ├── modelli.ts                 tipi e formati (date senza fuso, testo dello scostamento, controllo della fattura su più rate) (+ spec)
    │   ├── milestone-progetto.ts      sezione "Milestone di progetto" della pagina del progetto (G1)
    │   ├── piano-form.ts              modulo del piano: dalla vista al modulo (euro, date) e ai dati da salvare (+ spec)
    │   ├── piani-elenco.ts            elenco dei piani di fatturazione (G2)
    │   └── piano-progetto.ts          piano di fatturazione del progetto (G2)
    ├── richieste/                     sezione Richieste: change request, evolutive, bug fixing, assistenza (fase 7)
    │   ├── richieste.routes.ts        rotte /richieste (elenco), /richieste/nuova, /richieste/:id; i vecchi /richieste/cr, /re, /bf, /as rediretti
    │   ├── scelta-tipo.ts             pulsante "Nuova richiesta" con l'elenco dei quattro tipi (H2b)
    │   ├── tipi.ts                    i quattro tipi: sigla, prefisso del numero, nome, descrizione; tipi da ?tipo= (+ spec)
    │   ├── modelli.ts                 tipi, nomi di stati, priorità e origini, stati per tipo, dal modulo ai dati (+ spec)
    │   ├── richieste-api.service.ts   chiamate a /api/richieste
    │   ├── richieste-elenco.ts        elenco unico: filtro per tipo, contatori per stato, filtri, paginazione (H1, H2b)
    │   ├── nuova-richiesta.ts         registrazione (?tipo=, ?progetto=), progetto tra quelli registrabili (H1, H2b)
    │   ├── modulo-richiesta.ts        campi della richiesta, per registrare e modificare (H1)
    │   ├── richiesta-pagina.ts        pagina della richiesta: passaggi di stato (H2, H3), Dettaglio, Stima e preventivo (H3), Lavorazione (H2), Storico
    │   ├── richieste-progetto.ts      sezione "Richieste" della pagina del progetto (H1)
    │   └── stile.ts                   etichette di stato e priorità
    └── pianificatore/                 sezione "Pianificatore risorse allocate"
        ├── pianificatore.routes.ts    rotte della sezione (sotto /pianificatore)
        ├── pianificatore-layout.ts    sotto-menu della sezione + <router-outlet>
        ├── api.service.ts             chiamate REST a /api/pianificatore + messaggioErrore()
        ├── models.ts                  interfacce TypeScript dei dati
        ├── mesi.ts                    utilità sui mesi AAAAMM
        ├── multi-select.ts            componente tendina a selezione multipla
        ├── pianificazione/            pagina Pianificazione (griglia)
        ├── risorse/                   elenco e scheda risorsa
        └── anagrafiche/               pagina Anagrafiche + editor delle scale
```

## Rotte

Tutte le rotte, tranne `/accesso`, sono dietro la guardia `accessoRichiesto`: senza accesso portano alla pagina di accesso (con `?ritorno=` per tornare alla pagina richiesta), con una password provvisoria al cambio password.

| Percorso | Componente | Descrizione |
|---|---|---|
| `/accesso` | `Accesso` | email e password |
| `/cambia-password` | `CambiaPassword` | cambio della propria password; obbligatorio dopo una password provvisoria |
| `/` | `Home` | elenco delle sezioni di ToolPM |
| `/comuni` | `ComuniLayout` | sezione Anagrafiche; reindirizza a `/comuni/progetti` |
| `/comuni/progetti`, `/comuni/progetti/:id` (`nuovo`) | `ProgettiElenco`, `ProgettoDettaglio` | progetti; dalla fase 6 (G1) la pagina del progetto ha, sotto le attività, la sezione **Milestone di progetto** (`MilestoneProgetto`) per chi vede la fatturazione del progetto: numero, nome e descrizione, attività, data prevista, stato con ritardo o scarto della consegna; PM del progetto e PMSenior aggiungono, modificano, segnano raggiunte (con la data), annullano (con il motivo) e riportano a pianificate |
| `/comuni/risorse`, `/comuni/risorse/:id` (`nuova`) | `RisorseAnagrafica`, `RisorsaAnagraficaDettaglio` | dati anagrafici delle risorse |
| `/comuni/clienti`, `/comuni/centri-costo`, `/comuni/ruoli` | `AnagraficaSemplice` | anagrafiche semplici (configurazione in `data.definizione`) |
| `/comuni/utenti` | `Utenti` | gestione utenti, solo ruolo `admin` (`ruoloRichiesto('admin')`) |
| `/offerte` | `OfferteInizio` | Fase 5, blocco F0; chi ha `vedereOfferte`. Pagina iniziale della sezione Offerte e preventivi con le funzioni del profilo (Offerte, Listino di vendita per chi ha `vedereListino`, Pipeline che apre l'elenco con `?stato=aperte`) |
| `/fatturazione/progetti` | `PianiElenco` | Fase 6, G2; `vedereFatturazione`. Progetti di cui si vede la fatturazione: piano (nessuno, in bozza, confermato), accordi con la modalità, valore (a chi vede gli euro), rate previste, da fatturare e fatturate; ricerca e filtro sullo stato del piano |
| `/fatturazione/progetti/:id` | `PianoProgetto` | Fase 6, G2; `vedereFatturazione`. Piano di fatturazione del progetto: barra con Salva, Annulla le modifiche, Conferma il piano (solo senza modifiche non salvate e senza problemi) e i pulsanti per aggiungere un accordo A corpo, A consuntivo, Pacchetto di giornate, Canone; per accordo nome, valore, date, tariffe per ruolo (consuntivo e pacchetto), sconto e tetti (consuntivo), giornate acquistate (pacchetto), canone con periodicità e anticipata/posticipata; rate a mano con descrizione, percentuale o importo, data, condizione (a una data, via libera, legata a una milestone) e totale rispetto al valore; rate del canone generate con Togli (con il motivo) e Rimetti. Chi non vede gli euro vede tutto senza importi e senza comandi. Dalla pagina del progetto (Anagrafiche) il collegamento "Piano di fatturazione →". Dal G3 sotto lo stato di ogni rata la fattura ("Fattura FT/1 del …") o da quando è da fatturare (con via libera e storni), il pulsante **Via libera** sulle previste (PM del progetto e PMSenior, piano confermato, senza modifiche in sospeso), Togli anche sulle da fatturare e i collegamenti "Rate in Da fatturare →" e (G5) "SAL per il cliente →"; nella condizione delle rate anche "Al SAL approvato". Dal G4, con il piano confermato e senza modifiche in sospeso, il riquadro **Ricavo maturato del mese** (`RiepilogoFatturazione`): mese, valore del piano e rate per stato, per accordo avanzamento, giornate, maturato, fatturato, da emettere, anticipato, barra del consumo dei pacchetti, avvisi, e "Scarica il rendiconto" del mese per gli accordi a consuntivo |
| `/fatturazione/previsione` | `PrevisionePagina` | Fase 6, G6; `vedereFatturazione` (righe solo dei progetti di cui si vedono gli euro). Periodo (Dal, Mesi tra 6, 12, 18, 24 e 36, ← e → di un anno, "12 indietro e 12 avanti" per tornare a quello di base), raggruppamento (progetto, cliente, centro di costo) e Scarica (Excel, CSV); riquadri con fatturato e previsto nel periodo, di cui consuntivi stimati, rate senza data; grafico SVG a barre impilate, una per mese (fatturato blu, rate previste arancio, consuntivi stimati acqua; linea tra fatturato e previsto se il periodo li ha entrambi; suggerimento con le parti e il totale); tabella con una colonna per mese (in corsivo le celle con stime), fatturato, previsto, senza data e totale |
| `/fatturazione/sal` | `SalElenco` | Fase 6, G5; `vedereFatturazione`. SAL dei progetti visibili con il filtro per stato; con `?progetto=` (dal piano: "SAL per il cliente →") i SAL del progetto e, a chi lo gestisce e senza un SAL aperto, **Prepara il SAL** |
| `/fatturazione/sal/:id` | `SalPagina` | Fase 6, G5. Stato, SAL sostituito o che lo sostituisce, invio ed esito; comandi secondo i permessi: Salva, Inviato al cliente… (data), Approvato… (riferimento), Contestato… (motivo), Prepara il nuovo SAL, Togli la bozza; Scarica Word. Sezioni: data e avanzamento complessivo (con quello del progetto oggi), attività con la percentuale nel SAL e di oggi (in bozza correggibili, da togliere o aggiungere), milestone alla data del SAL (raggiunte, da raggiungere, in ritardo), a chi vede gli euro "Importi e rate" (mostra al cliente maturato e fatturato; rate "Al SAL approvato" da spuntare), note |
| `/fatturazione/maturato` | `RicavoMaturato` | Fase 6, G4; `vedereFatturazione`. Mese (al massimo il corrente) e raggruppamento (progetto con gli accordi, cliente, centro di costo); riquadro che dice se il mese è chiuso con il SAL interno salvato o calcolato ora; giornate, avanzamento, maturato, fatturato, da emettere, anticipato e avvisi (al TL senza le colonne in euro); totale; Scarica (Excel, CSV) |
| `/fatturazione/da-fatturare` | `DaFatturare` | Fase 6, G3; `vedereFatturazione`, righe solo dei progetti di cui si vedono gli euro. Rate dei piani confermati, di default da fatturare, con filtri (stato, mese, cliente, centro di costo, modalità, testo; `stato` e `testo` anche dall'indirizzo), totale e Scarica (Excel, CSV). Per riga progetto e cliente, accordo e rata, condizione, data, importo, stato con fattura, importo fatturato diverso e nota, storni, motivo; comandi secondo i permessi: Via libera, Fatturata (data, numero, importo, nota obbligatoria se l'importo cambia), Storna (motivo), Togli (motivo). Le rate da fatturare si selezionano e, se dello stesso cliente, vanno su una fattura ("Segna fatturate su una fattura") |
| `/richieste?tipo=` | `RichiesteElenco` | Fase 7, H1 e H2b; chi ha `vedereRichieste` (anche le risorse). Una sola voce di menu (decisione 2 cambiata il 22/12/2026). Filtro per tipo con pulsanti attivabili insieme (nell'indirizzo, `?tipo=bf,as`), contatori per stato dei tipi scelti (Aperte di base, cliccabili), ricerca su numero, titolo e richiedente, priorità, "Assegnate a me", tabella con la colonna Tipo e paginazione da 50; **Nuova richiesta** con l'elenco dei quattro tipi a chi può registrare su almeno un progetto. I vecchi `/richieste/cr`, `/re`, `/bf`, `/as` portano all'elenco filtrato |
| `/richieste/nuova?tipo=&progetto=` | `NuovaRichiesta` | Fase 7, H1 e H2b. Senza `tipo` chiede quale; progetto tra quelli registrabili (scelto se è uno solo o se arriva da `?progetto=`), titolo, descrizione, priorità, origine, richiedente, date, link; dopo **Registra** apre la richiesta |
| `/richieste/:id` | `RichiestaPagina` | Fase 7, H1–H3. Per le CR la linguetta **Stima e preventivo** usa la griglia di stima delle offerte (`StimaOfferta` con il salvataggio della richiesta: giornate al TL, contingenza e condizioni al PM, importi a chi li vede), mostra versione, approvazione interna, esito del cliente, versioni precedenti e **Scarica** il Word; pulsanti **Invia il preventivo**, **Approva** / **Respingi il preventivo** (PMSenior), **Approvata** / **Rifiutata dal cliente** (con riferimento o motivo), **Riapri la stima**. Tipo, numero, titolo, stato, priorità, progetto e cliente, "da chiudere" se risolta da 30 giorni; pulsanti dei passaggi possibili (**Prendi in carico** con risorse, stima e data prevista; **In attesa del cliente**, **Riprendi**, **Segna risolta**, **Riapri** e **Annulla** con il motivo, **Chiudi** al PM); linguette **Dettaglio** (lettura; **Modifica i dati** a TL, PM, PMSenior del progetto e all'autore finché è nuova), **Lavorazione** (attività del progetto, risorse, stima, data prevista, giornate consuntivate e approvate, costo a chi vede gli euro, avanzamento; **Cambia risorse e stima**) e **Storico** |
| `/fatturazione` | `FatturazioneInizio` | Fase 6, blocco G0; chi ha `vedereFatturazione` (gli altri tornano alla home). Pagina iniziale della sezione Fatturazione e SAL con le funzioni del profilo (milestone, piani, da fatturare solo a PM, PMSenior, controller e commerciali, maturato, SAL, previsione), segnate "In preparazione" finché arrivano i blocchi G4–G6; "Milestone di progetto" porta all'elenco dei progetti (G1), "Piani di fatturazione" all'elenco dei piani (G2), "Da fatturare" alla pagina delle rate (G3), "Ricavo maturato" alla pagina del maturato (G4), "SAL per il cliente" all'elenco dei SAL (G5), "Previsione" alla previsione (G6): nessuna voce è più "In preparazione" |
| `/offerte/elenco` | `OfferteElenco` | Fase 5, blocco F2; chi ha `vedereOfferte`. Offerte visibili con numero, cliente, titolo, tipo, stato (con "Scaduta" dal blocco F3), scadenza, giorni con contingenza; prezzo e margine solo dove si vedono gli euro; **Nuova offerta** a chi ha `creareOfferte`. Dal blocco F5: colonna Responsabile; filtri per stato (anche Aperte e Chiuse), cliente, responsabile, tipo, periodo (data di creazione) e testo (con attesa di 0,4 s), letti anche dall'indirizzo; **Togli i filtri**; riquadri della pipeline (numero, giorni e, a chi vede gli euro, valore per stato aperto; aperte in tutto; tasso di successo per numero e per valore); elenco delle offerte in scadenza nei prossimi 14 giorni; **Scarica** in Excel o CSV con i filtri della pagina (`PulsanteScarica` con `base="/api/offerte"`) |
| `/offerte/nuova` | `NuovaOfferta` | Fase 5, blocco F2; chi ha `creareOfferte`. Testata (titolo, cliente, tipo con spiegazione, responsabile scelto solo da un PMSenior, centro di costo, date, validità, descrizione, stimatori); alla creazione apre l'offerta |
| `/offerte/:id` | `OffertaPagina` | Fase 5, blocco F2; chi vede l'offerta (altrimenti "non trovata"). Intestazione con numero, titolo, cliente, tipo, responsabile, revisione, giorni e stato. Linguetta **Stima** (`StimaOfferta`): contingenza; gruppi con nome, giorni con contingenza, riordino ed eliminazione; voci con ruolo, giorni (mezze giornate), descrizione, riordino ed eliminazione; totali per ruolo; condizioni. Salvataggio automatico 0,8 s dopo l'ultima modifica con indicatore (Salvato, Salvataggio…, Non salvato); se un altro ha salvato nel frattempo (409) propone di ricaricare. A destra, solo per chi vede gli euro, costo, prezzo da listino, sconto, prezzo calcolato, prezzo a corpo (a corpo), prezzo, margine con avviso sotto il minimo e ruoli senza tariffa; nella tabella per ruolo costo e vendita giornalieri e importi. Gli stimatori modificano solo gruppi e voci e non vedono importi. Linguetta **Dati dell'offerta** (`TestataOfferta`): testata modificabile da responsabile e PMSenior; cliente e tipo solo in bozza. Dal blocco F3: **barra di stato** (`BarraStato`) sotto l'intestazione con stato, "Scaduta", riepilogo di approvazione, rifiuto (in rosso, con il motivo), invio con validità ed esito, e i soli pulsanti delle azioni possibili (Invia in approvazione, Approva, Respingi, Segna inviata al cliente, Nuova revisione, Vinta, Persa, Ritira) con un modulo di conferma ciascuno (nota obbligatoria all'approvazione sotto il margine minimo, motivo del rifiuto, data d'invio, motivo di perdita dai parametri); l'invio in approvazione aspetta che la stima sia salvata e mostra l'elenco dei problemi se i controlli non passano. Linguetta **Revisioni** (`RevisioniOfferta`): elenco con stato, invio, giorni, prezzo e margine; confronto di due revisioni (di partenza la precedente con la corrente) per gruppo, ruolo e totali con le righe cambiate evidenziate; "Vedi" apre una revisione in sola lettura. Uscendo dalla linguetta Stima una modifica in attesa si salva subito. Dal blocco F5 il menu **Scarica** della revisione mostrata: Stima in Excel ("solo giorni" per chi non vede gli euro) e, a chi vede gli euro su una revisione approvata, inviata o superata, Documento d'offerta (.docx) |
| `/offerte/:id/progetto` | `ProgettoDaOfferta` | Fase 5, blocco F4; responsabile o PMSenior di un'offerta vinta senza progetto (ci si arriva da sola dopo "Vinta", o da **Crea il progetto** nella barra di stato). Anteprima da correggere: codice proposto, titolo, cliente (fisso), centro di costo, PM (proposto il responsabile se è PM con una risorsa, altrimenti da scegliere), descrizione; stime manageriali (giorni con contingenza e costo stimato); il progetto nasce senza attività, che definisce il PM (dal 09/12/2026). **Crea il progetto** apre il progetto in Anagrafiche; la barra di stato dell'offerta mostra poi "Progetto CODICE" |
| `/offerte/listino?cliente=&ruolo=` | `Listino` | Fase 5, blocco F1; chi ha `vedereListino`. Scelta del listino (standard o di un cliente) e della data; per ogni ruolo la tariffa di vendita che un'offerta userebbe, con la provenienza (del cliente o standard), il costo giornaliero (tipologia ordinaria × ore del giorno) con il periodo della tariffa di costo usata e il margine della giornata a listino, visibili a tutti quelli che leggono il listino; per il controller un collegamento a Consuntivazione › Tariffe, dove si gestiscono le tariffe di costo. Avvisi per i ruoli senza tariffa di vendita o di costo. Cliccando un ruolo, i suoi periodi nel listino scelto: modificabili da PMSenior e controller, in sola lettura per commerciali e PM |
| `/consuntivazione` | `ConsuntivazioneLayout`, `ConsuntivazioneInizio` | sezione Consuntivazione: pagina iniziale con le funzioni del profilo; sottomenu per permesso (Il mio consuntivo, Approvazioni con il contatore, Tipologie, Tariffe, Consuntivi delle risorse, Da valorizzare, Periodi, Storico); fase 4: "Progetti: costi e avanzamento" (voce **Progetti**) e "Report" in preparazione per chi ha `vedereReport` |
| `/consuntivazione/progetti` | `ProgettiReport` | Fase 4, blocco E1; chi ha `vedereReport`. Elenco dei progetti visibili con filtri per stato e testo: completato, stima (definitiva, altrimenti manageriale) e consuntivato in giorni, quota della stima, euro (colonne solo se almeno un progetto li mostra; `*` se ci sono righe da valorizzare), righe in attesa. Interruttore **Includi le ore non ancora approvate** (vista provvisoria, con l'etichetta "Dati provvisori"); "Calcolato il" in fondo. Blocco E2: colonne **Tempi** e **Costi** con lo stato a oggi (SPI e CPI nel suggerimento). Blocco E4: filtri **Centro di costo** (se più di uno) e **Cliente**. Blocco E6: **Scarica** in Excel o CSV |
| `/consuntivazione/report/costi` | `ReportCosti` | Fase 4, blocco E4; chi ha `vedereReport` (voce **Report** del sottomenu). Periodo (predefinito il mese corrente; scorciatoie mese corrente, mese scorso, anno in corso), raggruppamento pronto (es. Centro di costo › Progetto › Attività) o **Personalizzato** con fino a quattro livelli, filtri per centro di costo, cliente e progetto (valori da `opzioni`), interruttore della vista. Tabella ad albero: voce con il nome del livello, ore, giorni, costo (se si vede), quota del totale con barra (sul costo, altrimenti sulle ore), righe da valorizzare (solo con gli euro); **Espandi tutto / Comprimi tutto**; dal progetto il collegamento alla scheda; riga del totale. Avvisi per righe in attesa, costo incompleto, euro nascosti perché il report comprende progetti dove si è TL. Blocco E6: **Scarica** (il report come mostrato, in Excel con un foglio di dettaglio, l'albero e un foglio per livello, o in CSV) e **Righe di dettaglio** (righe approvate e chiuse del periodo, stessi filtri di centro di costo e progetto) |
| `/consuntivazione/report/pianificato` | `ReportPianificato` | Blocco E6: **Scarica** (Excel o CSV) accanto ad Aggiorna.  Fase 4, blocco E5; chi ha `vedereReport`, scheda **Pianificato e consuntivato** dei report (`/consuntivazione/report` porta ai costi; `ReportSchede` passa dall'uno all'altro). Mesi dal/al (predefinito il mese corrente), filtri risorsa e progetto. Tabella risorsa × mese (più il totale): in ogni casella ore approvate / pianificate, scostamento in ore e percentuale, ore in attesa; colore della casella (attributo `data-scost`): entro ±10% normale, oltre ±10% o ore senza pianificato arancio, oltre ±25% rosso. Aprendo la risorsa, una riga per progetto con la percentuale di allocazione e il segno **non allocata**; riga dei totali per mese |
| `/consuntivazione/progetti/:id` | `SchedaProgetto` | Fase 4, blocco E1. Periodo (dal 1° gennaio a oggi) e interruttore della vista; avvisi per le righe in attesa e da valorizzare; stime contro consuntivato dall'inizio (giorni ed euro, con barre), per attività (stima, dall'inizio, quota, completato, nel periodo), per risorsa, ruolo e tipologia nel periodo, per mese. Al TL nessun euro. Collegamento dal dettaglio del progetto in Anagrafiche (**Costi e avanzamento →**). Fase 5, blocco F4: per un progetto nato da un'offerta, sotto le stime, "Dall'offerta OFF-… (revisione n): ricavo previsto, costo stimato, margine previsto" solo a chi vede gli euro, con il numero cliccabile per chi può aprire l'offerta (dal 09/12/2026 anche il PM del progetto, che la legge in sola lettura con la nota "Sei PM del progetto nato da questa offerta"). Blocco E6: **Scarica** nella testata (Excel con i fogli Riepilogo, Attività, Risorse, Ruoli, Tipologie, Mesi; o CSV del riepilogo) per il periodo e la vista mostrati. Blocco E2: riquadro **Tempi e costi (Earned Value)** (`EvmProgettoComponent`) con data di riferimento, stati colorati di tempi e costi, spiegazione a parole ("al ritmo attuale costerà…"), indicatori in euro (solo a chi li vede) e in giorni con la formula, avviso se l'AC in euro è incompleto, tabella delle attività con stima (EV, AC, CPI, SPI, stati). Blocco E3: riquadro **Andamento nel tempo** (`AndamentoEvmComponent`, non per i progetti In valutazione) con "Andamento aggiornato al …", eventuale avviso, grafico di PV, EV e AC (in euro a chi li vede, altrimenti in giorni) e grafico di SPI e CPI con le fasce delle soglie (`GraficoLinee`; colori blu, arancio, acqua validati, nomi a fine linea e legenda), tabella dei dati. Fase 6, G4: a chi ha `vedereFatturazione`, sotto le stime, il riquadro **Fatturazione** (`RiepilogoFatturazione`, solo se il progetto ha un piano confermato visibile) con il collegamento "Piano di fatturazione →" |
| `/consuntivazione/settimana` | `MioConsuntivo` | Il mio consuntivo: `?vista=settimana|giorno&data=AAAA-MM-GG`; solo chi ha una risorsa (`consuntivare`). Righe = progetto o attività + tipologia (predefinita sulle nuove, modificabile), colonne = giorni; giorni futuri e righe non in bozza in sola lettura; salva insieme le sole giornate cambiate (PUT multiplo con versione; 409 → "Ricarica"); copia della settimana o del giorno precedente nei giorni vuoti, senza salvare; righe proposte (dal Pianificatore e dalla settimana prima) aggiunte da sole quando il periodo è vuoto; avvisi del salvataggio; nota per cella; percentuale delle attività assegnate. Fase 3 (D1): stato di ogni cella salvata (bordo colorato, `data-stato`, legenda; titolo con la motivazione sulle respinte), riquadro delle righe respinte, **Invia la settimana / il giorno (N)** con conferma (dopo aver salvato), **Ritira l'invio (N)** sulle righe ancora inviate, contatore delle righe da inviare nei giorni passati fuori dal periodo con il collegamento alla settimana. D4: nei mesi chiusi (`GET /periodi/chiusi`) le celle non si compilano, la copia li salta e un avviso lo dice. D5: anche le celle non modificabili si selezionano (clic sulla cella); sotto la nota, **Cronologia della riga** (`CronologiaRiga`) per le righe non in bozza. Nessun importo |
| `/consuntivazione/approvazioni` | `Approvazioni` | Fase 3, blocco D3; chi ha `approvare` (TL, PM, PMSenior). Vista "Da lavorare" (TL: inviate; PM: inviate e con via libera; tutto il passato) o per stato (inviate, con via libera, approvate, respinte; ultimi due mesi se manca il "dal"); filtri nella pagina per progetto, risorsa e "solo attività non assegnate". Righe raggruppate per risorsa e settimana con il totale (ore e, per PM e PMSenior, costo con le righe da valorizzare); per riga: giorno, voce con i segni "non assegnata" e "progetto chiuso", tipologia, ore, nota, stato con via libera e rifiuto. Selezione per riga, per gruppo o di tutte; pulsanti **Via libera / Approva / Respingi (N)** con il numero di righe selezionate che ammettono l'azione; il rifiuto apre un riquadro con la motivazione obbligatoria. L'esito elenca le righe saltate con il motivo. Le proprie ore non compaiono. Nel sottomenu la voce Approvazioni porta il numero di righe in attesa (`ContatoreApprovazioni`) |
| `/consuntivazione/periodi` | `Periodi` | Fase 3, blocco D4; solo controller (`gestirePeriodi`). Un mese per riga, dal più recente, con stato (chiuso, forzato, chi e perché; riaperto con la motivazione) e righe per stato (in arancione quelle che bloccano). **Chiudi…** sul mese che si può chiudere apre l'anteprima: senza righe non approvate **Chiudi il mese**; altrimenti elenco delle righe e **Chiudi comunque** con la motivazione; un blocco d'ordine si mostra come errore. **Riapri…** sull'ultimo mese chiuso chiede la motivazione. Sotto, i progetti con righe in attesa e nessun PM. Fase 4, blocco E3: in fondo **Andamento degli indicatori** (`EsecuzioniAndamento`): dati aggiornati al, ultima esecuzione con esito, orari, chi l'ha avviata, giorni elaborati, motivo e avvisi, esecuzioni recenti, **Esegui ora** (si aggiorna da sola ogni 3 secondi mentre è in corso) |
| `/consuntivazione/storico` | `Storico` | Fase 3, blocco D5; controller e PMSenior (`consultareStorico`). Filtri per dato, operazione e periodo (ultimi 30 giorni); per voce: quando, chi, dato (con il documento leggibile), operazione, dettaglio (campi cambiati prima → dopo, numero di righe, costo prima → dopo per il ricalcolo) e motivazione |
| `/consuntivazione/consuntivi-risorse` | `ConsuntiviRisorse` | solo controller (`gestireTariffe`), sola lettura: `?risorsa=<id>&data=`; riepilogo voce + tipologia × giorni con ore, tariffe e costo, totali, dettaglio delle righe con stato, tariffa usata (personalizzata o standard), costo, nota e **Cronologia** della riga (fase 3) |
| `/consuntivazione/da-valorizzare` | `DaValorizzare` | solo controller (`gestireTariffe`): righe senza costo per gruppo con collegamento a dove si sistemano (ruolo in Anagrafiche, tariffe del ruolo o della risorsa), ricalcolo del periodo (tutte le risorse o una) con anteprima prima/dopo in euro e conferma |
| `/consuntivazione/tariffe` | `Tariffe`, `ElencoTariffe` | tariffe standard e personalizzate; `?vista=personalizzate&risorsa=<id>`; solo controller (`gestireTariffe`) |
| `/consuntivazione/tipologie` | `TipologieCosto` | tipologie di costo con modifica in riga e scelta della predefinita; solo controller (`permessoRichiesto('gestireTipologieCosto')`) |
| `/pianificatore` | `PianificatoreLayout` | sezione Pianificatore; reindirizza a `/pianificatore/pianificazione` |
| `/pianificatore/pianificazione` | `Pianificazione` | griglia risorse × mesi |
| `/pianificatore/risorse` | `RisorseElenco` | elenco con ricerca |
| `/pianificatore/risorse/nuova` | — | reindirizza a `/comuni/risorse/nuova` (le risorse nuove si creano nell'anagrafica, con l'email) |
| `/pianificatore/risorse/:id` | `RisorsaDettaglio` | skill, certificazioni e allocazioni; la propria scheda si apre da "Le mie competenze" nel sottomenu del Pianificatore (skill e certificazioni modificabili da tutti sulla propria risorsa, allocazioni no) |
| `/pianificatore/anagrafiche` | `Anagrafiche` | skill, certificazioni, scale di valutazione |
| `/pianificazione`, `/risorse[/:id]`, `/anagrafiche` | — | vecchi indirizzi: reindirizzano sotto `/pianificatore` |
| `**` | — | reindirizza alla home |

Per aggiungere una sezione: cartella `app/<sezione>/` con il proprio file di rotte, voce `loadChildren` in `app.routes.ts` e voce in `sezioni.ts`.

I componenti sono caricati in modo lazy (`loadComponent`). Con `withComponentInputBinding()` il parametro `:id` arriva al componente come `input` (`id = input.required<string>()`).

## Accesso e permessi (fase 1, blocco B6)

- **Sessione.** Il backend mette il token in un cookie httpOnly: il frontend non lo vede e non lo salva. All'avvio (`provideAppInitializer`) `SessioneService.carica()` chiama `GET /api/auth/me`; il profilo (abilitazione, ruoli, `permessi` globali, `deveCambiarePassword`) sta nel signal `utente`.
- **Scadenza.** `interceptor401` intercetta le risposte 401 delle API (tranne login e profilo): chiude la sessione e porta alla pagina di accesso, ricordando la pagina in cui si era.
- **Comandi secondo i permessi.** Le pagine mostrano o disabilitano i comandi con `sessione.puo('...')` (permessi globali) e con le funzioni di `comuni/permessi.ts` (TL e PM del progetto, PMSenior), che rispecchiano `backend/src/permessi/regole.ts`. È solo comodità: il controllo vero è sempre nel backend, e i suoi messaggi 403 vengono mostrati.

## Comunicazione con il backend

`ApiService` (`api.service.ts`) e `ComuniApiService` (`comuni/comuni-api.service.ts`) usano l'URL **relativo** `/api`:

- in sviluppo il proxy di `ng serve` (`proxy.conf.json`) inoltra a `http://localhost:3001`;
- in Docker nginx (`nginx.conf`) inoltra a `http://backend:3001`.

| Metodo | Chiamata |
|---|---|
| `risorse()`, `risorsa(id)` | `GET /api/pianificatore/risorse[/:id]` |
| `creaRisorsa(r)`, `aggiornaRisorsa(id, r)`, `eliminaRisorsa(id)` | `POST`, `PUT`, `DELETE` |
| `pianificazione(da, a, tipoSkill?, skill[])` | `GET /api/pianificatore/pianificazione` (skill ripetute come parametri multipli) |
| `skills()`, `creaSkill()`, `eliminaSkill()` | `/api/pianificatore/skills` |
| `certificazioni()`, `creaCertificazione()`, `eliminaCertificazione()` | `/api/pianificatore/certificazioni` |
| `rate()`, `creaRate()`, `aggiornaRate()`, `eliminaRate()` | `/api/pianificatore/rate` |

`messaggioErrore(err)` trasforma un errore HTTP in testo leggibile (usa il campo `message` del backend; stato 0 → "Backend non raggiungibile.").

I tipi sono in `models.ts` e rispecchiano le API: `Risorsa`, `SkillValutata`, `Allocazione`, `Skill`, `Certificazione`, `Rate`, `Pianificazione`, `CellaMese`, `AllocazioneGriglia` (allocazione + `pesato`). `TIPI_SKILL` collega i campi della risorsa ai tipi dell'anagrafica.

## Pagine

### Pianificazione (`pianificazione/`)

Griglia con una riga per risorsa e una colonna per mese.

**Filtri** (in testata):

| Filtro | Applicazione |
|---|---|
| Da / A (mese) | con **Aggiorna** (chiamata al backend) |
| Tipo skill (tendina) | con **Aggiorna**; popolata con i `skillType` dell'anagrafica (ordine: tecnico, funzionale, ambito, poi gli altri) |
| Skill (multiselezione) | con **Aggiorna**; popolata con le skill del tipo scelto, disabilitata senza tipo, azzerata al cambio di tipo; più skill = **OR** |
| Filtra per nome | immediato, lato client, su cognome e nome |

Con un filtro per skill attivo compaiono una barra con il riepilogo e il pulsante **Rimuovi filtro**, e sotto il nome di ogni risorsa le skill trovate con il livello.

**Contenuto delle celle**:

- **0 progetti**: una riga grigia `0 | 0`.
- **1 progetto**: una riga con nome del progetto, % allocata, % pesata.
- **più progetti**: prima riga **"N progetti"** con i totali del mese; i singoli progetti sono in un **accordion** chiuso, che si apre cliccando la riga del totale.

Ogni riga di progetto ha un tooltip (cliente, progetto, probabilità, pesata, importanza) e, cliccata, apre sotto la griglia il **dettaglio del mese** (tabella con tutti i campi delle allocazioni).

**Colori dei valori** (`livello()`; classi su `.valore`), applicati sia alla % allocata sia alla % pesata:

| Valore | Classe | Sfondo |
|---|---|---|
| 0 | `libero` | `#f1f3f5` (grigio) |
| > 0 e < 50 | `basso` | `#dff3fe` (azzurro chiaro) |
| = 50 | `meta` | `#a2dbfb` |
| > 50 e < 100 | `medio` | `#a2fbdb` |
| = 100 | `pieno` | `#82fb8b` |
| > 100 | `sovra` | `#ffc9c9` (rosso, grassetto) |

**Bordo del progetto** (`importanza()`; classi su `.attivita`): `oro` (`#d4af37`) se `importanzaStrategica` = imprescindibile, `argento` (`#a8a9ad`) se importante, nessuno altrimenti. Il bordo è sulla singola attività, non sul mese.

**Accordion**: lo stato è un `signal<Set<string>>` con chiavi `idRisorsa|mese`. Il pulsante nella legenda (**Mostra tutti i progetti / Chiudi tutti i progetti**) apre o chiude con un click tutti gli accordion delle risorse visibili (`celleMultiple`, `tutteEspanse`, `alternaTutti()`).

La riga di un progetto è definita una sola volta come `<ng-template #riga>` e riusata con `NgTemplateOutlet`.

### Risorse (`risorse/`)

- **`RisorseElenco`**: tabella con nome, skill tecniche, skill funzionali/ambito e numero di mesi pianificati (esclusi i segnaposto); ricerca immediata per nome o skill; "Nuova risorsa" (PM e PMSenior) apre la scheda anagrafica in `/comuni/risorse/nuova`.
- **`RisorsaDettaglio`**: tre gruppi di skill (nome + livello) e tabella delle allocazioni (mese, progetto, cliente, %, probabilità, importanza, competenze). Nome e cognome si mostrano soltanto: si modificano in "Dati anagrafici".
  - Il **progetto si sceglie da un elenco** (`/api/comuni/progetti`, "codice — titolo", con "(chiuso)" per i progetti chiusi); "— mese libero —" lascia la riga senza progetto. Il **cliente** si ricava dal progetto e si mostra soltanto.
  - Skill e scale usano `<datalist>`: suggeriscono i valori delle anagrafiche ma accettano testo libero.
  - **Permessi.** PM e PMSenior modificano tutto. Il TL vede nell'elenco solo i propri progetti, può aggiungere righe sui suoi progetti e modificare quelle; le righe su progetti altrui sono bloccate (in grigio). Le skill il TL le modifica solo se la risorsa lavora su un suo progetto. Gli altri vedono la scheda in sola lettura.
  - "Aggiungi allocazione" copia mese e progetto dell'ultima riga modificabile.
  - Al salvataggio le skill senza nome vengono scartate, le allocazioni ordinate per mese e inviate con il solo `progettoId` (senza i campi ricavati); PUT `/api/pianificatore/risorse/:id`.

### Anagrafiche del Pianificatore (`anagrafiche/`)

Il catalogo lo modificano PM e PMSenior; per gli altri la pagina è in sola lettura (un `fieldset` disabilitato blocca tutti i comandi).

- **Skill**: elenco raggruppato per tipo, aggiunta (nome + tipo) ed eliminazione.
- **Certificazioni**: elenco, aggiunta (nome + tipo) ed eliminazione.
- **Scale di valutazione**: un componente **`ScalaEditor`** per scala. Permette di rinominare, riordinare (↑ ↓), aggiungere e rimuovere valori; le modifiche restano in bozza (riquadro giallo) finché non si preme **Salva** o **Annulla**. "Nuova scala" crea una scala vuota con nome. Gli errori del backend (nome duplicato, valori ripetuti) sono mostrati nel riquadro.

### Sezione Anagrafiche (`comuni/`)

- **Progetti** (`ProgettiElenco`): codice, titolo, cliente, centro di costo, stato, completamento, PM e TL; filtri per stato, testo e "solo quelli che gestisco" (`?gestibili=true`); "Nuovo progetto" per chi ha `creareProgetto`.
- **Scheda progetto** (`ProgettoDettaglio`), a blocchi:
  - *Dati*: titolo, cliente (anche "progetto interno"), centro di costo, date, descrizione, stime in giorni e, per chi le vede, in euro (convertite da/in centesimi); il codice si sceglie solo alla creazione.
  - *Stato e completamento*: pulsanti dei soli passaggi ammessi e consentiti (Avvia, Chiudi, Riapri per PM e PMSenior); percentuale del progetto.
  - *Approvatori*: modificabili dal PM del progetto e dai PMSenior.
  - *Attività*: aggiunta, modifica (descrizione, stato, stima), risorse assegnate (elenco con caselle), percentuale (anche per le risorse assegnate).
  - *Storico del completamento*: i cambi di percentuale del progetto e delle attività.
- **Risorse** (`RisorseAnagrafica`, `RisorsaAnagraficaDettaglio`): email (o "da completare"), cellulare, ruolo attuale, ore al giorno, uscita; scheda con i dati della persona e lo storico dei ruoli. Modifica: PM e PMSenior.
- **Clienti, centri di costo, ruoli** (`AnagraficaSemplice`): elenco con aggiunta e modifica in riga, filtro "solo attivi". Il codice non cambia; le voci si disattivano invece di cancellarle. Modifica: PMSenior (clienti, centri di costo), amministratore (ruoli).
- **Utenti** (`Utenti`, solo amministratore): creazione con password provvisoria generata (proposta email e nome dalla risorsa scelta), modifica di email, nome, risorsa, abilitazione, ruoli (risorsa, controller, admin, commerciale dalla fase 5) e stato attivo, nuova password provvisoria. La password provvisoria si mostra una sola volta, da comunicare alla persona.

## Componenti riutilizzabili

### `MultiSelect` (`multi-select.ts`)

Tendina con caselle di spunta.

```html
<app-multi-select [opzioni]="elenco" [(selezionate)]="scelte" [disabilitata]="false" vuota="Qualsiasi" />
```

| Input/model | Tipo | Descrizione |
|---|---|---|
| `opzioni` | `string[]` | voci disponibili |
| `selezionate` | `model<string[]>` | voci scelte (two-way binding) |
| `disabilitata` | `boolean` | disabilita il pulsante |
| `vuota` | `string` | testo quando non c'è selezione (default "Qualsiasi") |

Comandi "Tutte" / "Nessuna"; si chiude con click esterno o Esc; il riepilogo mostra fino a due voci, poi "N selezionate".

### `ScalaEditor` (`anagrafiche/scala-editor.ts`)

Input `scala: Rate` (senza `_id` = scala nuova), output `salvata` (emesso dopo salvataggio, eliminazione o annullamento di una scala nuova). Si riallinea ai dati salvati ogni volta che cambia l'input (`effect`).

## Utilità sui mesi (`mesi.ts`)

`meseCorrente()`, `aggiungiMesi(mese, n)`, `etichettaMese("202701") → "gen 2027"`, `aInputMese`/`daInputMese` per convertire tra `AAAAMM` e il formato `AAAA-MM` degli `<input type="month">`.

## Stile

Variabili in `styles.scss`: `--sfondo`, `--testo`, `--testo-tenue`, `--bordo`, `--accento` (#1c7ed6), `--pericolo`. Classi globali: `.primario`, `.pericolo`, `.errore`, `.etichetta`, e dal blocco B6 `.testata`, `.azioni`, `.ok`, `.nota`, `table.elenco`, `.modulo` (griglia dei form), `section.blocco`, `.stato` (In valutazione, In corso, Chiuso), `.barra-percentuale`. Ogni componente ha il proprio SCSS incapsulato.

## Sviluppo

```bash
cd frontend
npm install
npm start          # ng serve su http://localhost:4201/toolpm (richiede il backend su :3001)
npm run build      # build di produzione in dist/frontend/browser
npm test           # test Vitest
```

I test coprono la barra con e senza accesso, la guardia e l'interceptor 401, i messaggi d'errore e le regole sui progetti di `comuni/permessi.ts`. Il percorso completo (accesso, progetti, Pianificatore, profili TL e risorsa semplice, password provvisoria) è stato provato nel browser contro backend e MongoDB veri.

## Docker

`frontend/Dockerfile` (multi-stage):

1. **build** su `node:22-alpine`: `npm ci`, `ng build --configuration production`;
2. **esecuzione** su `nginx:1.27-alpine`: copia `dist/frontend/browser` in `/usr/share/nginx/html/toolpm` e `nginx.conf`.

`nginx.conf`:

- `location /api/` → `proxy_pass http://backend:3001`;
- `location = /` → redirect a `/toolpm/`; `location = /toolpm` → redirect a `/toolpm/`;
- `location /toolpm/` → `try_files $uri $uri/ /toolpm/index.html` (necessario perché le rotte Angular funzionino anche ricaricando la pagina).

### Percorso di pubblicazione `/toolpm/`

L'app risponde su `http://localhost:4201/toolpm`. Il percorso è definito da `baseHref: "/toolpm/"` in `angular.json`
(vale sia per `ng build` sia per `ng serve`) e va tenuto allineato con `nginx.conf` e con la cartella di destinazione nel `Dockerfile`.
I `routerLink` assoluti del codice (es. `/pianificatore/risorse`) sono relativi al base href, quindi non contengono `/toolpm`.
Le API restano su `/api/...` (indirizzo assoluto, non influenzato dal base href).
