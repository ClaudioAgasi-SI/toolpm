# ToolPM — Analisi delle Richieste evolutive

Analisi DEFINITIVA del 21/12/2026: tutte le quindici decisioni confermate dall'utente; decisione 2 cambiata il 22/12/2026 (una sola sezione Richieste). Copia della Claude Doc [ToolPM — Analisi delle Richieste evolutive](https://claude.ai/artifact/5w5MHhtmzqcLCA9wDs7gYb).

## Scopo e perimetro

La sezione **Richieste evolutive** registra e segue le richieste del cliente sui progetti già aperti, dalla presa in carico alla chiusura, e ne decide la fatturazione. Gestisce quattro tipi: **change request** stimate e approvate dal cliente, **piccole evolutive** senza preventivo, **anomalie in garanzia** e **ticket di assistenza** con livelli di servizio. Una sola sezione Richieste raccoglie i quattro tipi in un elenco filtrabile per tipo; ogni tipo mantiene la sua numerazione (CR, RE, BF, AS) e il suo percorso, e non cambia dopo la creazione. Decisioni confermate il 21/12/2026.

Si usa così:

- **Registrazione.** Il personale interno (PM, TL, commerciale e le risorse del progetto) registra la richiesta ricevuta dal cliente per mail, telefono o riunione. Più avanti arriveranno anche da un sistema esterno di ticketing, da definire: la richiesta ne conserva già origine e riferimento.
- **Stima e preventivo.** Una change request si stima con lo stesso strumento delle offerte (gruppi, voci per ruolo, contingenza, costo, prezzo dal listino del cliente) e diventa un preventivo in Word da far approvare al cliente.
- **Lavorazione.** Approvata o presa in carico, la richiesta diventa un’**attività del progetto**: le ore si consuntivano su di lei, ed entra in costi, EVM e Pianificatore come le altre attività.
- **Fatturazione.** Ogni richiesta dice come si fattura: preventivo approvato (rata a corpo nel piano), a consuntivo, scalata da un pacchetto di giornate, oppure non fatturata (garanzia, assistenza compresa nel canone).
- **Livelli di servizio.** I ticket di assistenza hanno una priorità e tempi massimi di presa in carico e di risoluzione; ToolPM conta il tempo in ore lavorative e segnala quelli in scadenza o fuori tempo.

**Dentro:** registrazione e ciclo di vita dei quattro tipi, stima e preventivo delle change request, attività del progetto per ogni richiesta, fatturazione nei quattro modi con piani e rate della Fatturazione, livelli di servizio, costi delle anomalie in garanzia, elenchi, report ed esportazioni, storico.

**Fuori, per ora:** accesso diretto del cliente, integrazione con un sistema esterno di ticketing (si definirà poi), invio di mail, base di conoscenza e risposte preconfezionate.

## Glossario

| Termine | Significato |
| --- | --- |
| Richiesta | Qualcosa che il cliente chiede su un progetto aperto; ha un tipo che non cambia, uno stato, una priorità e un modo di fatturazione; è numerata per tipo |
| Change request (CR) | Modifica o funzione nuova da stimare e preventivare; si lavora solo dopo l’approvazione del cliente |
| Piccola evolutiva | Richiesta evolutiva (RE): modifica piccola che si lavora senza preventivo; si fattura a consuntivo o scalando un pacchetto |
| Bug fixing (BF), anomalia in garanzia | Difetto di quanto già consegnato: si corregge senza fatturarla, ma se ne tracciano tempi e costi |
| Ticket di assistenza | Richiesta di supporto con priorità e livelli di servizio |
| Livello di servizio (SLA) | Tempo massimo di presa in carico e di risoluzione, per priorità, contato in ore lavorative |
| Preventivo | Stima della CR con il prezzo, approvata internamente e inviata al cliente in Word |
| Presa in carico | Il momento in cui qualcuno inizia a lavorare la richiesta: nasce la sua attività nel progetto |
| Modo di fatturazione | Preventivo, a consuntivo, a pacchetto, non fatturata |
| Origine | Da dove arriva la richiesta: mail, telefono, riunione, interna, sistema esterno (con il suo riferimento) |

