# Guida alle Offerte e preventivi

Guida d'uso della sezione **Offerte e preventivi** (fase 5): come si prepara una stima, come la si trasforma in un'offerta approvata e
inviata al cliente, come si registra l'esito e come l'offerta vinta diventa un progetto. Le regole complete sono in
[analisi-offerte.md](analisi-offerte.md), le scelte di realizzazione in [piano-fase5.md](piano-fase5.md).

Si entra da **Offerte e preventivi** nel menu in alto (`/toolpm/offerte`). La pagina iniziale mostra solo le funzioni del proprio profilo.

## Chi fa cosa

| Profilo | Cosa può fare | Euro (costi, prezzi, margini) |
|---|---|---|
| Commerciale | Crea offerte, ne è responsabile, le porta fino all'esito; vede tutte le offerte | Sì, su tutte le offerte |
| PM | Crea offerte e ne è responsabile; vede quelle in cui è responsabile o stimatore e quelle dei progetti di cui è PM | Sì, dove è responsabile e sulle offerte dei suoi progetti |
| PMSenior | Tutto quello che fa il commerciale; **approva o respinge** le revisioni, anche quelle che ha preparato lui; gestisce il listino | Sì, su tutte le offerte |
| Controller | Vede tutte le offerte in sola lettura; gestisce il listino | Sì, su tutte le offerte |
| TL (stimatore) | Stima i giorni delle offerte su cui è invitato | **Mai**: né in pagina, né nelle risposte, né nei file scaricati |

Il PM del progetto nato da un'offerta la legge per intero, euro compresi, ma non la modifica: gli serve per conoscere il perimetro venduto.

## Il listino di vendita

**Listino di vendita** (commerciali, PM, PMSenior e controller la leggono; PMSenior e controller la modificano) contiene la tariffa
giornaliera di vendita di ogni ruolo professionale:

- **Standard**, valida per tutti i clienti, e **per cliente**, che per quel cliente prende il posto della standard.
- Ogni tariffa ha un periodo di validità (dal / al). Due periodi dello stesso ruolo e dello stesso cliente non si sovrappongono.
- Accanto alla vendita la pagina mostra il **costo giornaliero** del ruolo (tariffa di costo ordinaria × ore del giorno), il periodo
  della tariffa di costo usata e il **margine della giornata**. Le tariffe di costo si gestiscono in **Consuntivazione › Tariffe**
  (il collegamento è nella pagina).
- I ruoli **senza tariffa** di vendita o di costo sono segnalati: un'offerta che li usa non può andare in approvazione.

Ogni creazione, modifica o cancellazione di una tariffa di vendita resta nello **Storico**. Le revisioni già approvate tengono le
tariffe del giorno in cui sono andate in approvazione: un cambio di listino non le tocca.

## Preparare un'offerta

### Nuova offerta

1. Da **Offerte** premi **Nuova offerta**.
2. Compila i dati: cliente, titolo, descrizione, **tipo** (a corpo, a consuntivo, pacchetto di giornate), data della richiesta,
   scadenza per la risposta, validità in giorni (proposta dai parametri, di solito 60), centro di costo previsto.
3. Il responsabile sei tu; un PMSenior può sceglierne un altro tra commerciali, PM e PMSenior.
4. In **Stimatori** aggiungi le persone che devono stimare i giorni (di solito i TL). Non vedranno mai euro.

L'offerta riceve un numero progressivo dell'anno, `OFF-2026-0001`, e nasce con la **revisione 1 in bozza**.

### La stima

Nella linguetta **Stima**:

- La stima è fatta di **gruppi** (le parti del lavoro: analisi, sviluppo, collaudo...) e, in ogni gruppo, di **voci** con ruolo,
  giorni (anche mezze giornate) e descrizione. **+ Gruppo** e **+ Voce** aggiungono righe; si possono riordinare ed eliminare.
- La **contingenza** in percentuale si aggiunge ai giorni stimati: il totale mostra i giorni con la contingenza.
- Tutto si **salva da solo** mentre scrivi. Se nel frattempo un altro ha salvato la stessa bozza, la pagina lo dice: premi **Ricarica**
  e rifai la modifica.
- **Totali per ruolo**: giorni, giorni con contingenza e, per chi vede gli euro, costo e prezzo da listino.
- Il riquadro **Costo, prezzo e margine** (solo per chi vede gli euro) mostra costo stimato, prezzo da listino, **sconto**,
  **prezzo dell'offerta** e **margine** in euro e in percentuale. Nelle offerte **a corpo** il prezzo calcolato è una proposta:
  inserisci il **prezzo a corpo** deciso. Sotto il margine minimo (dai parametri, di solito 25%) compare un avviso.
- Le **condizioni** (pagamenti, esclusioni...) finiscono nel documento d'offerta.

Gli stimatori modificano solo gruppi e voci; contingenza, sconto, prezzo e condizioni sono del responsabile (e dei PMSenior).

## Dall'approvazione all'esito

La **barra di stato** in cima alla pagina dell'offerta mostra lo stato e solo i pulsanti che puoi usare in quel momento.

