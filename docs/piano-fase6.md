# ToolPM — Piano della fase 6: Fatturazione e SAL

09/12/2026 · confermato con le cinque scelte tecniche. **Fase completata il 18/12/2026**: tutti i blocchi fatti, tutti i criteri soddisfatti. Documento su Claude: <https://claude.ai/artifact/QqWnW3Vid5uajE8i2zbJEm> (questa è la copia nel repository).

Piano di lavoro per la sezione **Fatturazione e SAL**, come descritta in [analisi-fatturazione.md](analisi-fatturazione.md) con le quindici decisioni confermate il 09/12/2026. Si lavora come nelle fasi precedenti: un blocco alla volta, prova sul PC e ok prima del successivo.

## Avanzamento

| Blocco | Stato | Note |
| --- | --- | --- |
| G0 — Preparazione | Fatto | Migrazione `012-fatturazione` (5 collection con validatori e indici, parametro `fatturazione` con validatore), permesso globale `vedereFatturazione` e regole per progetto (`vedeFatturazioneProgetto`, `vedeEuroFatturazione`, `gestisceFatturazione`, `gestisceMilestone`, `segnaFatturato`, `annullaRata`, `correggePianoConfermato`) con test, modulo `/api/fatturazione` vuoto, sezione **Fatturazione e SAL** nel menu con la pagina iniziale (chi non ha il permesso torna alla home). Test: 353 backend, 32 frontend. Sul PC: migrazione 012. |
| G1 — Milestone di progetto | Fatto | Regole pure con test (`milestone.ts`), `AccessoFatturazioneService` (progetto e permessi, clienti del commerciale), API sotto `/api/fatturazione` (elenco, nuova, modifica con versione, raggiunta, annulla, ripristina), storico con etichetta "CODICE · M1 Nome". Sezione **Milestone di progetto** nella pagina del progetto (Anagrafiche › Progetti, sotto le attività: la pagina non ha linguette), con ritardo e scarto della consegna. Nuova prova nel browser `e2e/fatturazione.py`. Test: 362 backend, 34 frontend. Nessuna migrazione |
| G2 — Piano di fatturazione | Fatto | Regole pure con test (`piano.ts`: dati, importi delle rate con la differenza di arrotondamento sull'ultima, controlli per la conferma, periodi e allineamento dei canoni, accordo dall'offerta), schemi, servizio e API (elenco dei piani, piano del progetto, salvataggio con versione, conferma, rate tolte e rimesse). Le rate a mano si legano a una data, a un via libera o a una milestone; quelle dei canoni si generano 12 mesi avanti e si tolgono una per una o con la data di fine. Il progetto creato dall'offerta vinta nasce con la bozza del piano. Pagine: elenco dei piani e piano del progetto (collegamento dalla pagina del progetto); il TL vede tutto senza importi. Test: 382 backend, 37 frontend; prova nel browser estesa. Nessuna migrazione |
| G3 — Rate: ciclo e Da fatturare | Fatto | Regole pure con test (`ciclo-rate.ts`: riferimenti della fattura, importo diverso solo con nota, più rate su una fattura, maturazione per data, filtri, azioni per stato, file). Le rate dei piani confermati diventano da fatturare da sole: a data e dei canoni con il lavoro notturno delle 2:30 (e all'avvio, che rigenera anche i canoni), alla conferma o correzione del piano, quando la milestone legata è raggiunta; oppure con il via libera del PM. Fatturata con data (mai futura), numero, importo e nota, anche più rate dello stesso cliente su una fattura (tutte o nessuna); storno che riporta a da fatturare; rate da fatturare tolte con il motivo. Pagina **Da fatturare** con filtri, selezione multipla, Excel e CSV; nel piano la fattura e il via libera. Una milestone con rate legate non si annulla, e con rate già fatturate non torna pianificata. Test: 400 backend, 38 frontend; prova nel browser estesa. Nessuna migrazione |
| G4 — Consuntivo mensile e ricavo maturato | Fatto | Regole pure con test (`maturato.ts`: avanzamento alla data dallo storico, tariffa del ruolo dall'accordo o dal listino meno lo sconto, dettaglio per ruolo, maturato a corpo, consuntivo, pacchetto e canone, da emettere e anticipato, avvisi); i due esempi dell'analisi tornano al centesimo. Alla chiusura del mese (ascoltatore dei Periodi nella stessa transazione) nasce la rata del consuntivo da fatturare con il dettaglio per ruolo e si salva il SAL interno in `maturato_mensile`; alla riapertura si tolgono (409 se la rata è già fatturata). Pagina **Ricavo maturato** per progetto (con gli accordi), cliente e centro di costo con Excel e CSV; riepilogo della fatturazione nella pagina del piano e nella scheda costi; rendiconto mensile in Excel. Test: 413 backend, 39 frontend; prova nel browser estesa (nuovo `scripts/e2e-fatturazione.mjs`). Nessuna migrazione |
| G5 — SAL per il cliente | Fatto | Regole pure con test (`sal.ts`: contenuto della bozza, invio ed esito con date mai future, milestone alla data del SAL, documento Word senza costi). SAL proposto dalle percentuali di attività e progetto, correggibile in bozza; un solo SAL aperto per progetto; invio che fotografa milestone e importi; contestazione con il motivo e nuovo SAL che lo sostituisce; approvazione che rende da fatturare solo le rate "Al SAL approvato" scelte nel SAL. Pagine **SAL per il cliente** (elenco, anche per progetto) e del singolo SAL con Word. Test: 422 backend, 40 frontend; prova nel browser estesa. Nessuna migrazione |
| G6 — Previsione ed esportazioni | Fatto | Regole pure con test (`previsione.ts`: mesi, mese della rata, media, righe, totali e file). Previsione su un periodo a scelta (di base 24 mesi, fino a 36): fatturato registrato dei mesi passati; dal mese in corso rate previste e da fatturare alla loro data (in ritardo nel mese in corso, legate a una milestone senza data alla data della milestone, senza data a parte), consuntivi dei mesi non chiusi dalle allocazioni del Pianificatore o dalla media degli ultimi 3 mesi; nel mese in corso anche le fatture già emesse. Pagina **Previsione** con periodo (Dal, Mesi, un anno prima o dopo), grafico a barre impilate in SVG, riepilogo e tabella per progetto, cliente o centro di costo; Excel e CSV con gli stessi totali. Test: 428 backend, 41 frontend; prova nel browser estesa. Nessuna migrazione |
| G7 — Test e documentazione | Fatto | Test di integrazione "il TL non vede mai importi" su tutte le API di lettura e i file della fatturazione (anche con un SAL che mostra gli importi al cliente). Tutte le prove nel browser delle fasi 2–6 passano (consuntivazione, controllo, report, offerte, fatturazione). Guida d'uso [fatturazione.md](fatturazione.md); README, indice dei documenti e architettura aggiornati. Test: 431 backend, 42 frontend. Nessuna migrazione |

## Obiettivo e punto di partenza

Alla fine della fase ogni progetto ha milestone di progetto e piano di fatturazione separati; le rate passano da sole a "da fatturare"; chi può segna le fatture emesse; a fine mese c'è il ricavo maturato; il PM produce il SAL in Word; la previsione mostra 12 mesi avanti.

| Cosa serve | Dove c'è già | Come si usa |
| --- | --- | --- |
| Ore approvate e mesi chiusi | Consuntivazione › Periodi (`periodi.service.ts`: `chiudi`, `riapri`) | La chiusura del mese crea le rate dei consuntivi e salva il maturato; la riapertura li toglie |
| Avanzamento | `percentualeCompletamento` di progetti e attività (EVM) | Maturato a corpo e avanzamento proposto nel SAL |
| Tariffe di vendita | Listino e tariffe fotografate nelle offerte (fase 5) | Accordi a consuntivo e pacchetti |
| Ore pianificate | Report "Pianificato" della fase 4 (`pianificato-report.service.ts`, allocazioni pesate per probabilità) | Previsione dei consuntivi futuri |
| Progetto dall'offerta | `creaProgetto` delle Offerte (fase 5) | Crea anche la bozza del piano |
| Lavori programmati | `@nestjs/schedule`, già usato dall'EVM giornaliero | Rate che maturano per data, rate dei canoni |
| File | Motore di esportazione (Excel, CSV) e libreria `docx` (fase 5) | Da fatturare, maturato, previsione, rendiconto, SAL in Word |
| Storico e permessi | `AuditService`, regole pure in `regole.ts` | Ogni modifica di milestone, piani, rate e SAL |

Nuovi: il modulo `src/fatturazione/`, la sezione frontend `app/fatturazione/`, la linguetta Milestone nella scheda del progetto, la migrazione `012-fatturazione`.

## Scelte tecniche confermate

| # | Questione | Proposta |
| --- | --- | --- |
| T1 | Nome della collection delle rate | `rate_fatturazione`: il nome `rate` è già usato dal Pianificatore per le scale di probabilità |
| T2 | Quando una rata "a data" diventa da fatturare, e quando nascono le rate dei canoni | Un lavoro ogni notte alle 2:30 (come l'EVM) e uno all'avvio del backend; in più un controllo a ogni salvataggio del piano |
| T3 | Collegamento con la chiusura del mese | La Consuntivazione avvisa la Fatturazione dentro la stessa transazione di chiusura e riapertura; un piccolo registro di "ascoltatori" evita che i due moduli dipendano l'uno dall'altro |
| T4 | Previsione dei consuntivi futuri | Riuso del calcolo del report "Pianificato" della fase 4 (giornate per progetto, ruolo e mese, pesate per probabilità) |
| T5 | Grafico della previsione | Barre in SVG fatte a mano come il grafico dell'andamento EVM, senza librerie nuove |

## Ordine dei blocchi

Si procede da G0 a G7 in quest'ordine. G0 prepara tutto; G1 (milestone) e G2 (piano) alimentano G3 (rate); da G3 dipendono G5 (SAL, che usa anche le milestone di G1) e G4 (maturato); G6 (previsione) segue G4; G7 chiude la fase.

## Blocchi di lavoro

### G0 — Preparazione

- Migrazione `012-fatturazione`: collection `milestone_progetto`, `piani_fatturazione`, `rate_fatturazione`, `sal`, `maturato_mensile` con validatori e indici; parametro `fatturazione` (soglia dei pacchetti 80%, mesi dei canoni 12).
- Permessi: globale `vedereFatturazione`; per progetto `gestisceFatturazione`, `segnaFatturato`, `vedeEuroFatturazione`, milestone (PM del progetto e PMSenior), commerciale sui progetti dei suoi clienti; con test.
- Modulo vuoto `/api/fatturazione`, sezione **Fatturazione** nel menu con la pagina iniziale.

**Fatto quando:** la migrazione gira sul PC, la sezione compare a chi la deve vedere, i test dei permessi passano.

### G1 — Milestone di progetto

- Milestone con nome, descrizione, attività, data prevista; raggiunta con data effettiva; annullata.
- Sezione **Milestone di progetto** nella pagina del progetto (sotto le attività), con quelle in ritardo evidenziate; storico.

**Fatto quando:** il PM pianifica e segna le milestone del suo progetto; il TL le legge; nessun altro le modifica.

### G2 — Piano di fatturazione

- Piano con accordi nelle quattro modalità: a corpo con le sue rate (percentuale o importo, data, condizione, legame facoltativo a milestone o SAL), consuntivo con tariffe e tetto, pacchetto con giornate e consumo, canone con periodicità.
- Bozza e conferma (somma delle rate = valore); salvataggio con `versione`.
- Rate dei canoni generate 12 mesi avanti, da togliere una per una o chiudendo il canone.
- Piano in bozza creato dall'offerta vinta, con l'accordo del tipo dell'offerta.
- Pagina del piano, raggiungibile anche dalla scheda del progetto; importi tolti a chi non li vede.

**Fatto quando:** dall'offerta "Portale ordini" nasce la bozza del piano; il PM la divide in tre rate e la conferma; un canone mensile genera 12 rate e se ne tolgono le ultime tre.

### G3 — Rate: ciclo e Da fatturare

- Passaggio a "da fatturare" per data (lavoro notturno e all'avvio), per via libera, per milestone raggiunta o SAL approvato se legata.
- Fatturata (data, numero, importo, nota), anche più rate insieme; storno; annullamento con motivo.
- Pagina **Da fatturare** con filtri e selezione multipla; Excel e CSV.

**Fatto quando:** una rata a data passa da sola il giorno giusto; quella legata a "Collaudo" aspetta la milestone; controller, PMSenior e PM del progetto la segnano fatturata, un altro PM no.

**Com'è andato (15/12/2026).** Codice in `backend/src/fatturazione/rate/` (`ciclo-rate.ts` puro, `MaturazioneService`, `MaturazioneJob`, `RateService`, `RateController`) e `frontend/src/app/fatturazione/da-fatturare.ts`. Scelte di dettaglio: il via libera si può dare a qualunque rata prevista di un piano confermato (anche a data, per anticiparla); le rate dei piani in bozza non maturano finché il piano non è confermato; una milestone con rate legate non si annulla (prima si cambia la condizione nel piano) e, se una rata legata è già fatturata, non torna pianificata; riportata a pianificata, le rate diventate da fatturare per lei tornano previste. Più rate su una fattura solo dello stesso cliente, ognuna con il suo importo. Nell'elenco la data di riferimento è quella della fattura per le fatturate, altrimenti la data prevista o, se manca, il giorno del passaggio a da fatturare. Il passaggio per SAL accettato arriva con G5.

### G4 — Consuntivo mensile e ricavo maturato

- Calcoli puri con test: maturato a corpo, consuntivo, pacchetto, canone; da emettere e anticipato.
- Alla chiusura del mese: rata del consuntivo con il dettaglio per ruolo, consumo dei pacchetti con gli avvisi, SAL interno salvato. Alla riapertura si tolgono e si rifanno alla nuova chiusura.
- Pagina **Ricavo maturato** per progetto, cliente, centro di costo; numeri della fatturazione nella scheda costi del progetto; rendiconto mensile in Excel.

**Fatto quando:** l'esempio dell'analisi torna al centesimo (gennaio 3.000 € anticipati, febbraio 7.500 € da emettere); chiudendo un mese nasce la rata del consuntivo da 9.110 €.

**Com'è andato (16/12/2026).** Codice in `backend/src/fatturazione/maturato/` (`maturato.ts` puro, `MaturatoService` con l'ascoltatore dei Periodi, `MaturatoReportService`, `MaturatoController`) e `frontend/src/app/fatturazione/ricavo-maturato.ts`, `riepilogo-fatturazione.ts`. `PeriodiService` ha ora `registraAscoltatore`: chi si registra viene chiamato alla chiusura e alla riapertura nella stessa transazione. Scelte di dettaglio:
- il parametro delle API è `mese` (AAAA-MM) invece di `al`: il calcolo è alla fine del mese, o a oggi per il mese in corso; un mese futuro è rifiutato;
- le ore di un accordo a consuntivo o pacchetto sono quelle approvate (o chiuse) del progetto dentro le date dell'accordo e, se indicate, sulle sue attività; se più accordi a ore non hanno attività si segnala che le stesse ore contano per tutti;
- le tariffe scritte nell'accordo valgono così come sono (quelle dall'offerta sono già scontate); lo sconto dell'accordo si applica alla tariffa del listino usata quando il ruolo non ha tariffa nell'accordo; un ruolo senza nessuna delle due si segnala e non è valorizzato;
- pacchetto: prezzo della giornata = valore / giornate acquistate; avviso oltre la soglia del parametro e per le giornate oltre il pacchetto;
- canone: maturano solo i periodi delle rate non tolte;
- il SAL interno salva anche nome dell'accordo, consumo dei pacchetti, dettaglio per ruolo e avvisi; un mese chiuso prima di G4 si calcola al momento;
- al TL il maturato mostra solo giornate e avanzamento.

### G5 — SAL per il cliente

- SAL del progetto con avanzamento per attività (proposto, correggibile), milestone raggiunte e prossime, importi facoltativi.
- Ciclo bozza, inviato, approvato, contestato e nuovo SAL; l'approvazione sblocca le sole rate legate.
- SAL in Word senza costi né margini.

**Fatto quando:** il Word si apre e non contiene costi; un SAL approvato non tocca le rate non legate.

**Com'è andato (16/12/2026).** Codice in `backend/src/fatturazione/sal/` (`sal.ts` puro, `SalService`, `SalController`) e `frontend/src/app/fatturazione/sal-elenco.ts`, `sal-pagina.ts`. Scelte di dettaglio:
- il legame rata ↔ SAL: nel piano la condizione nuova "Al SAL approvato" (anche senza data prevista); nella bozza del SAL si scelgono le rate da sbloccare tra quelle libere del progetto. Contestato il SAL, le rate tornano libere e il nuovo SAL le ripropone. Se il piano non è ancora confermato, le rate di un SAL approvato maturano alla conferma;
- un solo SAL aperto (bozza o inviato) per progetto; il numero cresce per progetto; una bozza si può togliere;
- la proposta prende le attività non chiuse (le altre si aggiungono a mano) e la percentuale del progetto per l'avanzamento complessivo;
- in bozza milestone e importi si mostrano come sono ora alla data del SAL; all'invio si fotografano e non cambiano più;
- una milestone raggiunta dopo la data del SAL compare come "da raggiungere" (in ritardo se la data prevista era passata);
- importi nel SAL e nel Word solo se scelti e solo a chi vede gli euro; al TL il SAL senza importi né rate;
- l'esito lo registrano il PM del progetto o un PMSenior, con data non futura e non precedente all'invio.

### G6 — Previsione ed esportazioni

- Previsione di 12 mesi: rate per data, consuntivi dalle allocazioni del Pianificatore (o dalla media di 3 mesi), canoni; fatturato registrato dei 12 mesi passati.
- Pagina con grafico a barre di 24 mesi e tabella per progetto, cliente, centro di costo; Excel e CSV.

**Fatto quando:** i totali del grafico coincidono con quelli della tabella e del file.

**Com'è andato (16/12/2026).** Codice in `backend/src/fatturazione/previsione/` (`previsione.ts` puro, `PrevisioneService`, `PrevisioneController`) e `frontend/src/app/fatturazione/previsione.ts`; `MaturatoService.consuntivoPerMesi` valorizza le ore approvate mese per mese per la media. Scelte di dettaglio:
- il periodo è a scelta (richiesta dell'utente del 16/12): `da` (primo mese) e `mesi` (da 1 a 36); di base i 12 mesi prima di quello in corso e i 12 da quello in corso. I mesi prima di quello in corso mostrano il fatturato registrato (per data della fattura), dal mese in corso il previsto; un periodo tutto passato è solo fatturato, uno tutto futuro solo previsto. Le rate in ritardo stanno nel mese in corso, quindi solo nei periodi che lo comprendono;
- il mese in corso somma le fatture già emesse nel mese e il previsto (nel grafico la parte già fatturata è blu);
- le rate senza data (via libera o SAL senza data prevista) non hanno un mese: stanno nella colonna "Senza data" e nel riepilogo, fuori dai totali dei 12 mesi;
- consuntivi: per ogni mese non chiuso, le ore pianificate del progetto (percentuale di allocazione × giorni lavorativi × ore della risorsa) valorizzate con la tariffa del ruolo al primo del mese; le allocazioni sono per progetto e vanno al primo accordo a consuntivo valido nel mese; senza allocazioni la media delle ore approvate valorizzate dei 3 mesi prima di quello in corso (i mesi senza ore contano zero); i mesi chiusi hanno già la loro rata;
- grafico: barre impilate (fatturato blu, rate previste arancio, consuntivi stimati acqua, dalla palette validata), angoli alti arrotondati, 2 px tra i segmenti, linea tratteggiata tra passato e previsto, legenda, suggerimento al passaggio del mouse; la tabella è la vista testuale;
- solo i progetti di cui chi legge vede gli euro: al TL la pagina è vuota.

### G7 — Test e documentazione

- Prova completa nel browser, dal progetto con milestone alla fattura segnata, al maturato e alla previsione; il TL non vede mai importi.
- Guida `docs/fatturazione.md`; documentazione di backend, frontend, database e architettura.

**Fatto quando:** passano tutte le prove, comprese quelle delle fasi precedenti.

**Com'è andato (18/12/2026).** Il controllo sul TL è un test di integrazione che legge come TL 14 risposte delle API (piani, piano, milestone, rate, maturato del mese aperto e chiuso, per progetto e per cliente, riepilogo del progetto, SAL, previsione) e cerca importi diversi da zero e il simbolo dell'euro; poi i file CSV (rate, maturato, previsione: le colonne in euro restano vuote), il rendiconto (404) e il Word del SAL (niente importi anche se il PM li ha scelti). Le cinque prove nel browser girano una dopo l'altra, ognuna su un database appena preparato.

## Criteri di completamento

- [x] Milestone di progetto e rate si pianificano separatamente; una rata si lega a una milestone o a un SAL solo se lo si sceglie.
- [x] Il piano nasce dall'offerta vinta e si conferma solo se le rate fanno il valore dell'accordo.
- [x] Le rate a data e quelle dei canoni maturano da sole; le rate future di un canone si tolgono.
- [x] Chiudendo un mese nascono le rate dei consuntivi e il SAL interno; riaprendolo si tolgono.
- [x] Controller, PMSenior e PM del progetto segnano le fatture emesse; nessun altro.
- [x] Il ricavo maturato dell'esempio "Portale ordini" torna al centesimo.
- [x] Il SAL in Word si apre e non contiene costi né margini.
- [x] La previsione mostra 24 mesi e i suoi totali coincidono con tabella e file.
- [x] Il TL non vede importi in nessuna pagina, risposta o file della fatturazione.
- [x] Ogni modifica di milestone, piani, rate e SAL è nello Storico.
- [x] Documentazione in `docs/` e prove nel browser aggiornate; `docker compose` sul PC con la migrazione 012.

## Rischi

| Rischio | Effetto | Come si contiene |
| --- | --- | --- |
| La chiusura del mese diventa più lenta o fallisce per un errore della fatturazione | Il controller non riesce a chiudere | Calcoli puri e testati; transazione unica con messaggio chiaro; prova di prestazioni con un anno di ore come nella fase 4 |
| Il lavoro notturno non gira (backend spento di notte sul PC) | Rate a data o canoni in ritardo | Lo stesso controllo gira all'avvio del backend e a ogni salvataggio del piano |
| Arrotondamenti tra giornate, tariffe e percentuali | Centesimi di differenza tra maturato, rate e file | Importi in centesimi, arrotondamento per riga, test sull'esempio dell'analisi |
| Rate dei canoni modificate dopo la fatturazione | Rate fatturate cambiate per errore | Si rigenerano solo le rate future non ancora fatturate né annullate |
| Due persone segnano la stessa rata | Fattura registrata due volte | Aggiornamento condizionato sullo stato atteso, come per le offerte: il secondo riceve 409 |
| Percentuale di completamento non aggiornata dal PM | Maturato a corpo sbagliato | La pagina del maturato mostra la data dell'ultimo aggiornamento dell'avanzamento e segnala quelli più vecchi di un mese |
