# Guida alla Fatturazione e SAL

Guida d'uso della sezione **Fatturazione e SAL** (fase 6): come si pianificano le milestone dei progetti e le rate di fatturazione,
come una rata diventa da fatturare e poi fatturata, come si legge il ricavo maturato, come si prepara un SAL per il cliente e come si
guarda la previsione. Le regole complete sono in [analisi-fatturazione.md](analisi-fatturazione.md), le scelte di realizzazione in
[piano-fase6.md](piano-fase6.md).

ToolPM **non emette fatture** e non segue gli incassi: le fatture si emettono nel gestionale e qui se ne registrano i riferimenti
(numero, data, importo). Serve a sapere cosa fatturare, quando, e quanto ricavo hanno maturato i progetti.

Si entra da **Fatturazione e SAL** nel menu in alto (`/toolpm/fatturazione`). La pagina iniziale mostra solo le funzioni del proprio
profilo.

## Chi fa cosa

| Profilo | Quali progetti | Cosa può fare | Importi |
|---|---|---|---|
| PM | Quelli di cui è PM | Milestone, piano di fatturazione, via libera alle rate, SAL; segna le fatture emesse e le storna | Sì |
| PMSenior | Tutti | Come il PM | Sì |
| Controller | Tutti | Segna le fatture emesse e le storna, toglie rate, corregge un piano già confermato; legge tutto | Sì |
| Commerciale | Quelli dei clienti di cui è responsabile di almeno un'offerta | Legge piani, rate, maturato, SAL e previsione | Sì |
| TL | Quelli di cui è TL | Legge milestone, piani, maturato e SAL | **Mai**: solo date, giornate e percentuali, anche nei file scaricati |

Le risorse senza abilitazione non vedono la sezione.

## Milestone di progetto

Le milestone sono le tappe del progetto (rilasci, consegne, collaudi) e **non** sono rate di fatturazione: si pianificano a parte e
finiscono nei SAL. Si gestiscono nella pagina del progetto, **Anagrafiche › Progetti › il progetto**, sezione *Milestone di progetto*
(PM del progetto e PMSenior):

- **Aggiungi**: nome, data prevista, descrizione e, se servono, le attività che la compongono.
- **Raggiunta**: con la data effettiva (di solito oggi, mai futura). La pagina dice se è arrivata in ritardo.
- **Annulla**, con il motivo, e **Riporta a pianificata**.
- Una milestone non raggiunta con la data passata è segnata *in ritardo*.

Una rata può essere legata a una milestone (vedi sotto): allora la milestone raggiunta rende da fatturare la rata. Una milestone con
rate legate non si annulla (prima si cambia la condizione della rata nel piano) e, se una rata legata è già fatturata, non torna
pianificata.

## Il piano di fatturazione

Ogni progetto ha **un** piano di fatturazione con uno o più **accordi**. Si apre da **Fatturazione › Piani di fatturazione** o dalla
pagina del progetto ("Piano di fatturazione →"). Quando un'offerta vinta diventa progetto, il piano nasce già in bozza con l'accordo
dell'offerta (a corpo, a consuntivo con le tariffe dell'offerta, o pacchetto).

### Gli accordi