## Tipi di richiesta e ciclo di vita

I quattro tipi condividono gli stati e la sezione Richieste, ma hanno ciascuno la sua numerazione e il suo percorso. Solo la change request passa da stima, preventivo e approvazione del cliente; gli altri tipi vanno subito in lavorazione con la presa in carico.

| Tipo | Percorso | Si lavora | Fatturazione di base |
| --- | --- | --- | --- |
| Change request (CR) | Nuova → In stima → (In approvazione interna) → Preventivo inviato → Approvata o Rifiutata → In lavorazione → Risolta → Chiusa | Dopo l’approvazione del cliente | Preventivo approvato |
| Richiesta evolutiva (RE) | Nuova → In lavorazione → Risolta → Chiusa | Subito | A consuntivo o a pacchetto, secondo il piano del progetto |
| Bug fixing (BF) | Nuova → In lavorazione → Risolta → Chiusa | Subito | Non fatturata |
| Assistenza (AS) | Nuova → In lavorazione ⇄ In attesa del cliente → Risolta → Chiusa | Subito, con i tempi dello SLA | Compreso nel canone (non fatturato) o a consuntivo |

Regole comuni:

- **Annullata** si può raggiungere da ogni stato prima di Chiusa, con il motivo. Se l’attività esiste ha già ore, che restano.
- **Risolta → In lavorazione**: se il cliente segnala che non va, la richiesta si riapre senza crearne un’altra.
- **Chiusa** la mette il PM quando il cliente conferma (o dopo il periodo di verifica, decisione 11); l’attività del progetto si chiude con lei.
- **Tipo fisso**: il tipo scelto alla registrazione non cambia. Se una richiesta si rivela di un altro tipo (per esempio un BF che è in realtà una CR), l’utente la chiude con il motivo e apre una nuova richiesta del tipo giusto.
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
| Preventivo approvato | All’approvazione nasce un accordo a corpo “CR-…” con il prezzo del preventivo e nessuna rata: le scrive il PM, che può usare anche la condizione nuova “Alla richiesta risolta”; finché le rate non coprono il prezzo, la richiesta e il piano lo segnalano | Secondo le rate scritte dal PM |
| A consuntivo | L’attività della richiesta entra nell’accordo a consuntivo scelto (di base il primo valido del progetto) | Con la rata del consuntivo alla chiusura del mese, alle tariffe dell’accordo |
| A pacchetto | L’attività entra nel pacchetto scelto e ne consuma le giornate; la richiesta mostra quante ne ha consumate | Con le rate del pacchetto già previste; oltre il pacchetto vale la regola della Fatturazione (segnalate, non fatturate da sole) |
| Non fatturata | Nessun accordo: garanzia, cortesia o assistenza compresa nel canone | Mai; ore e costo restano visibili |

**Le regole della Fatturazione non cambiano (decisione 9).** Un accordo a consuntivo o a pacchetto che non elenca attività conta tutte le ore del progetto, comprese quelle di BF in garanzia e di assistenza nel canone. Per tenerle fuori, il PM elenca nell’accordo le attività da fatturare.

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
- **Avvisi**: una notifica in ToolPM al PM e al TL del progetto quando un ticket entra in scadenza o viola lo SLA (controllo ogni 15 minuti in orario lavorativo, decisione 12). Più avanti si potrà aggiungere un riepilogo giornaliero per mail.

Le altre richieste non hanno SLA; per loro contano la data prevista di consegna e la priorità.

## Requisiti funzionali

