# Documentazione tecnica — ToolPM

Tool di project management organizzato in sezioni: il **Pianificatore risorse allocate**
(frontend `/toolpm/pianificatore`, API `/api/pianificatore`), allocazione delle risorse (persone) sui progetti mese per mese
tenendo conto di skill, importanza strategica e probabilità di allocazione, la **Consuntivazione** (frontend `/toolpm/consuntivazione`, API `/api/consuntivazione`), ore lavorate delle risorse con tipologie di costo, tariffe e costo del personale per progetto, invio, approvazione e chiusura dei mesi, e le **Anagrafiche** comuni
(frontend `/toolpm/comuni`, API `/api/comuni`): progetti con attività e approvatori, risorse, clienti, centri di costo, ruoli, utenti.
Si accede con email e password; i permessi dipendono dal profilo (TL, PM, PMSenior) e dai ruoli (risorsa, controller, admin).

| Documento | Contenuto |
|---|---|
| [architettura.md](architettura.md) | Visione d'insieme, componenti, flussi, deploy con Docker, convenzioni del repository |
| [frontend.md](frontend.md) | Applicazione Angular: struttura, accesso e permessi, pagine del Pianificatore e delle Anagrafiche, servizi, stile, build e test |
| [backend.md](backend.md) | API NestJS: infrastruttura, autenticazione, permessi, modulo Comuni, Pianificatore, endpoint, errori, Swagger, configurazione, test |
| [database.md](database.md) | MongoDB: collection, schema dei documenti, validatori, tracciamento, migrazioni, regole sui dati, indici, import dei dati |
| [analisi-pianificatore.md](analisi-pianificatore.md) | Sezione Pianificatore risorse allocate: analisi funzionale (requisiti, calcolo della percentuale pesata, regole, limiti attuali) e analisi tecnica di sintesi con le evoluzioni previste |
| [analisi-consuntivazione.md](analisi-consuntivazione.md) | Sezione Consuntivazione (fasi 2 e 3 realizzate; report ed EVM nella fase 4): analisi funzionale e tecnica, progetti (stati, stime, percentuale di completamento) e attività, indicatori EVM di tempi e costi, profili di approvazione TL, PM e PMSenior, integrazioni con altri sistemi tramite script di estrazione, modello dei dati su MongoDB |
| [consuntivazione.md](consuntivazione.md) | Guida d'uso della Consuntivazione: il mio consuntivo e l'invio delle ore, le mie competenze, approvazione delle ore e preparazione dei progetti per TL e PM, tipologie, tariffe, consuntivi delle risorse, righe da valorizzare e ricalcolo, chiusura dei mesi e storico per il controller, domande frequenti |
| [analisi-offerte.md](analisi-offerte.md) | Sezione Offerte e preventivi (fase 5 realizzata): tipi di offerta, stima per ruolo, costo, prezzo e margine, listino di vendita, revisioni, approvazione, esito, progetto dall'offerta vinta, pipeline, esportazioni, riservatezza degli euro, modello dei dati |
| [analisi-fatturazione.md](analisi-fatturazione.md) | Sezione Fatturazione e SAL (fase 6 realizzata; analisi confermata il 09/12/2026): milestone di progetto separate dalle rate; piani di fatturazione a corpo, consuntivo, pacchetto e canone; rate e loro ciclo; ricavo maturato e SAL; previsione; quindici decisioni confermate |
| [analisi-richieste.md](analisi-richieste.md) | Sezione Richieste evolutive (fase 7, analisi del 21/12/2026, analisi definitiva, quindici decisioni confermate): quattro sezioni con numerazione propria: change request (CR) con stima e preventivo, richieste evolutive (RE), bug fixing in garanzia (BF), assistenza con SLA (AS); ogni richiesta diventa un'attività del progetto; fatturazione a preventivo, consuntivo, pacchetto o non fatturata |
| [fatturazione.md](fatturazione.md) | Guida d'uso della Fatturazione e SAL: chi fa cosa, milestone di progetto, piano di fatturazione e condizioni delle rate, Da fatturare, chiusura del mese, ricavo maturato, SAL per il cliente, previsione, esportazioni, storico, domande frequenti |
| [offerte.md](offerte.md) | Guida d'uso delle Offerte e preventivi: chi fa cosa, listino di vendita, nuova offerta e stima, approvazione, invio ed esito, progetto dall'offerta vinta, elenco e pipeline, esportazioni, storico, domande frequenti |
| [piano-fase1.md](piano-fase1.md) | Piano della fase 1 (fondamenta): autenticazione e profili, modulo Comuni, permessi, adattamento del Pianificatore, migrazione dei dati, criteri di completamento e rischi |
| [piano-fase2.md](piano-fase2.md) | Piano della fase 2 (consuntivazione): tipologie di costo, tariffe standard e personalizzate, consuntivo giornaliero e settimanale, calcolo dei costi, righe da valorizzare e ricalcolo; confermato e completato il 20/11/2026 |
| [piano-fase3.md](piano-fase3.md) | Piano della fase 3 (controllo): invio delle ore, approvazione TL e PM, rifiuto motivato, chiusura dei periodi, storico delle modifiche; confermato il 23/11/2026 e completato il 24/11/2026 |
| [piano-fase4.md](piano-fase4.md) | Piano della fase 4 (report): scheda costi del progetto, indicatori EVM con stato di tempi e costi e andamento, report per centro di costo, pianificato contro consuntivato, esportazioni Excel e CSV, due viste (dati approvati e provvisori); confermato il 25/11/2026 |
| [piano-fase5.md](piano-fase5.md) | Piano della fase 5 (offerte e preventivi): blocchi F0–F6 dal listino alla pipeline e alle esportazioni; confermato il 26/11/2026 e completato il 09/12/2026 |
| [piano-fase6.md](piano-fase6.md) | Piano della fase 6 (fatturazione e SAL): blocchi G0–G7 dalle milestone di progetto al piano di fatturazione, alle rate, al maturato, al SAL e alla previsione; confermato il 09/12/2026 e completato il 18/12/2026 |
| [piano-fase7.md](piano-fase7.md) | Piano della fase 7 (richieste evolutive): blocchi H0–H8 dalle fondamenta alla registrazione, al ciclo di vita con le attività, alla stima delle CR, alla fatturazione, agli SLA, alle notifiche e ai report; confermato il 21/12/2026 |
| [mongodb-replica-set.md](mongodb-replica-set.md) | Passaggio di MongoDB a replica set a un nodo (fase 1, blocco B0): backup, nuovo container, inizializzazione, stringa di connessione, verifica |
| [migrazione-dati.md](migrazione-dati.md) | Migrazione dei dati del Pianificatore verso le anagrafiche comuni (fase 1, blocco B7): esportazione dei CSV, come compilarli, importazione in prova e definitiva, verifica |

