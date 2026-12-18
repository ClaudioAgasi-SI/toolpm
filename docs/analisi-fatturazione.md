# ToolPM — Analisi della Fatturazione e SAL

09/12/2026 · analisi definitiva: tutte le quindici decisioni confermate il 09/12/2026; realizzata con la fase 6, completata il 18/12/2026 (guida d'uso in [fatturazione.md](fatturazione.md)). Documento su Claude: <https://claude.ai/artifact/Da5e91h397VZkfDqEeFuD3> (questa è la copia nel repository).

## Scopo e perimetro

La sezione **Fatturazione e SAL** dice per ogni progetto **quanto si fatturerà e quando**, quanto ricavo è già **maturato** con il lavoro svolto e quale **SAL** presentare al cliente. ToolPM non emette fatture: le fatture si fanno nel gestionale e qui si segna soltanto che una rata è stata fatturata. Le decisioni, tutte confermate, sono in fondo.

Si usa così:

- **Due pianificazioni separate.** Le **milestone di progetto** (sviluppi, rilasci, consegne) dicono quando si consegna e alimentano il SAL; le **rate** del piano di fatturazione dicono quando si fattura. Hanno date e scopi propri: una rata può essere legata a una milestone di progetto o a un SAL, ma solo se lo si sceglie.
- **Milestone di progetto.** Il PM pianifica le milestone del progetto con data prevista e attività coinvolte, e le segna raggiunte quando la consegna avviene.
- **Piano di fatturazione del progetto.** Il PM (o il commerciale) descrive come si fattura il progetto: rate a corpo, consuntivo mensile, pacchetto di giornate, canone periodico. Se il progetto nasce da un'offerta vinta, il piano parte già compilato dall'offerta.
- **Ricavo maturato (SAL interno).** A fine mese ToolPM calcola per ogni progetto il ricavo maturato con il lavoro svolto, dalle ore approvate e dall'avanzamento, e lo confronta con quanto già fatturato: ne escono le **fatture da emettere** e i **ricavi anticipati**.
- **SAL per il cliente.** Il PM prepara il SAL con l'avanzamento delle attività e lo stato delle milestone di progetto, lo scarica in Word, lo invia e ne registra l'approvazione del cliente. L'approvazione sblocca una rata solo se quella rata è stata legata al SAL.
- **Da fatturare.** Ogni mese si vedono le rate pronte per la fattura; emessa la fattura nel gestionale, il controller, un PMSenior o il PM del progetto le segna come fatturate con data e numero.
- **Previsione.** Fatturato previsto mese per mese nei prossimi 12 mesi, per progetto, cliente e centro di costo, accanto al fatturato registrato.

**Dentro:** milestone di progetto, piani di fatturazione nei quattro modi, rate con il loro stato, SAL interno mensile e SAL verso il cliente, pacchetti di giornate con consumo e residuo, canoni, previsione e confronto con il fatturato, esportazioni.

**Fuori:** emissione della fattura, numerazione fiscale, IVA, fattura elettronica e invio allo SdI, incassi, scadenze di pagamento e solleciti, contabilità e scritture di rettifica (ratei e risconti si mostrano come numeri, non si registrano).

## Glossario

| Termine | Significato |
| --- | --- |
| Milestone di progetto | Sviluppo, rilascio o consegna pianificati nel progetto, con data prevista e data effettiva; finiscono nel SAL. Non fanno fatturare nulla da sole |
| Piano di fatturazione | Come si fattura un progetto: uno o più **accordi** (per esempio uno a corpo per lo sviluppo e un canone per l'assistenza), con valore, tariffe e rate |
| Accordo | Una modalità di fatturazione dentro il piano: **a corpo (a rate)**, **a consuntivo**, **pacchetto di giornate**, **canone** |
| Rata (milestone di fatturazione) | Un importo da fatturare con data prevista e condizione: una data, un via libera manuale, oppure, se lo si sceglie, una milestone di progetto raggiunta o un SAL approvato |
| SAL interno | Calcolo mensile del ricavo maturato da ogni progetto con il lavoro svolto |
| SAL per il cliente | Documento con l'avanzamento delle attività e lo stato delle milestone di progetto (ed eventualmente l'importo maturato), che il cliente approva |
| Ricavo maturato | Valore del lavoro svolto fino a una data, secondo le regole dell'accordo |
| Fatture da emettere | Ricavo maturato non ancora fatturato (maturato − fatturato, se positivo) |
| Ricavo anticipato | Fatturato oltre il maturato (fatturato − maturato, se positivo), per esempio un canone fatturato in anticipo |
| Fatturato | Rate segnate come fatturate nel gestionale, con data e numero della fattura |
| Pacchetto di giornate | Giornate acquistate in anticipo, consumate con le ore approvate; ha un residuo |
| Canone | Importo fisso per periodo (mese, trimestre, anno), fatturato in anticipo o a fine periodo |

## Modalità di fatturazione

Ogni accordo ha una delle quattro modalità; un progetto può averne più di una.

| Modalità | Valore | Ricavo maturato | Rate |
| --- | --- | --- | --- |
| A corpo (a rate) | Prezzo concordato | Prezzo × avanzamento del progetto | Scritte a mano: percentuale o importo, data prevista, condizione (data, via libera manuale; a scelta milestone di progetto o SAL approvato). La somma delle rate = prezzo |
| A consuntivo | Giornate stimate × tariffa (solo previsione) | Giornate approvate × tariffa di vendita del ruolo | Una al mese, calcolata dalle ore approvate del mese chiuso |
| Pacchetto di giornate | Giornate acquistate × tariffa | Giornate consumate × tariffa del pacchetto | Di solito una all'acquisto (anticipo); oppure rate a mano |
| Canone | Importo per periodo × numero di periodi | Pro rata temporis (giorni del periodo trascorsi) | Una per periodo, in anticipo (a inizio periodo) o posticipata (a fine periodo) |

Le date delle rate non devono coincidere con quelle delle milestone di progetto: si può fatturare il 30% alla firma, il 40% a fine trimestre e il 30% a collaudo, mentre il progetto ha cinque rilasci con date proprie.

**Dall'offerta vinta.** Quando si crea il progetto da un'offerta vinta (fase 5), nasce anche la bozza del piano con un accordo del tipo dell'offerta:

- **a corpo** → accordo a corpo con il prezzo dell'offerta e una rata unica del 100% "a fine lavori", da spezzare a mano;
- **a consuntivo** → accordo a consuntivo con le tariffe di vendita scontate fotografate nell'offerta e le giornate stimate come tetto indicativo;
- **pacchetto** → accordo pacchetto con giornate e tariffe dell'offerta e una rata del 100% alla firma.

I progetti senza offerta (manutenzione evolutiva, assistenza) ricevono il piano a mano. Il piano resta modificabile: l'offerta è il punto di partenza, non un vincolo.

**Tariffe a consuntivo e pacchetto.** Se l'accordo nasce da un'offerta valgono le tariffe fotografate dell'offerta; altrimenti la tariffa di vendita del listino (del cliente o standard) alla data del lavoro, con lo sconto eventuale dell'accordo. Le giornate sono le ore approvate divise per le ore del giorno del ruolo, come nella stima dell'offerta.

## Ciclo di vita

Milestone di progetto, SAL e rate hanno tre cicli indipendenti. Una rata passa da **prevista** a **da fatturare** quando la sua condizione si avvera e a **fatturata** quando qualcuno ne registra la fattura; milestone e SAL la toccano solo se la rata è stata legata a loro. (Il disegno degli stati è nel documento su Claude.)

| Da | A | Quando | Chi |
| --- | --- | --- | --- |
| Milestone di progetto pianificata | Raggiunta | La consegna avviene (data effettiva); in ritardo se la data prevista è passata | PM |
| Rata prevista | Da fatturare | Condizione **data**: arriva la data prevista. **Via libera**: il PM o il controller la dichiara pronta. **Consuntivo**: si chiude il mese. **Canone**: inizia (anticipato) o finisce (posticipato) il periodo. Solo se legata: **milestone** di progetto raggiunta, **SAL** approvato | ToolPM, PM, controller |
| Da fatturare | Fatturata | Fattura emessa nel gestionale: data, numero e importo fatturato (uguale alla rata, o diverso con una nota) | Controller, PMSenior, PM del progetto |
| Fatturata | Da fatturare | Fattura stornata o segnata per errore, con motivo | Controller, PMSenior, PM del progetto |
| Prevista o da fatturare | Annullata | La rata non si fatturerà (accordo ridotto, rata tolta, canone che non prosegue), con motivo | PM, controller |
| SAL in bozza | Inviato | Il PM lo manda al cliente (data); da qui non si modifica | PM |
| SAL inviato | Approvato | Il cliente lo approva (data, riferimento dell'approvazione) | PM |
| SAL inviato | Contestato | Il cliente chiede correzioni (motivo); il PM prepara un nuovo SAL che sostituisce il precedente | PM |

Ogni passaggio resta nello Storico, come per offerte e consuntivi.

## Requisiti funzionali

1. **RF-01 Piano del progetto.** Ogni progetto ha al più un piano di fatturazione con uno o più accordi; ogni accordo ha modalità, nome, valore, date di inizio e fine e note. Il piano è in **bozza** finché il PM non lo conferma; da confermato, le modifiche a valore e rate restano nello storico.
2. **RF-02 Dall'offerta.** Creando il progetto da un'offerta vinta nasce la bozza del piano con un accordo del tipo dell'offerta (sezione Modalità).
3. **RF-03 Rate a corpo.** Rate con descrizione, percentuale o importo, data prevista e condizione (data o via libera manuale; a scelta milestone di progetto raggiunta o SAL approvato). La somma deve fare il valore dell'accordo per confermare il piano; altrimenti la pagina mostra la differenza.
4. **RF-04 Consuntivo mensile.** Alla chiusura di un mese (Consuntivazione › Periodi) nasce per ogni accordo a consuntivo la rata del mese, con il dettaglio per ruolo: giornate approvate, tariffa, importo. Un tetto facoltativo (giornate o importo) segnala il superamento.
5. **RF-05 Pacchetti.** Giornate acquistate, consumate (dalle ore approvate del progetto, o delle sole attività scelte) e residue; avviso a una soglia (predefinita 80%) e a pacchetto esaurito; un nuovo pacchetto si aggiunge come nuovo accordo.
6. **RF-06 Canoni.** Importo, periodicità (mensile, trimestrale, semestrale, annuale), anticipato o posticipato, dal / al (al vuoto = finché dura il progetto): le rate si generano da sole per i prossimi 12 mesi. Le rate future si possono togliere una per una, o tutte insieme mettendo una data di fine al canone.
7. **RF-07 Ricavo maturato.** Calcolo per progetto e accordo a una data (di solito fine mese), con fatturato, fatture da emettere e ricavi anticipati. Il calcolo del mese chiuso si salva come **SAL interno** e non cambia più; i mesi aperti si calcolano al momento.
8. **RF-08 SAL per il cliente.** Il PM prepara il SAL del progetto, indipendente dal piano di fatturazione: data, avanzamento per attività (proposto dalle percentuali di completamento, correggibile), milestone di progetto raggiunte e prossime, e, se lo si vuole mostrare, importo maturato e già fatturato. Ciclo bozza, inviato, approvato o contestato. Documento Word senza costi né margini.
9. **RF-09 Da fatturare.** Elenco delle rate da fatturare di tutti i progetti, con filtri (mese, cliente, centro di costo, modalità), dove controller, PMSenior e PM del progetto le segnano come fatturate (data, numero, importo); anche più rate insieme.
10. **RF-10 Previsione.** Fatturato previsto per mese nei prossimi 12 mesi (rate previste e da fatturare per data; consuntivi stimati dalle allocazioni del Pianificatore), accanto al fatturato registrato dei 12 mesi passati; per progetto, cliente, centro di costo.
11. **RF-11 Scheda del progetto.** Nella scheda costi del progetto (Consuntivazione) i numeri della fatturazione: valore del piano, maturato, fatturato, da fatturare, residuo dei pacchetti.
12. **RF-12 Esportazioni.** Excel e CSV di da fatturare, ricavo maturato e previsione; Word del SAL per il cliente; rendiconto mensile in Excel degli accordi a consuntivo (giornate per ruolo e attività).
13. **RF-13 Riservatezza.** Importi solo a chi vede gli euro del progetto (come per la scheda costi); il TL vede giornate e avanzamento, mai importi.
14. **RF-14 Milestone di progetto.** Il PM pianifica le milestone del progetto (sviluppi, rilasci, consegne) con nome, descrizione, attività coinvolte, data prevista; le segna raggiunte con la data effettiva. Sono separate dalle rate: elenco nella scheda del progetto, con quelle in ritardo evidenziate, e nel SAL.
15. **RF-15 Legame facoltativo.** Una rata a corpo può essere legata a una milestone di progetto o a un SAL: diventa da fatturare quando la milestone è raggiunta o il SAL approvato. Senza legame la rata segue solo la sua data o il via libera manuale. Per il SAL, che nasce dopo il piano, nel piano si sceglie la condizione "Al SAL approvato" e nella bozza del SAL si spuntano le rate che quel SAL sblocca; se il cliente lo contesta, le rate tornano libere e passano al nuovo SAL che lo sostituisce.

## Calcoli

Il ricavo maturato si calcola per accordo a una data D e si somma sul progetto; le fatture da emettere sono la parte maturata non ancora fatturata.

- A corpo: M = P × a(D)
- Consuntivo: M = Σ per ruolo (ore approvate / ore del giorno del ruolo) × t
- Pacchetto: M = min(giornate consumate, giornate acquistate) × t
- Canone: M = Σ per periodo c × giorni trascorsi / giorni del periodo
- Da emettere = max(M − F, 0); Anticipato = max(F − M, 0)

P = prezzo dell'accordo; a(D) = avanzamento del progetto alla data D (percentuale di completamento inserita dal PM, decisione 2); t = tariffa di vendita giornaliera; c = canone del periodo; F = fatturato fino a D. Le ore contano solo se approvate e del progetto (o delle attività dell'accordo). Importi in centesimi, arrotondati al centesimo per riga.

**Esempio.** "Portale ordini", a corpo 30.000 €, con tre rate: 30% alla firma, 40% il 31 marzo, 30% legata alla milestone di progetto "Collaudo". Il progetto ha anche due rilasci intermedi, che non fanno fatturare nulla.

| A fine mese | Avanzamento | Maturato | Fatturato | Da emettere | Anticipato |
| --- | --- | --- | --- | --- | --- |
| Gennaio | 20% | 6.000,00 € | 9.000,00 € (rata 1) | 0 | 3.000,00 € |
| Febbraio | 55% | 16.500,00 € | 9.000,00 € | 7.500,00 € | 0 |
| Marzo | 70% | 21.000,00 € | 21.000,00 € (rata 2, data del 31 marzo) | 0 | 0 |

A febbraio il PM presenta al cliente il SAL al 55% con il primo rilascio raggiunto: il SAL non tocca le rate. La rata 2 da 12.000 € diventa da fatturare il 31 marzo per la sua data; la rata 3 da 9.000 € aspetta che il PM segni raggiunta la milestone "Collaudo".

**A consuntivo**, un mese con 18,5 giornate SVS approvate a 380 € e 4 giornate PM a 520 € matura 7.030 + 2.080 = 9.110,00 €, che alla chiusura del mese diventano la rata del mese.

## Profili e permessi

Il PM gestisce piano e SAL dei suoi progetti, controller, PMSenior e PM del progetto segnano il fatturato, il TL non vede importi. Nessun ruolo nuovo. Le milestone di progetto le gestiscono il PM del progetto e i PMSenior; le legge chiunque veda il progetto, TL compresi.

| Profilo | Piano e rate | SAL per il cliente | Da fatturare | Maturato e previsione | Importi |
| --- | --- | --- | --- | --- | --- |
| PM del progetto | Crea, modifica, conferma; dà il via libera alle rate | Prepara, invia, registra l'esito | Vede le rate dei suoi progetti e le **segna fatturate** | Dei suoi progetti | Sì, dei suoi progetti |
| PMSenior | Come il PM, su tutti i progetti | Come il PM, su tutti i progetti | Vede tutto e **segna fatturato** | Tutti i progetti | Sì |
| Controller | Legge; corregge il piano confermato | Legge | **Segna fatturato** e lo storna | Tutti i progetti | Sì |
| Commerciale | Legge i piani dei progetti dei suoi clienti | Legge | Legge | Dei suoi clienti | Sì, sui progetti dei suoi clienti |
| TL del progetto | Legge rate e date, senza importi | Legge l'avanzamento, senza importi | No | Solo giornate (consuntivo e pacchetti) | No |

I permessi sono regole pure in `src/permessi/regole.ts`: globale `vedereFatturazione`; per progetto `gestisceFatturazione` (PM del progetto o PMSenior), `segnaFatturato` (controller, PMSenior, PM del progetto) e `vedeEuroFatturazione`. "Commerciale dei suoi clienti" vuol dire responsabile di almeno un'offerta del cliente: decisione 9.

## Modello dei dati

Cinque collection nuove, tutte con i campi di tracciamento (`creatoIl`, `creatoDa`, `modificatoIl`, `modificatoDa`) e importi in centesimi; una migrazione `012-fatturazione` le crea con validatori e indici e aggiunge il parametro `fatturazione`.

| Collection | Cosa contiene | Campi principali |
| --- | --- | --- |
| `milestone_progetto` | Le milestone di progetto (sviluppi, rilasci, consegne), separate dalla fatturazione | `progettoId`, `numero`, `nome`, `descrizione`, `attivitaIds[]`, `dataPrevista`, `dataEffettiva`, `stato` (pianificata, raggiunta, annullata), `versione` |
| `piani_fatturazione` | Un piano per progetto, con i suoi accordi | `progettoId` (unico), `offertaId`, `stato` (bozza, confermato), `accordi[]`: `_id`, `modalita` (corpo, consuntivo, pacchetto, canone), `nome`, `valoreCentesimi`, `dal`, `al`, `tariffe[]` (ruolo, centesimi al giorno), `scontoPercento`, `attivitaIds[]`, `giornateAcquistate`, `tettoGiornate`, `canone` (importo, periodicità, anticipato), `note`, `versione` |
| `rate` | Le rate (milestone di fatturazione) di tutti gli accordi | `progettoId`, `pianoId`, `accordoId`, `numero`, `descrizione`, `importoCentesimi`, `percentuale`, `dataPrevista`, `condizione` (data, viaLibera, consuntivo, canone, milestone, sal), `milestoneId` e `salId` (solo se legata), `periodo`, `dettaglio[]` (per i consuntivi: ruolo, giornate, tariffa, importo), `stato`, `prontaIl`, `fattura` (data, numero, importo, nota), `annullamento` (motivo), `versione` |
| `sal` | I SAL per il cliente, per progetto | `progettoId`, `numero`, `data`, `avanzamento[]` (attività, percentuale), `percentualeComplessiva`, `milestone[]` (milestone di progetto con stato e date alla data del SAL), `mostraImporti`, `maturatoCentesimi`, `fatturatoCentesimi`, `rateIds` (rate "Al SAL approvato" scelte), `note`, `stato` (bozza, inviato, approvato, contestato), `inviatoIl`, `esito` (data, riferimento o motivo), `sostituisce` |
| `maturato_mensile` | Il SAL interno dei mesi chiusi, una riga per progetto e accordo | `mese` (AAAA-MM), `progettoId`, `accordoId`, `centroCostoId`, `clienteId`, `maturatoCentesimi`, `fatturatoCentesimi`, `daEmettereCentesimi`, `anticipatoCentesimi`, `avanzamento`, `giornate`, `calcolatoIl` |

Indici: `rate` per stato e data prevista e per progetto; `maturato_mensile` unico su mese + progetto + accordo; `sal` e `milestone_progetto` per progetto e numero. Lo Storico registra piani, rate e SAL come già fa per le offerte.

## API e pagine

Nuovo modulo `src/fatturazione/` sotto `/api/fatturazione` e nuova sezione **Fatturazione** nel menu (`/toolpm/fatturazione`, codice in `frontend/src/app/fatturazione/`).

| Metodo | Percorso | Chi | Cosa fa |
| --- | --- | --- | --- |
| GET, POST, PUT | `/progetti/:id/milestone`, `/milestone/:id` | chi vede il progetto (lettura); PM del progetto, PMSenior | Milestone di progetto: elenco, nuova, modifica (con `versione`) |
| POST | `/milestone/:id/raggiunta` | PM del progetto, PMSenior | Segna la milestone raggiunta (data effettiva); rende da fatturare le rate legate a lei |
| GET | `/piani` | `vedereFatturazione` | Progetti visibili con stato del piano e conto delle rate (pagina "Piani di fatturazione") |
| GET | `/progetti/:id/piano` | chi vede il progetto | Piano con accordi, rate e totali (importi tolti a chi non vede gli euro) |
| PUT | `/progetti/:id/piano` | PM del progetto, PMSenior | Salva la bozza (con `versione`, 409 se cambiata) |
| POST | `/progetti/:id/piano/conferma` | PM del progetto, PMSenior | Conferma il piano dopo i controlli (somma delle rate, date) |
| POST | `/rate/:id/pronta` | PM del progetto, PMSenior, controller | Via libera manuale: la rata diventa da fatturare |
| POST | `/rate/:id/fatturata` | controller, PMSenior, PM del progetto | Segna fatturata (data, numero, importo, nota); anche `/rate/fatturate` per più rate |
| POST | `/rate/:id/storno`, `/rate/:id/annulla`, `/rate/:id/ripristina` | controller, PMSenior, PM del progetto | Riporta a da fatturare; toglie con il motivo; rimette una rata tolta |
| GET | `/rate?stato=&mese=&cliente=&centroCosto=&modalita=&formato=` | `vedereFatturazione` | Da fatturare e scadenzario; con `formato` Excel o CSV |
| GET, POST | `/progetti/:id/sal`, `/sal/:id/{invio,esito}` | PM del progetto, PMSenior | SAL per il cliente e il suo ciclo |
| GET | `/sal/:id/esporta?formato=docx` | chi vede il progetto (importi solo se mostrati e visibili) | SAL in Word, senza costi né margini |
| GET | `/maturato?mese=&raggruppa=progetto\|cliente\|centroCosto&formato=` | `vedereFatturazione` | Ricavo maturato, fatturato, da emettere, anticipato |
| GET | `/previsione?da=&mesi=&raggruppa=&formato=` | `vedereFatturazione` | Fatturato registrato dei mesi passati e previsto dal mese in corso, nel periodo scelto (di base 12 mesi indietro e 12 avanti, fino a 36 mesi) |

| Pagina | Percorso | Cosa mostra |
| --- | --- | --- |
| Inizio | `/fatturazione` | Le funzioni del profilo, il totale da fatturare del mese |
| Piani di fatturazione | `/fatturazione/progetti` | Progetti con lo stato del piano, gli accordi, il valore e il conto delle rate |
| Milestone di progetto | sezione della pagina del progetto (Anagrafiche › Progetti), sotto le attività | Milestone pianificate e raggiunte, quelle in ritardo evidenziate; le rate legate a ciascuna |
| Piano di fatturazione | `/fatturazione/progetti/:id` | Accordi, rate con stato e condizione, pacchetti con consumo e residuo; anche dalla scheda del progetto |
| SAL | `/fatturazione/sal/:id` | Avanzamento per attività, milestone di progetto, importi facoltativi, ciclo e Word |
| Da fatturare | `/fatturazione/da-fatturare` | Rate pronte per la fattura, con selezione multipla per segnarle fatturate |
| Ricavo maturato | `/fatturazione/maturato` | Tabella per progetto, cliente o centro di costo a fine mese |
| Previsione | `/fatturazione/previsione` | Grafico a barre del periodo scelto (di base 24 mesi: 12 passati fatturati, 12 futuri previsti) e tabella per progetto, cliente o centro di costo |

## Decisioni confermate

Tutte e quindici le decisioni sono confermate (09/12/2026); la 3 e la 7 con le modifiche chieste.

| # | Questione | Decisione |
| --- | --- | --- |
| 1 | Cosa vuol dire "solo previsione" con "solo fatturato" | ToolPM pianifica e non emette fatture; si segnano a mano le rate fatturate (data, numero, importo) per confrontare previsto e fatturato. Niente incassi |
| 2 | Avanzamento per il maturato a corpo | La percentuale di completamento del progetto inserita dal PM (già usata dall'EVM) |
| 3 | Chi segna il fatturato | Il controller, i PMSenior e il PM del progetto (solo sui suoi progetti); nessun ruolo nuovo di amministrazione |
| 4 | Quando nasce la rata del consuntivo | Alla chiusura del mese in Consuntivazione › Periodi, con le sole ore approvate |
| 5 | Tariffe di consuntivo e pacchetti | Quelle fotografate nell'offerta, se c'è; altrimenti listino del cliente o standard alla data del lavoro, meno lo sconto dell'accordo |
| 6 | Giornate oltre il pacchetto | Si segnalano e non si fatturano da sole: il PM aggiunge un nuovo pacchetto o un accordo a consuntivo |
| 7 | Rate dei canoni | Generate da sole 12 mesi avanti e aggiornate a ogni modifica del canone; le rate future si possono togliere una per una, o tutte insieme chiudendo il canone con una data di fine |
| 8 | Previsione dei consuntivi futuri | Allocazioni del Pianificatore × tariffe dell'accordo; senza allocazioni, la media degli ultimi 3 mesi |
| 9 | Cosa vede il commerciale | I progetti dei clienti di cui è responsabile di almeno un'offerta |
| 10 | SAL interno dei mesi chiusi | Calcolato e salvato alla chiusura del mese; se il mese si riapre si ricalcola alla nuova chiusura |
| 11 | Struttura del piano | Un piano per progetto con più accordi (es. sviluppo a corpo + assistenza a canone) |
| 12 | SAL dei progetti a consuntivo | Il SAL per il cliente resta disponibile per ogni progetto; per gli accordi a consuntivo si aggiunge il rendiconto mensile in Excel (giornate per ruolo e per attività) da allegare alla fattura |
| 13 | Milestone di progetto e milestone di fatturazione | Due pianificazioni separate. Le milestone di progetto (sviluppi, consegne) finiscono nel SAL; le rate hanno date e condizioni proprie |
| 14 | Legame tra una rata e una milestone di progetto o un SAL | Facoltativo, scelto rata per rata; di base nessun legame (la rata segue la sua data o il via libera manuale) |
| 15 | Dove si gestiscono le milestone di progetto | Nella pagina del progetto (Anagrafiche › Progetti, sezione sotto le attività: la pagina non ha linguette), perché servono anche senza fatturazione; la Fatturazione le legge |

## Fuori perimetro

- Emissione delle fatture, numerazione fiscale, IVA, fattura elettronica e SdI: restano nel gestionale. Un collegamento automatico (importare numero e data delle fatture) si potrà valutare in seguito.
- Incassi, scadenze di pagamento, insoluti e solleciti.
- Scritture contabili di ratei e risconti: ToolPM mostra i numeri (da emettere, anticipato), la contabilità li registra.
- Valute diverse dall'euro.
- Attività del progetto indicate già nell'offerta (aperta in fase 5): se verrà fatta, le milestone di progetto potranno nascere da quelle attività.
- **Richieste evolutive**, la sezione successiva: userà piani e rate di questa sezione per le richieste fatturate a parte.