| # | Requisito |
| --- | --- |
| RF1 | Registrare una richiesta di uno dei quattro tipi su un progetto aperto: titolo, descrizione, priorità, richiedente del cliente, origine, data di ricezione, data desiderata, allegati come link |
| RF2 | Numerare le richieste per tipo, progressive per anno: `CR-AAAA-NNNN`, `RE-AAAA-NNNN`, `BF-AAAA-NNNN`, `AS-AAAA-NNNN` |
| RF3 | Seguire il ciclo di vita del tipo, con controllo dei passaggi consentiti, e annullare con il motivo; il tipo non cambia dopo la creazione |
| RF4 | Prendere in carico: assegnare le risorse e creare l’attività del progetto con codice, titolo e stima |
| RF5 | Stimare una change request con lo strumento delle offerte (gruppi, voci, contingenza, costo, prezzo, sconto, margine) e farla approvare internamente sotto il margine minimo |
| RF6 | Produrre il preventivo in Word e registrare l’esito del cliente; riaprire e rimandare una stima rifiutata, conservando le versioni |
| RF7 | Scegliere il modo di fatturazione con la proposta del tipo; creare l’accordo a corpo senza rate o collegare l’attività all’accordo a consuntivo o al pacchetto |
| RF8 | Collegare l’attività della richiesta all’accordo a consuntivo o al pacchetto scelto, aggiungendola al suo elenco di attività; nessuna modifica alle regole della Fatturazione (decisione 9) |
| RF9 | Nuova condizione di rata “Alla richiesta risolta”, maturata dal passaggio a Risolta; segnalare gli accordi delle CR le cui rate non coprono il prezzo |
| RF10 | Tabella SLA per progetto; scadenze in ore lavorative; sospensione in attesa del cliente; stato in tempo, in scadenza, violato |
| RF11 | Notifiche in ToolPM per richiesta nuova, preventivo da approvare, esito del cliente, SLA in scadenza o violato, richiesta risolta |
| RF12 | Chiudere con il motivo una richiesta registrata con il tipo sbagliato, perché l’utente ne apra una nuova del tipo giusto |
| RF13 | Elenco unico delle richieste con filtri (tipo, progetto, cliente, stato, priorità, SLA, assegnatario, periodo) e pagina della richiesta con stima, ore, costi, fatturazione e storico |
| RF14 | Report su tutti i tipi: arretrato aperto, tempi medi di presa in carico e di risoluzione, SLA rispettati per priorità, costo dei BF in garanzia, valore delle CR approvate e rifiutate; esportazione Excel e CSV |
| RF15 | Storico di ogni modifica con autore e data, come per le altre sezioni |
| RF16 | Origine e riferimento esterno su ogni richiesta, per la futura integrazione con un sistema di ticketing |

## Profili e permessi

Le regole seguono quelle della Fatturazione: gli importi li vede solo chi vede già i soldi del progetto; il TL lavora sulle giornate.

| Azione | PM del progetto | PMSenior | TL del progetto | Commerciale del cliente | Controller | Risorsa assegnata |
| --- | --- | --- | --- | --- | --- | --- |
| Vedere le richieste del progetto | sì | sì | sì | sì | sì | solo le sue |
| Registrare una richiesta | sì | sì | sì | sì | no | sì, sui suoi progetti |
| Prendere in carico, assegnare, cambiare stato | sì | sì | sì (non Chiusa) | no | no | no |
| Stimare (giornate) | sì | sì | sì, se invitato | no | no | no |
| Vedere costi, prezzi e margini | sì | sì | mai | sì (prezzo, non costi) | sì | no |
| Approvare la stima sotto il margine minimo | no | sì | no | no | no | no |
| Preventivo Word, esito del cliente | sì | sì | no | sì | no | no |
| Modo di fatturazione e accordi | sì | sì | no | no | correggere | no |
| Tabella SLA del progetto | sì | sì | no | no | no | no |
| Report con importi | sì (suoi progetti) | sì | solo giornate e SLA | sì (suoi clienti) | sì | no |

