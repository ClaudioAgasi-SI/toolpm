# ToolPM — Analisi delle Richieste evolutive

Analisi proposta il 21/12/2026, decisioni da confermare. Copia della Claude Doc [ToolPM — Analisi delle Richieste evolutive](https://claude.ai/artifact/5w5MHhtmzqcLCA9wDs7gYb).

## Scopo e perimetro

La sezione **Richieste evolutive** registra e segue le richieste del cliente sui progetti già aperti, dalla presa in carico alla chiusura, e ne decide la fatturazione. Gestisce quattro tipi: **change request** stimate e approvate dal cliente, **piccole evolutive** senza preventivo, **anomalie in garanzia** e **ticket di assistenza** con livelli di servizio. Analisi proposta: le decisioni da confermare sono in fondo.

Si usa così:

- **Registrazione.** Il personale interno (PM, TL, commerciale) registra la richiesta ricevuta dal cliente per mail, telefono o riunione. Più avanti arriveranno anche da un sistema esterno di ticketing, da definire: la richiesta ne conserva già origine e riferimento.
- **Stima e preventivo.** Una change request si stima con lo stesso strumento delle offerte (gruppi, voci per ruolo, contingenza, costo, prezzo dal listino del cliente) e diventa un preventivo in Word da far approvare al cliente.
- **Lavorazione.** Approvata o presa in carico, la richiesta diventa un’**attività del progetto**: le ore si consuntivano su di lei, ed entra in costi, EVM e Pianificatore come le altre attività.
- **Fatturazione.** Ogni richiesta dice come si fattura: preventivo approvato (rata a corpo nel piano), a consuntivo, scalata da un pacchetto di giornate, oppure non fatturata (garanzia, assistenza compresa nel canone).
- **Livelli di servizio.** I ticket di assistenza hanno una priorità e tempi massimi di presa in carico e di risoluzione; ToolPM conta il tempo in ore lavorative e segnala quelli in scadenza o fuori tempo.

**Dentro:** registrazione e ciclo di vita dei quattro tipi, stima e preventivo delle change request, attività del progetto per ogni richiesta, fatturazione nei quattro modi con piani e rate della Fatturazione, livelli di servizio, costi delle anomalie in garanzia, elenchi, report ed esportazioni, storico.

**Fuori, per ora:** accesso diretto del cliente, integrazione con un sistema esterno di ticketing (si definirà poi), invio di mail, base di conoscenza e risposte preconfezionate.

## Glossario

| Termine | Significato |
| --- | --- |
| Richiesta | Qualcosa che il cliente chiede su un progetto aperto; ha un tipo, uno stato, una priorità e un modo di fatturazione |
| Change request (CR) | Modifica o funzione nuova da stimare e preventivare; si lavora solo dopo l’approvazione del cliente |
| Piccola evolutiva | Modifica piccola che si lavora senza preventivo, entro una soglia di giornate; si fattura a consuntivo o scalando un pacchetto |
| Anomalia in garanzia | Difetto di quanto già consegnato: si corregge senza fatturarla, ma se ne tracciano tempi e costi |
| Ticket di assistenza | Richiesta di supporto con priorità e livelli di servizio |
| Livello di servizio (SLA) | Tempo massimo di presa in carico e di risoluzione, per priorità, contato in ore lavorative |
| Preventivo | Stima della CR con il prezzo, approvata internamente e inviata al cliente in Word |
| Presa in carico | Il momento in cui qualcuno inizia a lavorare la richiesta: nasce la sua attività nel progetto |
| Modo di fatturazione | Preventivo, a consuntivo, a pacchetto, non fatturata |
| Origine | Da dove arriva la richiesta: mail, telefono, riunione, interna, sistema esterno (con il suo riferimento) |

## Tipi di richiesta e ciclo di vita

I quattro tipi condividono gli stati; cambia il percorso. Solo la change request passa da stima, preventivo e approvazione del cliente; gli altri tipi vanno subito in lavorazione con la presa in carico.

| Tipo | Percorso | Si lavora | Fatturazione di base |
| --- | --- | --- | --- |
| Change request | Nuova → In stima → (In approvazione interna) → Preventivo inviato → Approvata o Rifiutata → In lavorazione → Risolta → Chiusa | Dopo l’approvazione del cliente | Preventivo approvato |
| Piccola evolutiva | Nuova → In lavorazione → Risolta → Chiusa | Subito, entro la soglia di giornate | A consuntivo o a pacchetto, secondo il piano del progetto |
| Anomalia in garanzia | Nuova → In lavorazione → Risolta → Chiusa | Subito | Non fatturata |
| Ticket di assistenza | Nuova → In lavorazione ⇄ In attesa del cliente → Risolta → Chiusa | Subito, con i tempi dello SLA | Compreso nel canone (non fatturato) o a consuntivo |

Regole comuni:

- **Annullata** si può raggiungere da ogni stato prima di Chiusa, con il motivo. Se l’attività esiste ha già ore, che restano.
- **Risolta → In lavorazione**: se il cliente segnala che non va, la richiesta si riapre senza crearne un’altra.
- **Chiusa** la mette il PM quando il cliente conferma (o dopo il periodo di verifica, decisione 11); l’attività del progetto si chiude con lei.
- **Cambio di tipo**: una piccola evolutiva che supera la soglia di giornate diventa change request (serve il preventivo); un’anomalia che non è un difetto diventa piccola evolutiva e quindi fatturabile. Il cambio resta nello storico con il motivo.
- **Priorità** per tutti i tipi: bloccante, alta, media, bassa. Per i ticket decide i tempi dello SLA; per gli altri tipi serve a ordinare il lavoro.

## Stima e preventivo delle change request

La change request si stima con lo stesso strumento delle offerte, legato alla richiesta invece che a una nuova offerta: niente pipeline, niente numero d’offerta, stessi calcoli.

1. **Stima.** Gruppi di lavoro e voci per ruolo con le giornate, più la contingenza in percentuale. Il PM può invitare un TL a stimare: il TL vede solo le giornate.
2. **Costo, prezzo e margine.** Costo = giornate × ore del giorno × tariffa di costo del ruolo; prezzo = listino di vendita del cliente (o standard) alla data, meno lo sconto, oppure un prezzo a corpo deciso. Margine e margine minimo come nelle offerte (25% di base).
3. **Approvazione interna.** Se il margine è almeno il minimo il PM manda il preventivo; sotto il minimo serve l’approvazione di un PMSenior (decisione 5). Le tariffe si fotografano a quel momento.
4. **Preventivo in Word** per il cliente: oggetto, descrizione, stima per gruppo, giornate, prezzo, tempi di consegna previsti, validità. Mai costi né margini.
5. **Esito del cliente.** Approvata (con il riferimento, per esempio la mail) o rifiutata (con il motivo). Dopo un rifiuto la stima si può riaprire, correggere e rimandare: la versione rifiutata resta nello storico con il suo prezzo.

La stima in giornate diventa la stima dell’attività del progetto e la base dell’EVM della richiesta. Anche le piccole evolutive e le anomalie possono avere una stima, solo in giornate e senza preventivo.

## Lavorazione: la richiesta diventa un’attività del progetto

Alla presa in carico (o all’approvazione del cliente, per le change request) nasce un’attività del progetto legata alla richiesta. Da quel momento la richiesta si lavora come ogni altra attività, senza strumenti nuovi per chi consuntiva.

- **Codice e nome**: il numero della richiesta e il suo titolo (per esempio `RE-2027-0012 Export ordini in Excel`).
- **Stima**: le giornate della stima, se c’è. **Risorse assegnate**: scelte alla presa in carico, modificabili.
- **Ore**: le risorse le consuntivano sull’attività come sempre; TL e PM le approvano nel solito ciclo.
- **Costi ed EVM**: l’attività entra nella scheda costi e nei report del progetto; la richiesta mostra giornate e costo consuntivati accanto alla stima (al TL solo le giornate).
- **Pianificatore**: l’attività si può allocare come le altre.
- **Avanzamento**: la percentuale di completamento dell’attività, aggiornata come sempre; resta separata dalle ore lavorate.
- **Chiusura**: quando la richiesta è chiusa o annullata l’attività si chiude e non accetta altre ore; se la richiesta si riapre, l’attività si riapre.

Le attività nate da una richiesta sono marcate come tali: le pagine del progetto le possono mostrare a parte o nascondere, perché i ticket di assistenza possono essere molti.

## Fatturazione delle richieste

Ogni richiesta ha un modo di fatturazione, proposto dal tipo e dal piano di fatturazione del progetto e modificabile dal PM finché nulla è stato fatturato. Usa piani, accordi e rate della sezione Fatturazione: non nasce un secondo canale.

| Modo | Cosa succede nel piano di fatturazione | Quando si fattura |
| --- | --- | --- |
| Preventivo approvato | All’approvazione nasce un accordo a corpo “RE-…” con il prezzo del preventivo e una rata del 100% con la condizione nuova “Alla richiesta risolta”; il PM può spezzarla (per esempio 50% all’approvazione) | Quando la richiesta diventa Risolta, o secondo le rate scritte |
| A consuntivo | L’attività della richiesta entra nell’accordo a consuntivo scelto (di base il primo valido del progetto) | Con la rata del consuntivo alla chiusura del mese, alle tariffe dell’accordo |
| A pacchetto | L’attività entra nel pacchetto scelto e ne consuma le giornate; la richiesta mostra quante ne ha consumate | Con le rate del pacchetto già previste; oltre il pacchetto vale la regola della Fatturazione (segnalate, non fatturate da sole) |
| Non fatturata | Nessun accordo: garanzia, cortesia o assistenza compresa nel canone | Mai; ore e costo restano visibili |

**Le ore non fatturate restano fuori.** Le ore delle attività di richieste non fatturate non entrano mai in un accordo a consuntivo o a pacchetto, anche quando l’accordo non indica le attività e quindi prende tutte le ore del progetto (decisione 9). Senza questa regola una correzione in garanzia finirebbe in fattura.

**Se il progetto non ha l’accordo che serve** (per esempio nessun accordo a consuntivo), la richiesta si può prendere in carico lo stesso: ToolPM la segnala in Da fatturare e nella pagina della richiesta finché il PM non aggiunge l’accordo nel piano.

**Costi della garanzia.** Per le anomalie in garanzia la sezione mostra giornate e costo per progetto e per mese: il costo del difetto che il cliente non paga.

## Livelli di servizio dei ticket di assistenza

Ogni progetto con assistenza ha una tabella SLA: per priorità, le ore lavorative massime per la presa in carico e per la risoluzione. ToolPM calcola le due scadenze di ogni ticket e ne mostra lo stato.

| Priorità | Presa in carico | Risoluzione |
| --- | --- | --- |
| Bloccante | 1 h | 8 h |
| Alta | 4 h | 16 h |
| Media | 8 h | 40 h |
| Bassa | 16 h | 80 h |

I valori della tabella sono un esempio di partenza: il PM li scrive per progetto, copiandoli dal contratto (decisione 7).

- **Ore lavorative**: da lunedì a venerdì, 9–18, festività escluse (le stesse del calendario aziendale). Esempio: ticket alta aperto venerdì alle 17, presa in carico entro lunedì alle 12.
- **Orologi**: la presa in carico parte all’apertura e si ferma alla presa in carico; la risoluzione parte all’apertura e si ferma a Risolta.
- **In attesa del cliente** sospende l’orologio della risoluzione finché il cliente non risponde; la scadenza si sposta di conseguenza.
- **Priorità cambiata**: le scadenze si ricalcolano dall’apertura con i tempi nuovi; il cambio resta nello storico.
- **Stato SLA**: in tempo, in scadenza (consumato almeno l’80% del tempo), violato. Un ticket violato resta violato anche dopo la risoluzione.
- **Avvisi**: una notifica in ToolPM al PM e al TL del progetto quando un ticket entra in scadenza o viola lo SLA (controllo periodico, decisione 12).

Le altre richieste non hanno SLA; per loro contano la data prevista di consegna e la priorità.

## Requisiti funzionali

| # | Requisito |
| --- | --- |
| RF1 | Registrare una richiesta su un progetto aperto: tipo, titolo, descrizione, priorità, richiedente del cliente, origine, data di ricezione, data desiderata, allegati come link |
| RF2 | Numerare le richieste in modo univoco e progressivo per anno: `RE-AAAA-NNNN` |
| RF3 | Seguire il ciclo di vita per tipo, con controllo dei passaggi consentiti, e annullare con il motivo |
| RF4 | Prendere in carico: assegnare le risorse e creare l’attività del progetto con codice, titolo e stima |
| RF5 | Stimare una change request con lo strumento delle offerte (gruppi, voci, contingenza, costo, prezzo, sconto, margine) e farla approvare internamente sotto il margine minimo |
| RF6 | Produrre il preventivo in Word e registrare l’esito del cliente; riaprire e rimandare una stima rifiutata, conservando le versioni |
| RF7 | Scegliere il modo di fatturazione con la proposta del tipo; creare l’accordo a corpo o collegare l’attività all’accordo a consuntivo o al pacchetto |
| RF8 | Escludere le ore delle richieste non fatturate da ogni accordo a consuntivo o a pacchetto |
| RF9 | Nuova condizione di rata “Alla richiesta risolta”, maturata dal passaggio a Risolta |
| RF10 | Tabella SLA per progetto; scadenze in ore lavorative; sospensione in attesa del cliente; stato in tempo, in scadenza, violato |
| RF11 | Notifiche in ToolPM per richiesta nuova, preventivo da approvare, esito del cliente, SLA in scadenza o violato, richiesta risolta |
| RF12 | Cambiare tipo (evolutiva → CR oltre la soglia, anomalia → evolutiva) con il motivo |
| RF13 | Elenco delle richieste con filtri (progetto, cliente, tipo, stato, priorità, SLA, assegnatario, periodo) e pagina della richiesta con stima, ore, costi, fatturazione e storico |
| RF14 | Report: arretrato aperto, tempi medi di presa in carico e di risoluzione, SLA rispettati per priorità, costo della garanzia, valore delle CR approvate e rifiutate; esportazione Excel e CSV |
| RF15 | Storico di ogni modifica con autore e data, come per le altre sezioni |
| RF16 | Origine e riferimento esterno su ogni richiesta, per la futura integrazione con un sistema di ticketing |

## Profili e permessi

Le regole seguono quelle della Fatturazione: gli importi li vede solo chi vede già i soldi del progetto; il TL lavora sulle giornate.

| Azione | PM del progetto | PMSenior | TL del progetto | Commerciale del cliente | Controller | Risorsa assegnata |
| --- | --- | --- | --- | --- | --- | --- |
| Vedere le richieste del progetto | sì | sì | sì | sì | sì | solo le sue |
| Registrare una richiesta | sì | sì | sì | sì | no | no |
| Prendere in carico, assegnare, cambiare stato | sì | sì | sì (non Chiusa) | no | no | no |
| Stimare (giornate) | sì | sì | sì, se invitato | no | no | no |
| Vedere costi, prezzi e margini | sì | sì | mai | sì (prezzo, non costi) | sì | no |
| Approvare la stima sotto il margine minimo | no | sì | no | no | no | no |
| Preventivo Word, esito del cliente | sì | sì | no | sì | no | no |
| Modo di fatturazione e accordi | sì | sì | no | no | correggere | no |
| Tabella SLA del progetto | sì | sì | no | no | no | no |
| Report con importi | sì (suoi progetti) | sì | solo giornate e SLA | sì (suoi clienti) | sì | no |

L’abilitazione “vedere le richieste” si concede per profilo come le altre sezioni. Le risorse non registrano richieste: le segnalano al PM o al TL (decisione 4).

## Modello dei dati

Due collezioni nuove e piccole aggiunte a quelle esistenti. Importi in centesimi, date `AAAA-MM-GG`, istanti in UTC.

**`richieste`** (nuova)

| Campo | Contenuto |
| --- | --- |
| numero | `RE-AAAA-NNNN`, dal contatore `contatori` |
| progettoId, clienteId | progetto aperto e il suo cliente |
| tipo | cr, evolutiva, anomalia, assistenza |
| titolo, descrizione | testo |
| priorita | bloccante, alta, media, bassa |
| stato | nuova, inStima, inApprovazione, preventivoInviato, approvata, rifiutata, inLavorazione, inAttesaCliente, risolta, chiusa, annullata |
| richiedente | nome e contatto del cliente |
| origine, riferimentoEsterno, sistemaEsterno | mail, telefono, riunione, interna, esterna; id nel sistema esterno |
| ricevutaIl, desiderataIl, previstaIl | date |
| assegnatariIds | risorse |
| attivitaId | attività del progetto creata alla presa in carico |
| stima | gruppi e voci come nell’offerta, contingenza, prezzo a corpo, sconto, totali; versioni precedenti in `stimeRifiutate` |
| approvazione | interna (chi, quando) ed esito del cliente (data, riferimento, motivo) |
| fatturazione | modo (preventivo, consuntivo, pacchetto, nonFatturata), accordoId |
| sla | scadenze di presa in carico e risoluzione, minuti sospesi, stato, violataIl |
| eventi | cambi di stato, tipo e priorità con autore, data e motivo |
| link | allegati come indirizzi |

**`slaProgetti`** (nuova): progettoId e, per priorità, le ore di presa in carico e di risoluzione.

**Aggiunte:**

- `attivita`: `richiestaId` facoltativo e `fatturabile` (falso per le richieste non fatturate).
- Piani di fatturazione: condizione di rata `richiestaRisolta` con `richiestaId`; accordo a corpo con `richiestaId`.
- Parametri: soglia di giornate delle piccole evolutive (5), percentuale “in scadenza” (80%), calendario delle ore lavorative.
- Contatori: `richieste-AAAA`.

## API e pagine

**API** (prefisso `/api/richieste`):

| Metodo e percorso | Uso |
| --- | --- |
| `GET /` | elenco con filtri e paginazione |
| `POST /` | registra una richiesta |
| `GET /:id`, `PATCH /:id` | dettaglio e modifica dei dati |
| `POST /:id/stato` | passaggio di stato con motivo (presa in carico, risolta, chiusa, annullata, attesa cliente) |
| `POST /:id/tipo` | cambio di tipo con motivo |
| `PUT /:id/stima` | salva la stima della CR |
| `POST /:id/approvazione-interna` | approvazione sotto il margine minimo |
| `GET /:id/preventivo.docx` | preventivo in Word |
| `POST /:id/esito` | esito del cliente |
| `PUT /:id/fatturazione` | modo di fatturazione e accordo |
| `GET /report`, `GET /report.xlsx` | report ed esportazione |
| `GET` e `PUT /api/progetti/:id/sla` | tabella SLA del progetto |

**Pagine:**

- **Richieste** nel menu: elenco con filtri, contatori per stato e badge SLA, pulsante Nuova richiesta.
- **Pagina della richiesta**: intestazione con numero, tipo, stato, priorità e SLA; schede Dettaglio, Stima e preventivo (solo CR), Lavorazione (attività, risorse, ore, avanzamento), Fatturazione, Storico.
- **Progetto**: scheda Richieste con l’elenco filtrato e la tabella SLA.
- **Report delle richieste** con esportazione.
- **Cruscotto**: riquadro con richieste aperte e ticket in scadenza o violati del proprio perimetro.

## Decisioni da confermare

Quindici scelte proposte: per ognuna la proposta è quella che si realizza se non indichi diversamente.

| # | Questione | Proposta |
| --- | --- | --- |
| 1 | Numerazione | `RE-AAAA-NNNN` unica per tutta l’azienda, progressiva per anno |
| 2 | Una sezione o quattro | Una sola sezione Richieste con il campo tipo; percorsi diversi per tipo |
| 3 | Soglia delle piccole evolutive | 5 giornate (parametro): oltre, ToolPM chiede di trasformarla in CR |
| 4 | Chi registra | PM, PMSenior, TL del progetto e commerciale del cliente; le risorse no |
| 5 | Approvazione interna della stima | Il PM manda da solo con margine almeno pari al minimo; sotto serve un PMSenior |
| 6 | Un’attività per ogni richiesta | Sì, anche per i ticket; le attività da richiesta si possono nascondere nelle pagine del progetto |
| 7 | Tabella SLA | Per progetto, con valori di partenza modificabili; nessun SLA per i progetti senza assistenza |
| 8 | Ore lavorative | Lun–ven 9–18, festività del calendario aziendale; uguali per tutti i progetti |
| 9 | Ore non fatturate negli accordi | Mai incluse, anche negli accordi senza elenco di attività (correzione della Fatturazione) |
| 10 | Rata del preventivo | Una rata del 100% alla richiesta risolta, modificabile dal PM |
| 11 | Chiusura | Manuale del PM; Risolta da 30 giorni senza riapertura → proposta di chiusura nell’elenco, non automatica |
| 12 | Avvisi SLA | Notifica in ToolPM a PM e TL, controllo ogni 15 minuti in orario lavorativo; niente mail |
| 13 | Cambio di tipo con ore già lavorate | Le ore restano sull’attività; il nuovo modo di fatturazione vale dai mesi non ancora chiusi |
| 14 | Valore del preventivo nei report commerciali | Le CR approvate contano come ricavo del progetto e compaiono nella previsione di fatturazione |
| 15 | Allegati | Solo link (cartella condivisa, mail), nessun file caricato in ToolPM |

## Fuori perimetro e integrazione futura

Fuori da questa fase: accesso diretto del cliente a ToolPM, invio di mail, file caricati, base di conoscenza, risposte preconfezionate, SLA con penali calcolate, turni di reperibilità fuori orario.

**Integrazione con un sistema esterno di ticketing.** Il sistema non è ancora scelto. Il modello la prepara già:

- ogni richiesta ha `origine = esterna`, `sistemaEsterno` e `riferimentoEsterno`, con unicità della coppia sistema + riferimento, così un ticket importato due volte non si duplica;
- creazione e cambi di stato passano da un unico servizio, che l’integrazione userà come gli utenti;
- i passaggi di stato hanno nomi stabili, utili per una tabella di corrispondenza con gli stati del sistema esterno.

Quando il sistema sarà scelto servirà una piccola analisi a parte: direzione della sincronizzazione, mappa di stati e priorità, chi vince in caso di conflitto, autenticazione.