## In breve

```
Browser ──► frontend (Angular, nginx :4201) ──/api──► backend (NestJS :3001) ──► MongoDB :27017 (db "toolpm")
```

- **Frontend**: Angular 22, componenti standalone, signals. In Docker è servito da nginx, che inoltra `/api` al backend.
- **Backend**: NestJS 12 su Node.js 22, Mongoose 9, documentazione OpenAPI/Swagger su `/api/docs`.
- **Database**: MongoDB, database `toolpm`: collection del Pianificatore, comuni a tutte le sezioni e della Consuntivazione (`tipologie_costo`, `tariffe_standard`, `tariffe_personalizzate`, `consuntivi`, `periodi`, `audit_log`); elenco completo in [database.md](database.md).
- **Prove nel browser**: script Playwright in [`e2e/`](../e2e/README.md) su un database di prova separato.
  Tutto ToolPM usa solo MongoDB; le integrazioni con sistemi che usano database relazionali passano da script di estrazione e trasformazione (vedi [analisi-consuntivazione.md](analisi-consuntivazione.md)).

## Indirizzi utili (avvio con Docker Desktop)

| Cosa | URL |
|---|---|
| Applicazione | http://localhost:4201/toolpm |
| Swagger UI | http://localhost:3001/api/docs |
| Specifica OpenAPI (JSON) | http://localhost:3001/api/docs-json |
| Stato del backend | http://localhost:3001/api/health |

Per l'installazione e l'avvio vedi il [README principale](../README.md).