L’abilitazione “vedere le richieste” si concede per profilo come le altre sezioni. Anche le risorse registrano richieste, sui progetti in cui lavorano (decisione 4).

## Modello dei dati

Due collezioni nuove e piccole aggiunte a quelle esistenti. Importi in centesimi, date `AAAA-MM-GG`, istanti in UTC.

**`richieste`** (nuova)

| Campo | Contenuto |
| --- | --- |
| numero | `CR`, `RE`, `BF` o `AS` + `-AAAA-NNNN`, dal contatore del tipo e dell’anno |
| progettoId, clienteId | progetto aperto e il suo cliente |
| tipo | cr, evolutiva, bugFixing, assistenza; non cambia dopo la creazione |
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
| eventi | cambi di stato e di priorità con autore, data e motivo |
| link | allegati come indirizzi |

**`slaProgetti`** (nuova): progettoId e, per priorità, le ore di presa in carico e di risoluzione.

**Aggiunte:**

- `attivita`: `richiestaId` facoltativo.
- Piani di fatturazione: condizione di rata `richiestaRisolta` con `richiestaId`; accordo a corpo con `richiestaId`.
- Parametri: percentuale “in scadenza” (80%), calendario delle ore lavorative.
- Contatori: `richieste-TIPO-AAAA`.

## API e pagine

**API** (prefisso `/api/richieste`):

| Metodo e percorso | Uso |
| --- | --- |
| `GET /?tipo=` | elenco unico con filtro per tipo (uno o più), altri filtri e paginazione |
| `POST /` | registra una richiesta del tipo indicato |
| `GET /:id`, `PATCH /:id` | dettaglio e modifica dei dati |
| `POST /:id/stato` | passaggio di stato con motivo (presa in carico, risolta, chiusa, annullata, attesa cliente) |
| `PUT /:id/stima` | salva la stima della CR |
| `POST /:id/approvazione-interna` | approvazione sotto il margine minimo |
| `GET /:id/preventivo.docx` | preventivo in Word |
| `POST /:id/esito` | esito del cliente |
| `PUT /:id/fatturazione` | modo di fatturazione e accordo |
| `GET /report`, `GET /report.xlsx` | report ed esportazione |
| `GET` e `PUT /api/progetti/:id/sla` | tabella SLA del progetto |

**Pagine:**

- **Richieste** nel menu, una sola voce (decisione 2): elenco unico con la colonna Tipo, filtro per tipo (CR, RE, BF, AS, anche più di uno insieme), contatori per stato dei tipi scelti, ricerca, priorità, “Assegnate a me”, badge SLA per l’assistenza. Si apre con tutti i tipi e le richieste aperte. Il pulsante **Nuova richiesta** apre l’elenco dei quattro tipi da scegliere. Gli indirizzi `/richieste/cr`, `/re`, `/bf`, `/as` portano all’elenco filtrato su quel tipo.
- **Pagina della richiesta** (`/richieste/<id>`): intestazione con tipo, numero, stato, priorità e SLA; schede Dettaglio, Stima e preventivo (solo CR), Lavorazione (attività, risorse, ore, avanzamento), Fatturazione, Storico.
- **Progetto**: scheda Richieste con le richieste dei quattro tipi, il pulsante Nuova richiesta e la tabella SLA.
- **Report delle richieste**, su tutti i tipi, con esportazione.
- **Cruscotto**: riquadro con richieste aperte e ticket in scadenza o violati del proprio perimetro.

## Decisioni

Le quindici decisioni sono state discusse il 21/12/2026: la colonna Responso riporta la risposta, la colonna Decisione cosa si realizza. Tutte confermate.