| Modalità | Cosa si scrive | Le rate |
|---|---|---|
| **A corpo** | Valore | A mano, in percentuale o in importo; devono fare il valore |
| **A consuntivo** | Valore stimato, tariffe giornaliere per ruolo, sconto, tetti facoltativi (giornate o importo), attività | Nascono da sole alla chiusura di ogni mese |
| **Pacchetto** | Valore e giornate acquistate, attività | A mano (di solito all'acquisto) |
| **Canone** | Importo, periodicità, dal / al | Nascono da sole, una per periodo, fino a 12 mesi avanti |

Per i consuntivi vale la tariffa scritta nell'accordo per quel ruolo; se il ruolo non c'è, quella del listino di vendita alla data del
lavoro, meno lo sconto dell'accordo. Le **attività** di un accordo a consuntivo o pacchetto dicono quali ore gli appartengono: se due
accordi a ore non ne indicano, le stesse ore contano per entrambi e la pagina lo segnala.

### Le rate e le condizioni

Ogni rata scritta a mano ha una **condizione**, cioè quando diventa da fatturare:

- **A una data**: arriva la data prevista.
- **Al via libera**: quando il PM lo dà.
- **Legata a una milestone**: quando la milestone è raggiunta.
- **Al SAL approvato**: quando il cliente approva il SAL che la sblocca (vedi *SAL per il cliente*).

Il legame con una milestone o un SAL è sempre una scelta: senza, la rata segue la sua data o il via libera.

### Conferma

Il piano si **conferma** quando le rate fanno il valore di ogni accordo; finché non manca nulla la pagina dice quanto resta. Solo le
rate dei piani confermati entrano nel ciclo. Un piano confermato si può ancora correggere (PM, PMSenior, controller), purché resti
coerente; le rate già da fatturare o fatturate non si toccano.

**Canoni.** Le rate future di un canone si tolgono una per una con il motivo (**Togli**, poi **Rimetti** se serve), oppure si chiude il
canone indicando la data *al*: il canone non deve per forza andare avanti 12 mesi.

## Da fatturare

Una rata di un piano confermato diventa **da fatturare**:

- da sola, ogni notte (e all'avvio del sistema), quando arriva la sua data: rate a data e dei canoni;
- quando la milestone legata è raggiunta, o il SAL che la sblocca è approvato;
- con il **Via libera** del PM o di un PMSenior (anche per anticipare una rata a data);
- alla chiusura del mese, per i consuntivi (vedi sotto).

La pagina **Fatturazione › Da fatturare** elenca le rate, di base quelle da fatturare, con i filtri per stato, mese, cliente, centro
di costo, modalità e testo. Emessa la fattura nel gestionale:

1. **Fatturata** sulla riga: data della fattura (mai futura), numero, importo. L'importo è quello della rata; se è diverso serve una
   **nota** che lo spieghi.
2. Più rate dello stesso cliente su una sola fattura: spunta le righe e **Segna fatturate su una fattura**. Vanno tutte o nessuna.
3. **Storna** una fattura annullata con nota di credito: la rata torna da fatturare e la fattura resta nella sua storia.
4. **Togli** una rata che non si fatturerà più, con il motivo.

Possono segnare fatture e storni il controller, i PMSenior e il PM del progetto.

## Chiusura del mese, consuntivi e SAL interno

Quando il controller chiude un mese in **Consuntivazione › Periodi**, nella stessa operazione:

- per ogni accordo a consuntivo con ore approvate nel mese nasce la rata **"Consuntivo di …"**, già da fatturare, con le giornate,
  la tariffa e l'importo di ogni ruolo;
- si salva il **SAL interno** del mese di tutti i progetti con un piano confermato: maturato, fatturato, da emettere e anticipato di
  ogni accordo. Da lì non cambia più.

Riaprendo il mese, rate dei consuntivi e SAL interno di quel mese si tolgono e si rifanno alla nuova chiusura. Se la rata del
consuntivo è già fatturata il mese non si riapre: prima va stornata.

## Ricavo maturato

**Fatturazione › Ricavo maturato** mostra, per un mese, quanto ricavo hanno maturato i progetti con il lavoro svolto e come si
confronta con il fatturato, per progetto (con gli accordi), cliente o centro di costo:

| Modalità | Maturato |
|---|---|
| A corpo | Valore × percentuale di completamento del progetto alla data |
| A consuntivo | Giornate approvate × tariffa del ruolo |
| Pacchetto | Giornate consumate (fino a quelle acquistate) × prezzo della giornata |
| Canone | Importo di ogni periodo in proporzione ai giorni trascorsi |

- **Da emettere** = maturato non ancora fatturato; **anticipato** = fatturato oltre il maturato.
- Un mese **chiuso** mostra il SAL interno salvato; un mese **aperto** è calcolato al momento (il mese in corso a oggi).
- Gli **avvisi** segnalano un avanzamento fermo da più di 31 giorni, ruoli senza tariffa, tetti superati, pacchetti consumati
  oltre l'80% o oltre le giornate acquistate.

La percentuale di completamento del progetto si aggiorna nella pagina del progetto (*Stato e completamento*). È volutamente separata
dalle ore lavorate: si può lavorare senza far avanzare il progetto.

Gli stessi numeri del progetto, con il consumo dei pacchetti e le rate per stato, sono nella pagina del piano (riquadro *Ricavo
maturato del mese*) e nella scheda costi del progetto (riquadro *Fatturazione*). Da lì si scarica anche il **rendiconto** del mese
degli accordi a consuntivo: giornate per ruolo con tariffa e importo, e per attività.

## SAL per il cliente

Il SAL (stato avanzamento lavori) è il documento con cui si presenta al cliente l'avanzamento del progetto. Si prepara da
**Fatturazione › SAL per il cliente**, o dal piano con "SAL per il cliente →", premendo **Prepara il SAL** (PM del progetto e
PMSenior; un solo SAL in bozza o inviato per volta).

1. **Bozza**: la pagina propone le attività non chiuse con la loro percentuale e la percentuale del progetto come avanzamento
   complessivo; si correggono, si tolgono o aggiungono attività, si scrivono le note. Le milestone compaiono come stanno alla data
   del SAL: raggiunte, da raggiungere, in ritardo.
2. A scelta: **Mostra al cliente maturato e fatturato** e le **rate "Al SAL approvato"** che il SAL sblocca.
3. **Inviato al cliente…** con la data: da qui non si modifica più; milestone e importi restano quelli del giorno del SAL.
4. L'esito: **Approvato…** (con un riferimento, per esempio la mail del cliente): le rate scelte diventano da fatturare. Oppure
   **Contestato…** con il motivo: le rate tornano libere e **Prepara il nuovo SAL** crea quello che lo sostituisce, con lo stesso
   contenuto e le stesse rate.

**Scarica › Word** dà il documento per il cliente: avanzamento, milestone, note e, se scelti, gli importi. Mai costi né margini; a chi
non vede gli importi, nemmeno quelli.

## Previsione

**Fatturazione › Previsione** mette accanto il fatturato registrato e quello previsto, per progetto, cliente o centro di costo. Di base
mostra 12 mesi indietro e 12 avanti; con **Dal** e **Mesi** (fino a 36) e le frecce di un anno si guarda qualsiasi periodo.

- Mesi passati: le fatture registrate, per data della fattura.
- Dal mese in corso: le rate previste e da fatturare alla loro data (quelle in ritardo nel mese in corso; quelle legate a una
  milestone senza data alla data della milestone), le fatture già emesse nel mese in corso, i **consuntivi stimati** dei mesi non
  ancora chiusi: dalle allocazioni del Pianificatore valorizzate con le tariffe o, senza allocazioni, dalla media degli ultimi 3 mesi.
- Le rate **senza data** (via libera, SAL) stanno in una colonna a parte, fuori dai totali dei mesi.

Il grafico impila fatturato (blu), rate previste (arancio) e consuntivi stimati (acqua); passando sopra una barra si leggono le parti.
Riepilogo, tabella e file scaricati hanno gli stessi totali.

## Scaricare

| Dove | File |
|---|---|
| Da fatturare | Excel o CSV dell'elenco filtrato, con il totale |
| Ricavo maturato | Excel o CSV del mese, con gli accordi e gli avvisi |
| Piano (riquadro del mese) e scheda costi | Rendiconto del mese degli accordi a consuntivo, in Excel |
| SAL | Word per il cliente |
| Previsione | Excel o CSV del periodo, con una colonna per mese |

Chi non vede gli importi scarica gli stessi file senza importi.

## Storico

Ogni modifica di milestone, piani, rate e SAL resta in **Consuntivazione › Storico**: chi, quando, cosa è cambiato. Si filtra per
*Milestone di progetto*, *Piano di fatturazione*, *Rata di fatturazione* e *SAL per il cliente*. I passaggi fatti dal sistema (rate
diventate da fatturare di notte) portano l'utente `sistema:fatturazione`.

## Domande frequenti

**Perché una rata a data non è ancora da fatturare?** Il piano non è confermato, oppure il passaggio notturno non è ancora avvenuto:
succede alle 2:30 e all'avvio del sistema. Si può sempre dare il via libera a mano.

**Ho emesso una fattura di importo diverso dalla rata.** Scrivi l'importo vero e una nota che spieghi la differenza (sconto,
arrotondamento, accordo col cliente).

**Il cliente ha contestato il SAL: devo rifare tutto?** No: dal SAL contestato premi *Prepara il nuovo SAL*; il contenuto e le rate
scelte passano al nuovo, che lo sostituisce.

**Non riesco a riaprire un mese.** La rata del consuntivo di quel mese è già fatturata: stornala in *Da fatturare*, riapri il mese,
correggi e richiudi.

**Le ore oltre il pacchetto si fatturano?** Non da sole: il ricavo maturato le segnala. Aggiungi un nuovo pacchetto o un accordo a
consuntivo nel piano.

**Il TL vede il piano ma non gli importi: è giusto?** Sì. Il TL legge date, giornate, percentuali, milestone e SAL senza alcun
importo, in pagina e nei file.