| Stato | Pulsante | Chi | Cosa succede |
|---|---|---|---|
| Bozza | **Invia in approvazione** | responsabile, PMSenior | Controlla che la stima sia completa (voci, tariffe di costo; a consuntivo e a pacchetto anche di vendita; a corpo il prezzo deciso). Se manca qualcosa la barra elenca i problemi. Le tariffe e i totali vengono **fotografati** |
| In approvazione | **Approva** / **Respingi** | un PMSenior (anche chi l'ha preparata) | Approvando sotto il margine minimo serve una nota. Respingendo serve il motivo: la revisione torna in bozza con il motivo in evidenza |
| Approvata | **Segna inviata al cliente** | responsabile, PMSenior | Con la data d'invio (non nel futuro). Da qui parte la validità e la revisione non si modifica più |
| Inviata | **Nuova revisione** | responsabile, PMSenior | Crea la revisione successiva in bozza, copia dell'ultima, con i totali ricalcolati alle tariffe di oggi; la precedente diventa *superata* |
| Inviata | **Vinta** / **Persa** | responsabile, PMSenior | Persa chiede un motivo tra quelli dei parametri |
| Qualsiasi stato aperto | **Ritira** | responsabile, PMSenior | L'offerta si chiude senza esito |

Un'offerta chiusa (vinta, persa, ritirata) non si modifica più. L'elenco segnala come **Scaduta** l'offerta inviata oltre la validità.

Nella linguetta **Revisioni** trovi tutte le revisioni con stato, data d'invio, giorni e (per chi vede gli euro) prezzo e margine;
scegliendone due vedi il **confronto** per gruppo, per ruolo e nei totali.

## Dall'offerta vinta al progetto

Quando segni un'offerta **Vinta** si apre la pagina **Nuovo progetto dall'offerta vinta** (ci si torna anche con **Crea il progetto**
nella barra di stato):

- Il **codice** proposto è quello del cliente con anno e progressivo dell'offerta; si può cambiare.
- Titolo, descrizione e cliente vengono dall'offerta; scegli il **centro di costo** e il **PM** (tra PM e PMSenior collegati a una risorsa).
- Le **stime manageriali** del progetto sono i giorni con contingenza e il costo stimato della revisione inviata.
- Il progetto nasce **In valutazione** e **senza attività**: le attività le definisce il PM.

Premi **Crea il progetto**. Il collegamento si fa una volta sola: un secondo tentativo, anche contemporaneo, viene rifiutato. La barra
di stato dell'offerta mostra poi il codice del progetto, e la scheda costi del progetto (Consuntivazione) riporta ricavo, costo e
margine previsti dall'offerta.

## Elenco e pipeline

**Offerte** (`/toolpm/offerte/elenco`) mostra le offerte che puoi vedere.

- **Filtri**: stato (anche *Aperte* o *Chiuse*), cliente, responsabile, tipo, periodo (sulla data di creazione), testo su numero e
  titolo. **Togli i filtri** li azzera.
- **Pipeline**, nei riquadri sopra la tabella, sulle offerte filtrate:
  - per ogni stato aperto (bozza, in approvazione, approvata, inviata) numero, giorni e valore;
  - totale delle aperte;
  - **tasso di successo** per numero (vinte su vinte + perse) e per valore.
- **In scadenza nei prossimi 14 giorni**: per le offerte non ancora inviate la scadenza della risposta, per le inviate la fine della
  validità; quelle già passate sono in cima.
- Chi non vede gli euro (il TL) vede solo numeri e giorni.

Il riquadro **Pipeline** della pagina iniziale apre l'elenco già filtrato sulle offerte aperte.

## Scaricare

| Dove | Cosa | Per chi |
|---|---|---|
| Elenco › **Scarica** | Elenco in Excel o CSV, con i filtri della pagina | Tutti; prezzo e margine solo a chi li vede |
| Pagina dell'offerta › **Scarica** | **Stima in Excel**: fogli *Stima* (gruppi e voci) e *Per ruolo*; per chi vede gli euro anche costi, prezzi da listino e il foglio *Prezzo e margine* | Tutti; al TL "solo giorni" |
| Pagina dell'offerta › **Scarica** | **Documento d'offerta in Word** da una revisione approvata, inviata o superata: oggetto e perimetro, giornate per parte del lavoro, condizioni economiche, condizioni, validità | Chi vede gli euro dell'offerta |

Il documento d'offerta **non contiene mai costi né margini**. Le condizioni economiche dipendono dal tipo:

- **a corpo**: il prezzo complessivo;
- **a consuntivo**: per ogni figura la tariffa giornaliera di vendita (già scontata) e le giornate stimate, più l'importo stimato;
- **pacchetto di giornate**: giornate e tariffa per figura e il prezzo del pacchetto.

Il documento è un modello pulito, pensato per essere rifinito in Word prima dell'invio.

## Storico

Nella pagina **Consuntivazione › Storico** (controller e PMSenior) scegliendo **Offerta** o **Stima dell'offerta** trovi:

- creazione e modifiche dei dati dell'offerta;
- ogni salvataggio della stima, con le differenze di giorni, gruppi, contingenza, sconto, prezzo a corpo e condizioni;
- ogni cambio di stato (in approvazione, approvata, respinta, inviata, vinta, persa, ritirata) con revisione, prezzo e margine,
  nota o motivo;
- la creazione del progetto dall'offerta.

Le modifiche del listino sono sotto **Tariffa di vendita**.

## Domande frequenti

**Perché non riesco a inviare in approvazione?** La barra di stato elenca cosa manca: di solito un ruolo senza tariffa di costo
(da chiedere al controller), senza tariffa di vendita nel listino, oppure il prezzo a corpo non inserito.

**Ho cambiato il listino: le offerte già inviate cambiano?** No. Le revisioni approvate e inviate usano le tariffe fotografate al
momento dell'invio in approvazione. Solo le bozze si ricalcolano con le tariffe di oggi.

**Il cliente chiede una modifica dopo l'invio.** Premi **Nuova revisione**: la revisione inviata resta com'era e diventa superata,
la nuova riparte in bozza e va di nuovo approvata.

**Il TL vede i prezzi?** No. Il backend toglie costi, prezzi e margini dalle risposte e dai file; il TL non può scaricare il
documento d'offerta.

**Le attività del progetto possono venire dall'offerta?** Per ora no: il progetto nasce senza attività. È un tema da approfondire
più avanti, anche in base al tipo di offerta.