| # | Questione | Decisione | Responso |
| --- | --- | --- | --- |
| 1 | Numerazione | Numerazione per tipo, progressiva per anno: `CR` change request, `RE` richiesta evolutiva, `BF` bug fixing, `AS` assistenza | Preferisco numerazioni differenti in base al tipo richiesta: RE richiesta evolutiva, CR change request, BF bug fixing request; AS per l’assistenza (21/12) |
| 2 | Una sezione o quattro | Una sola sezione Richieste (una voce di menu) con un elenco unico filtrabile per tipo e “Nuova richiesta” che chiede il tipo; dati, report e regole comuni (cambiata il 22/12/2026: prima quattro sezioni) | 4 sezioni. Il 22/12: una sola voce Richieste con lista unica filtrabile per tipo e pulsante Nuova richiesta con l’elenco dei tipi |
| 3 | Soglia delle piccole evolutive | Nessuna soglia; il tipo non cambia: una richiesta del tipo sbagliato si chiude e se ne apre una nuova | no, non  mi interessa. Il tipo richiesta nn cambia. Se dovesse accadere che una BF diventa una CR, l’utente chiuderà la prima ed aprirà una nuova segnalzione di tipo CR |
| 4 | Chi registra | PM, PMSenior, TL del progetto, commerciale del cliente e risorse del progetto | Anche le risorse possono registrarle |
| 5 | Approvazione interna della stima | Il PM manda da solo con margine almeno pari al minimo; sotto serve un PMSenior | ok |
| 6 | Un’attività per ogni richiesta | Sì, anche per i ticket; le attività da richiesta si possono nascondere nelle pagine del progetto | ok |
| 7 | Tabella SLA | Per progetto, con valori di partenza modificabili; nessun SLA per i progetti senza assistenza | ok |
| 8 | Ore lavorative | Lun–ven 9–18, festività del calendario aziendale; uguali per tutti i progetti | ok |
| 9 | Ore non fatturate negli accordi | Nessuna modifica alla Fatturazione: chi vuole tenere fuori le ore non fatturate elenca le attività nell’accordo | Questo punto me lo spieghi meglio? Dopo la spiegazione (21/12): meglio di no |
| 10 | Rata del preventivo | L’accordo a corpo della CR nasce senza rate: le scrive il PM; finché non coprono il prezzo, ToolPM lo segnala | non voglio pre impostare la rata con un valore preimpostato |
| 11 | Chiusura | Manuale del PM; Risolta da 30 giorni senza riapertura → proposta di chiusura nell’elenco, non automatica | ok |
| 12 | Avvisi SLA | Notifica in ToolPM a PM e TL, controllo ogni 15 minuti in orario lavorativo; un riepilogo giornaliero per mail più avanti | ok. In futuro evetualmente aggiungeremo delle notifiche via mail giornaliere |
| 13 | Cambio di tipo con ore già lavorate | Non si pone: il tipo non cambia (decisioni 1 e 3) | Non si cambia il tipo una volta creata, vedi punto 1 di questa tabella. |
| 14 | Valore del preventivo nei report commerciali | Le CR approvate contano come ricavo del progetto e compaiono nella previsione di fatturazione | Si |
| 15 | Allegati | Solo link (cartella condivisa, mail), nessun file caricato in ToolPM | ok |

## Fuori perimetro e integrazione futura

Fuori da questa fase: accesso diretto del cliente a ToolPM, invio di mail, file caricati, base di conoscenza, risposte preconfezionate, SLA con penali calcolate, turni di reperibilità fuori orario.

**Integrazione con un sistema esterno di ticketing.** Il sistema non è ancora scelto. Il modello la prepara già:

- ogni richiesta ha `origine = esterna`, `sistemaEsterno` e `riferimentoEsterno`, con unicità della coppia sistema + riferimento, così un ticket importato due volte non si duplica;
- creazione e cambi di stato passano da un unico servizio, che l’integrazione userà come gli utenti;
- i passaggi di stato hanno nomi stabili, utili per una tabella di corrispondenza con gli stati del sistema esterno.

Quando il sistema sarà scelto servirà una piccola analisi a parte: direzione della sincronizzazione, mappa di stati e priorità, chi vince in caso di conflitto, autenticazione.
