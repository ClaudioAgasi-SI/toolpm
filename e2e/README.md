# Prove nel browser (Playwright)

Prove automatiche dei percorsi principali, eseguite in Chrome con Playwright per Python. Lavorano su un database di prova
separato (`toolpm_e2e`), che lo script di preparazione cancella e ricrea ogni volta: non toccano mai il database `toolpm`.

| Prova | Cosa controlla |
|---|---|
| `consuntivazione.py` | Consuntivazione (fase 2): il controller crea una tipologia e sposta la predefinita, inserisce le tariffe standard del ruolo (con il rifiuto di un periodo sovrapposto) e una personalizzata; rita compila la settimana scorsa con le righe proposte, un'attività assegnata, uno straordinario e una nota, salva e non vede importi; copia della settimana; luca, senza ruolo, salva ore che restano da valorizzare; il controller controlla costi e totali in "Consuntivi delle risorse", vede luca tra le righe da valorizzare, corregge una tariffa e applica il ricalcolo con anteprima |
| `offerte.py` | Offerte (fase 5): cora (commerciale) crea un'offerta a corpo per PORT con tito stimatore, inserisce dalla pagina la stima "Portale ordini" dell'analisi e ritrova costo 18.867,20 €, listino 32.274,00 €, prezzo scontato 30.660,30 € e margine 38,5%, poi il prezzo a corpo 30.000 € con margine 11.132,80 € (37,1%); tito (TL) cambia i giorni del collaudo senza vedere euro né in pagina né nelle risposte delle API; pina (PM non coinvolto) non trova l'offerta; sara (PMSenior) vede il costo aggiornato. Poi il ciclo di vita (F3) dalla barra di stato: cora invia in approvazione, sara respinge con il motivo, cora reinvia e sara approva, cora segna inviata, crea la revisione 2 con il collaudo a 12 giorni e ne controlla il confronto (+2,2 gg), la manda di nuovo fino all'invio e la segna persa per prezzo. Infine (F4) una seconda offerta "Portale ordini", preparata dalle API, è segnata vinta dalla pagina: l'anteprima propone codice e 77 gg e 18.867,20 € di stima manageriale; scelti centro di costo e PM (pina), il progetto nasce senza attività, un secondo tentativo riceve 409 e la scheda costi di pina mostra l'offerta con ricavo 30.000,00 € e margine 11.132,80 € (37,1%); pina, PM del progetto, apre l'offerta e la legge senza poterla modificare. Poi le esportazioni (F5): cora filtra l'elenco sulle offerte chiuse (2 righe, tasso di successo 50,0%, 1 vinte su 2) e sul testo "fase 2", scarica l'Excel dell'elenco (prezzo 30.000), l'Excel della stima con importi e il documento Word senza costi né margini; tito (TL) scarica il CSV dell'elenco e l'Excel della stima senza alcun importo e non ha la voce del Word. Infine (F6) la voce Pipeline della pagina iniziale apre l'elenco filtrato sulle aperte e carlo (controller) trova nello Storico le offerte e le loro stime col numero, l'offerta vinta e il progetto creato. Vuole anche `node scripts/e2e-offerte.mjs` dopo la preparazione |
| `fatturazione.py` | Fatturazione e SAL (fase 6). G1: pina (PM di ALFA) aggiunge nella pagina del progetto ALFA una milestone già scaduta ("in ritardo di 5 giorni") e una futura con le attività, modifica la seconda, segna la prima raggiunta oggi ("5 giorni dopo la data prevista"), annulla la seconda con il motivo e la riporta a pianificata; tito (TL di ALFA) le legge senza comandi; luca (risorsa) non vede la sezione; carlo (controller) le trova nello Storico come "ALFA · M1 Rilascio 1". G2: dalla pagina del progetto pina apre il piano di fatturazione di ALFA, aggiunge un accordo a corpo da 30.000 € con tre rate (30% e 40% a una data, 30% legata alla milestone "Collaudo finale"), vede quanto manca finché le rate non fanno il valore, aggiunge un canone mensile da 1.500 € dal mese prossimo, salva, conferma e toglie l'ultima rata del canone con il motivo; tito (TL) vede il piano senza importi né campi modificabili; luca non entra; carlo (controller) vede ALFA confermato da 30.000,00 € nell'elenco dei piani e "Piano confermato" nello Storico. G3: pina dà il via libera alla prima rata e segna raggiunta la milestone del collaudo (la terza rata diventa da fatturare); carlo in **Da fatturare** mette le due rate (18.000,00 €) sulla fattura FT/E2E/1, storna quella della terza rata, la rifattura come FT/E2E/2 per 8.000 € con la nota (senza nota il pulsante resta spento) e scarica il CSV; tito (TL) non vede rate; nello Storico "Rata da fatturare", "Rata fatturata", "Fattura stornata". G4 (vuole anche `node scripts/e2e-fatturazione.mjs` dopo la preparazione: 12 giornate SVS approvate su ALFA nel mese scorso e avanzamento al 30%): pina aggiunge al piano un accordo a consuntivo a 400 € al giorno; carlo chiude il mese scorso (via API) e trova in Da fatturare la rata del consuntivo da 4.800,00 €, poi in **Ricavo maturato** il SAL interno salvato (consuntivo 4.800 €, a corpo 9.000 € al 30%, totale 13.800,00 €) per progetto e per cliente e ne scarica il CSV; pina scarica dal piano il rendiconto del mese in CSV; la scheda costi di ALFA mostra il riquadro Fatturazione; tito vede il maturato senza euro. G5: pina aggiunge al piano l'accordo "Estensione" con una rata "Al SAL approvato", prepara il SAL n. 1 di ALFA (SVI al 40%, complessivo 35%, importi, rata da sbloccare), scarica il Word (controllato: niente costi né margini), lo invia; il cliente lo contesta; pina prepara il SAL n. 2 che lo sostituisce (la rata resta scelta), lo invia e ne registra l'approvazione; carlo trova la rata "SAL approvato" da 5.000,00 € in Da fatturare e i due SAL nell'elenco; tito apre il SAL senza importi. G6: carlo apre la **Previsione**: 24 barre, il suggerimento del mese in corso, lo stesso previsto nel riepilogo, nel totale della tabella (per progetto e per cliente) e nel CSV; poi 36 mesi dal mese in corso (36 barre, solo previsto) e di nuovo il periodo di base; tito vede la tabella vuota |
| `richieste.py` | Richieste (fase 7). H1 e H2b: rita (assegnata a un'attività di ALFA) apre Richieste dal menu (una sola voce), sceglie Bug fixing da "Nuova richiesta" e registra un BF su ALFA (progetto già scelto) con richiedente, data desiderata e link, lo ritrova come BF-AAAA-0001 e ne corregge la descrizione (Storico con due voci); luca, senza progetti, non ha "Nuova richiesta"; pina (PM di ALFA) vede il BF con il contatore "Nuova 1", lo cerca per richiedente, ne alza la priorità a bloccante e lo trova nello storico della pagina; dalla pagina del progetto ALFA registra una change request (CR-AAAA-0001); il vecchio indirizzo /richieste/bf porta all'elenco filtrato sui BF; tito (TL) vede le due richieste nell'elenco unico e filtra per tipo (solo CR, CR + BF, solo RE); carlo (controller) le trova nello Storico come "numero · titolo". H2: tito prende in carico il BF assegnandolo a rita con 1,5 giornate: nasce l'attività del progetto (linguetta Lavorazione), rita la trova nel Mio consuntivo; nella pagina di ALFA l'attività compare solo con "Mostra anche le attività nate dalle richieste" e non si modifica da lì; tito risolve ma non chiude; pina riapre (motivo obbligatorio), tito risolve e pina chiude (attività chiusa, storico dei passaggi); pina avvia la stima della CR; un ticket di assistenza su ALFA è preso in carico, messo in attesa del cliente, ripreso e annullato con il motivo. H3 (con i dati di `backend/scripts/e2e-offerte.mjs`): tito stima la CR in giornate senza vedere importi; pina vede costo 1.120,00 €, prezzo 1.920,00 €, margine 41,7%, manda il preventivo e scarica il Word (prezzo e condizioni, nessun costo), registra l'approvazione del cliente e prende in carico la CR con la stima di 4 giornate. Si prepara con `e2e-prepara.mjs` e poi `e2e-offerte.mjs` |
| `report.py` | Report (fase 4): il controller lancia **Esegui ora** e trova l'andamento calcolato fino a ieri; pina (PM) vede nell'elenco gli stati di tempi e costi di ALFA, apre la scheda con indicatori EVM, spiegazione e i due grafici dell'andamento e scarica l'Excel (fogli e totali controllati); tito (TL) vede scheda e report dei costi senza euro e scarica un CSV senza costi; il controller controlla il report per centro di costo › progetto › attività (totali e righe in attesa), scarica le righe di dettaglio in CSV e vede nel pianificato le ore di rita su ALFA come non allocate. Vuole anche `node scripts/e2e-report.mjs` dopo la preparazione e il backend con `EVM_RECUPERO_ALL_AVVIO=false`; serve `pip install openpyxl` |
| `controllo.py` | Controllo (fase 3): rita compila e salva la settimana scorsa, la invia (celle in sola lettura e colorate), aggiunge una riga accanto a quelle inviate, ritira l'invio e invia di nuovo; tito (TL) vede le righe senza costi e dà il via libera alla settimana; pina (PM) vede via libera e costi, respinge lo straordinario con la motivazione e approva il resto; rita vede il rifiuto, corregge e reinvia; pina approva la riga, che riparte senza via libera; contatore del sottomenu; carlo chiude il mese (tutte le righe approvate), rita lo trova chiuso e non modifica né invia, carlo lo riapre con la motivazione; carlo trova nello Storico riaperture e la correzione di rita; rita apre la cronologia della riga respinta e corretta, senza importi |

## Requisiti

- MongoDB raggiungibile come replica set (quello di Docker Desktop va bene) e Node.js 22.
- Python 3 con Playwright: `pip install playwright` e Chrome installato (oppure `python -m playwright install chromium` e `CHROME` vuoto nello script).

## Esecuzione

Da tre terminali, nella cartella del repository (comandi per PowerShell; in bash usa `export VAR=...`).

1. Prepara il database di prova e avvia il backend su di esso:

   ```powershell
   cd backend
   $env:MONGODB_URI = "mongodb://localhost:27017/toolpm_e2e?replicaSet=rs0&directConnection=true"
   node scripts/e2e-prepara.mjs
   npm run build
   $env:JWT_SECRET = "e2e"; $env:PORT = "3001"; node dist/main
   ```

   Lo script rifiuta di partire se il nome del database non finisce con `_e2e`. Ferma prima il backend di Docker
   (`docker compose stop backend frontend`) per liberare le porte 3001 e 4201.

2. Avvia il frontend: `cd frontend; npx ng serve --port 4201`.

3. Lancia la prova: `python e2e/consuntivazione.py`, `python e2e/controllo.py`, `python e2e/report.py`, `python e2e/offerte.py`, `python e2e/fatturazione.py` oppure `python e2e/richieste.py`. Variabili facoltative: `BASE` (default `http://localhost:4201/toolpm`),
   `CHROME` (percorso di Chrome), `SCREENSHOT` (cartella delle catture, default `/tmp`).

Per ripetere la prova rilancia prima `node scripts/e2e-prepara.mjs`: la prova si aspetta un database appena preparato.

Per `report.py`, dopo la preparazione aggiungi le ore approvate dei report e avvia il backend senza il recupero dell'andamento all'avvio:

```powershell
node scripts/e2e-prepara.mjs
node scripts/e2e-report.mjs
$env:EVM_RECUPERO_ALL_AVVIO = "false"; $env:FATTURAZIONE_ALL_AVVIO = "false"; $env:JWT_SECRET = "e2e"; $env:PORT = "3001"; node dist/main
```

Per `fatturazione.py`, dopo la preparazione aggiungi le ore approvate del mese scorso (al posto di `e2e-report.mjs`):

```powershell
node scripts/e2e-prepara.mjs
node scripts/e2e-fatturazione.mjs
$env:EVM_RECUPERO_ALL_AVVIO = "false"; $env:FATTURAZIONE_ALL_AVVIO = "false"; $env:JWT_SECRET = "e2e"; $env:PORT = "3001"; node dist/main
```

Per `offerte.py`, dopo la preparazione aggiungi cliente, ruoli con tariffe e utenti delle offerte:

```powershell
node scripts/e2e-prepara.mjs
node scripts/e2e-offerte.mjs
```

## Dati preparati

Utenti con password `Password-e2e-1`: `carlo@prova.it` (risorsa e controller), `rita@prova.it` (ruolo SVS dal primo gennaio
dell'anno scorso), `luca@prova.it` (senza ruolo), `pina@prova.it` (abilitazione PM, PM di ALFA e BETA), `tito@prova.it` (abilitazione TL, TL di ALFA).
Progetti: ALFA (attività SVI assegnata a rita, TEST non assegnata), BETA (rita e luca allocati al 50% nel Pianificatore), GAMMA (chiuso).
Le prove lavorano sulla settimana scorsa e ognuna si aspetta un database appena preparato. `e2e-report.mjs` aggiunge, da 60 a 14 giorni fa nei giorni feriali, 8 ore al giorno di rita su ALFA › SVI (40 €/h) e 4 ore di tito su ALFA (50 €/h) approvate da pina, le ultime due giornate di rita ancora inviate, e lo storico della percentuale di ALFA (10% e poi 25%). `e2e-fatturazione.mjs` (per `fatturazione.py`) aggiunge nel mese scorso 8 ore al giorno di rita su ALFA › SVI nei primi 10 giorni feriali e 4 ore di tito su ALFA › TEST nei primi 4, approvate da pina, e l'avanzamento di ALFA al 30% dal 15 del mese. `e2e-offerte.mjs` aggiunge il cliente PORT senza listino proprio, i ruoli P-PM, P-AN, P-SS, P-SJ e P-TE con le tariffe dell'esempio dell'analisi (costo ordinario e listino standard dal 2020) e gli utenti `cora@prova.it` (commerciale) e `sara@prova.it` (PMSenior).
