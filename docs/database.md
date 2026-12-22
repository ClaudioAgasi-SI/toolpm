# Database (MongoDB)

- **Database**: `toolpm` (stessa istanza MongoDB del vecchio database `pianificazione`)
- **Connessione**: variabile `MONGODB_URI` del backend (default in Docker: `mongodb://host.docker.internal:27017/toolpm?directConnection=true`; default fuori da Docker: `mongodb://localhost:27017/toolpm`)
- **Replica set**: dalla fase 1 MongoDB gira come replica set a un nodo (`rs0`), necessario per le transazioni. Procedura e verifica in [mongodb-replica-set.md](mongodb-replica-set.md); `npm run verifica-mongodb` nel backend controlla connessione, replica set e transazioni.
- **Collection**: del Pianificatore `skills`, `rate`, `certificazioni`; comuni a tutte le sezioni (fase 1, blocco B4) `risorse`, `clienti`, `centri_costo`, `ruoli`, `progetti`, `attivita`, `avanzamenti`; della Consuntivazione (fase 2, migrazione `007-consuntivazione`) `tipologie_costo`, `tariffe_standard`, `tariffe_personalizzate`, `consuntivi`; del controllo (fase 3, migrazione `008-controllo`) `periodi`, `audit_log`; dei report (fase 4, migrazione `009-report`) `evm_giornalieri`, `esecuzioni_batch`; tecniche `utenti`, `parametri`, `migrazioni`
- **Accesso**: solo tramite il backend (Mongoose). Gli schemi sono in `backend/src/comuni/schemi/` (risorse e dati comuni), `backend/src/pianificatore/anagrafiche/anagrafiche.schema.ts`, `backend/src/auth/utente.schema.ts` e `backend/src/infrastruttura/parametro.schema.ts`.
- **Validatori**: le collection del modulo Comuni (tranne `risorse`) hanno un validatore `$jsonSchema` creato dalla migrazione `004-comuni`: anche chi scrive direttamente nel database, senza passare dal backend, non può salvare documenti con campi obbligatori mancanti o di tipo sbagliato.

## Modello dei dati

```
skills ─┐                 (suggerimenti per l'inserimento, nessun vincolo)
rate ───┼─ ─ ─ ─ ─ ─ ─ ─► risorse
certificazioni ┘            ├── skillTecnici[]     { skillName, rate }
                            ├── skillFunzionali[]  { skillName, rate }
                            ├── skillAmbiti[]      { skillName, rate }
                            ├── certificazioni[]   { certName, conseguitaIl, scadenza?, ente?, codice?, link? }
                            └── planned[]          { mese, progettoId ─► progetti, ..., percentualeAllocazione }
```

Le anagrafiche del Pianificatore non sono collegate alle risorse da riferimenti: le risorse contengono i **valori** (testo), non gli `_id` delle anagrafiche.

Dati comuni (fase 1, blocco B4), collegati da riferimenti (`ObjectId`):

```
clienti ◄────────── progetti ──────────► centri_costo
                     │  approvatori[] { risorsaId ─► risorse, profilo TL|PM }
                     │
attivita ─ progettoId┘  risorseAssegnateIds[] ─► risorse
avanzamenti ─ progettoId, attivitaId?          risorse.storicoRuoli[] { ruoloId ─► ruoli, dal }
utenti ─ risorsaId ─► risorse
```

MongoDB non ha chiavi esterne: l'esistenza dei documenti collegati la controlla il backend.

## Campi di tracciamento

Dalla fase 1 ogni documento di ogni collection ha quattro campi, scritti in automatico dal backend (plugin `tracciamentoPlugin`, vedi [backend.md](backend.md#infrastruttura-comune-fase-1)) e mai dal client:

| Campo | Tipo | Significato |
|---|---|---|
| `creatoIl` | Date | Data di creazione del documento |
| `creatoDa` | string | Chi l'ha creato: id dell'utente oppure utente tecnico `sistema:...` (es. `sistema:migrazione`) |
| `modificatoIl` | Date | Data dell'ultimo salvataggio |
| `modificatoDa` | string | Chi ha fatto l'ultimo salvataggio |

Fino all'autenticazione (fase 1, blocco B2) l'autore delle modifiche fatte dall'applicazione è `anonimo`. I documenti creati prima della fase 1 ricevono i campi dalla migrazione `002-tracciamento-esistenti`.

## Collection `risorse`

Un documento per persona, con skill e pianificazione incorporate. Dal blocco B4 appartiene al modulo Comuni: i dati anagrafici si gestiscono con `/api/comuni/risorse`, skill e allocazioni con `/api/pianificatore/risorse`. L'abilitazione (TL, PM, PMSenior) e i ruoli applicativi stanno sull'utente collegato (`utenti.risorsaId`).

| Campo | Tipo | Obbl. | Descrizione |
|---|---|---|---|
| `_id` | ObjectId | sì | Generato da MongoDB |
| `cognome` | string | sì | Spazi iniziali/finali rimossi |
| `nome` | string | sì | Spazi iniziali/finali rimossi |
| `skillTecnici` | array di `SkillValutata` | no (default `[]`) | Skill di tipo `tecnico` |
| `skillFunzionali` | array di `SkillValutata` | no (default `[]`) | Skill di tipo `funzionale` |
| `skillAmbiti` | array di `SkillValutata` | no (default `[]`) | Skill di tipo `ambito` |
| `certificazioni` | array di oggetti | no (default `[]`) | `{ certName, conseguitaIl, scadenza?, ente?, codice?, link? }`: nome (max 200), data di conseguimento obbligatoria e scadenza non precedente (`AAAA-MM-GG`), ente certificatore (max 200), codice identificativo (max 100), link (max 500, di solito un indirizzo web); nome dal catalogo `certificazioni` quando la risorsa le inserisce da sé (dal 20/11/2026; prima struttura libera, mai usata) |
| `planned` | array di `Allocazione` | no (default `[]`) | Pianificazione mese per mese |
| `email` | string | per le nuove | Minuscolo, unica (indice unico parziale: le risorse senza email sono ammesse fino alla migrazione B7); è il nome utente per l'accesso |
| `cellulare` | string | no | |
| `matricola` | string | no | |
| `dataIngresso`, `dataUscita` | Date | no | Le risorse non si cancellano dall'anagrafica: si imposta la data di uscita |
| `oreContrattualiGiorno` | number | no | Orario contrattuale, 0–24 |
| `storicoRuoli` | array di `{ ruoloId, dal }` | no (default `[]`) | Ruolo professionale con data di decorrenza, dal più vecchio |

### `SkillValutata`

| Campo | Tipo | Obbl. | Descrizione |
|---|---|---|---|
| `skillName` | string | sì | Nome della skill, di norma uno dei valori di `skills` |
| `rate` | string | no | Livello, di norma un valore della scala `rate` con lo stesso nome del campo (es. `skillTecnici`) |

### `Allocazione` (elemento di `planned`)

| Campo | Tipo | Obbl. | Vincoli / scala di riferimento |
|---|---|---|---|
| `mese` | string | sì | Formato `AAAAMM` (regex `^\d{6}$`) |
| `progettoId` | ObjectId | no | Progetto della collection `progetti`; il cliente si ricava dal progetto. Assente nei mesi liberi |
| `clienteTesto`, `progettoTesto` | string | no | Testi originali conservati dalla migrazione B7 ([migrazione-dati.md](migrazione-dati.md)) per un rilascio, poi si eliminano |
| `competenzaTecnica` | string | no | Scala `rate.competenzaTecnica` |
| `conoscenzaAmbito` | string | no | Scala `rate.conoscenzaAmbito` |
| `conoscenzaFunzionale` | string | no | Scala `rate.conoscenzaFunzionale` |
| `importanzaStrategica` | string | no | Scala `rate.importanzaStrategica` |
| `probabilitaAllocazione` | string | no | Scala `rate.probabilitaAllocazione` |
| `percentualeAllocazione` | number | no | 0–100 |

Dal blocco B5 i campi `cliente` e `progetto` (testo libero) non si salvano più: le API li restituiscono ricavandoli da `progettoId` (vedi [backend.md](backend.md#risorsemodule--apipianificatorerisorse)). La migrazione `006-allocazioni-progettoid` li toglie dalle allocazioni già collegate; i dati di esempio di `db/` li contengono ancora finché non si esegue la migrazione B7.

Più righe con lo stesso `mese` rappresentano più progetti nello stesso mese. Una riga **senza `percentualeAllocazione`** (o con 0) è un *segnaposto*: indica solo che la risorsa è libera e viene ignorata nei calcoli.

Esempio:

```json
{
  "cognome": "Agasi",
  "nome": "Claudio",
  "skillTecnici": [
    { "skillName": "j2ee", "rate": "ottimo" },
    { "skillName": "devOps", "rate": "sufficiente" }
  ],
  "skillAmbiti": [],
  "skillFunzionali": [],
  "certificazioni": [],
  "planned": [
    {
      "mese": "202701", "progettoId": { "$oid": "6740a1c2e1f0a1b2c3d4e501" },
      "competenzaTecnica": "buono", "conoscenzaAmbito": "buono", "conoscenzaFunzionale": "buono",
      "importanzaStrategica": "imprescindibile", "probabilitaAllocazione": "sicura",
      "percentualeAllocazione": 30
    }
  ]
}
```

## Collection `skills`

Anagrafica delle skill, usata per popolare tendine e suggerimenti.

| Campo | Tipo | Obbl. | Descrizione |
|---|---|---|---|
| `skillName` | string | sì | Nome della skill |
| `skillType` | string | sì | `tecnico`, `funzionale` o `ambito` |

Corrispondenza tra `skillType` e campo della risorsa: `tecnico` → `skillTecnici`, `funzionale` → `skillFunzionali`, `ambito` → `skillAmbiti` (costante `CAMPO_PER_TIPO` nel backend).

## Collection `rate`

Scale di valutazione: un documento per scala.

| Campo | Tipo | Obbl. | Descrizione |
|---|---|---|---|
| `rateType` | string | sì | Nome della scala, **univoco**; coincide con il nome del campo valutato |
| `rate` | array di string | sì | Valori **ordinati dal livello più alto al più basso**, senza duplicati |

Scale presenti:

| `rateType` | Valori (dal più alto) |
|---|---|
| `skillTecnici`, `skillFunzionali`, `skillAmbiti` | ottimo, buono, sufficiente, elementare, n.a. |
| `competenzaTecnica`, `conoscenzaAmbito`, `conoscenzaFunzionale` | ottimo, buono, sufficiente, elementare, n.a. |
| `importanzaStrategica` | imprescindibile, importante, utile, sostituibile, non idoneo |
| `probabilitaAllocazione` | sicura, probabile, forse, improbabile, nessuna |

Univocità del nome e assenza di duplicati sono verificate dal backend (`RateService`), non da un indice.

## Collection `certificazioni`

| Campo | Tipo | Obbl. | Descrizione |
|---|---|---|---|
| `certName` | string | sì | Nome della certificazione |
| `certType` | string | no | Categoria (es. `developer`, `project management`) |

## Collection `clienti`, `centri_costo`, `ruoli`

Anagrafiche semplici del modulo Comuni: un documento per voce, indice unico su `codice`, non si cancellano (si disattivano con `attivo: false`).

| Collection | Campi | Chi le gestisce |
|---|---|---|
| `clienti` | `codice`, `ragioneSociale`, `attivo` | PMSenior |
| `centri_costo` | `codice`, `descrizione`, `attivo` | PMSenior |
| `ruoli` | `codice`, `descrizione`, `attivo` | Amministratore |

Il codice è fatto di lettere, cifre, punto, trattino e trattino basso e non si modifica dopo la creazione.

## Collection `progetti`

| Campo | Tipo | Obbl. | Note |
|---|---|---|---|
| `codice` | string | sì | Unico, non modificabile |
| `titolo` | string | sì | |
| `descrizione` | string | | |
| `clienteId` | ObjectId | | Cliente; assente nei progetti interni |
| `centroCostoId` | ObjectId | sì | Un solo centro di costo; dalla fase 2 bloccato dopo il primo consuntivo |
| `approvatori` | array di `{ risorsaId, profilo }` | sì (anche vuoto) | `profilo`: `TL` o `PM`; una risorsa compare una volta |
| `soloSuAttivita` | boolean | | Default `false` |
| `dataInizio`, `dataFine` | Date | | Inizio obbligatoria per In corso, fine per Chiuso; fine non prima dell'inizio |
| `stato` | string | sì | `inValutazione` (iniziale), `inCorso`, `chiuso` |
| `percentualeCompletamento` | intero 0–100 | sì | Default 0; ogni cambio va in `avanzamenti` |
| `stime` | `{ managerialeGiorni, managerialeCentesimi, definitivaGiorni, definitivaCentesimi }` | | Impostate a mano, mai calcolate; euro in centesimi (interi) |
| `aliasPianificatore` | array di `{ cliente, progetto }` | | Testi delle allocazioni del Pianificatore che corrispondono al progetto (migrazione B7) |
| `offertaId` | ObjectId | | Offerta vinta da cui è nato il progetto (fase 5, blocco F4); indice sparse dalla migrazione `011-offerte`. Sull'offerta il collegamento inverso è `progettoId`, scritto una volta sola |

Indici: `{ codice: 1 }` unico, `{ "approvatori.risorsaId": 1 }`, `{ centroCostoId: 1 }`, `{ "aliasPianificatore.cliente": 1, "aliasPianificatore.progetto": 1 }`.

## Collection `attivita`

| Campo | Tipo | Obbl. | Note |
|---|---|---|---|
| `progettoId` | ObjectId | sì | Progetto a cui appartiene |
| `codice` | string | sì | Unico nel progetto, non modificabile |
| `descrizione` | string | sì | |
| `dataInizio`, `dataFine` | Date | | |
| `stato` | string | sì | `attiva` (iniziale) o `chiusa` |
| `stimaGiorni` | number | | Non concorre alle stime del progetto |
| `percentualeCompletamento` | intero 0–100 | sì | Ogni cambio va in `avanzamenti` |
| `risorseAssegnateIds` | ObjectId[] | sì (anche vuoto) | Risorse assegnate |

Indici: `{ progettoId: 1, codice: 1 }` unico, `{ risorseAssegnateIds: 1 }`.

## Collection `avanzamenti`

Storico delle percentuali di completamento: un documento per ogni cambio, scritto nella stessa transazione dell'aggiornamento. Campi: `progettoId`, `attivitaId` (assente per il progetto), `valorePrecedente`, `valoreNuovo`, `il` (data), `da` (id dell'utente). Indice `{ progettoId: 1, il: -1 }`.

## Collection `tipologie_costo`

Tipologie di costo della Consuntivazione (fase 2), gestite dal controller. Non si cancellano: si disattivano. Creata dalla migrazione `007-consuntivazione` con quattro voci iniziali.

| Campo | Tipo | Obbl. | Note |
|---|---|---|---|
| `codice` | string | sì | Unico, non modificabile (`ORDINARIA`, `STRAORDINARIA`, `STRAORD_NOTTURNA`, `STRAORD_FESTIVA`) |
| `descrizione` | string | sì | |
| `ordine` | intero | sì | Ordine di visualizzazione |
| `categoria` | string | sì | `ordinaria` o `straordinaria` (le ore `ordinaria` si confrontano con l'orario contrattuale) |
| `attiva` | boolean | sì | |
| `predefinita` | boolean | sì | Tipologia proposta sulle righe nuove; una sola (indice unico parziale `una_sola_predefinita`), all'inizio ORDINARIA |

Indici: `{ codice: 1 }` unico, `{ predefinita: 1 }` unico dove `predefinita: true`.

## Collection `tariffe_standard` e `tariffe_personalizzate`

Costo orario per tipologia in un periodo: per ruolo (`ruoloId`) nelle standard, per risorsa (`risorsaId`) nelle personalizzate, che prevalgono. Campi: `tipologiaId`, `validoDal`, `validoAl` (null = senza fine), `centesimiOra` (intero, centesimi di euro all'ora), più il tracciamento. I periodi della stessa coppia non si sovrappongono (controllo nel backend, blocco C2). Indici `{ ruoloId: 1, tipologiaId: 1, validoDal: -1 }` e `{ risorsaId: 1, tipologiaId: 1, validoDal: -1 }`.

## Collection `consuntivi`

Un documento per risorsa e giornata (indice unico `{ risorsaId: 1, data: 1 }`), con `mese` (`AAAAMM`), `versione` (cresce a ogni salvataggio, contro le sovrascritture) e le righe incorporate. Ogni riga: `_id`, `progettoId`, `attivitaId` (null = sul progetto), `centroCostoId` (copiato dal progetto), `tipologiaId` e `tipologiaCodice`, `minuti` (da 15 a 1440, multipli di 15), `nota`, `stato` (`bozza`, `inviata`, `approvataTL`, `approvata`, `respinta`, `chiusa`), la tariffa fotografata (`fonteTariffa` `personalizzata`/`standard`/null, `tariffaId`, `tariffaCentesimiOra`, `costoCentesimi`: null = "da valorizzare"), `approvazioneTL` e `approvazionePM` (`{ da, il }`, dalla fase 3), `rifiuto` (`{ da, il, motivazione }` sulle righe respinte, tolto al nuovo invio), `modificatoIl`, `modificatoDa`. Indici anche su `righe.progettoId + righe.stato + data`, `righe.attivitaId + data`, `righe.centroCostoId + data`, `righe.tipologiaId`, `mese`, `modificatoIl`.

## Collection `periodi`

Un documento per mese (indice unico su `mese`, `AAAAMM`); un mese senza documento è aperto (fase 3). Campi: `stato` (`aperto`, `chiuso`), `chiusoIl`, `chiusoDa`, `forzata` (chiusura con righe non approvate, decisione 4 della fase 3) con `motivazioneChiusura`, `riapertoIl`, `riapertoDa`, `motivazioneRiapertura`, più il tracciamento. Creata dalla migrazione `008-controllo`; la usa `PeriodiService` (blocco D4): un mese chiuso blocca salvataggi, invii, approvazioni e ricalcolo delle sue giornate; alla chiusura le righe `approvata` diventano `chiusa`, alla riapertura il contrario.

## Collection `audit_log`

Storico delle modifiche (fase 3): una voce per azione, scritta da `AuditService` nella stessa transazione della modifica e mai cambiata. Campi: `collezione` e `documentoId` del documento modificato, `righeIds` (per i consuntivi, le righe toccate), `operazione` (es. `invio`, `approvazione`, `rifiuto`, `correzione`, `ricalcolo`, `chiusura`, `creazione`, `modifica`, `approvatori`; per le offerte `stato: <nuovo stato>` e `progetto`; elenco completo in [backend.md](backend.md)), `utente`, `il`, `prima`, `dopo`, `motivazione`, più il tracciamento. Si conserva senza scadenza. Indici `{ collezione: 1, documentoId: 1, il: -1 }`, `{ righeIds: 1 }`, `{ il: -1 }`, `{ utente: 1, il: -1 }`.

## Collection `evm_giornalieri`

Indicatori EVM di un progetto in un giorno (fase 4, RF-31), salvati dalla procedura notturna: `progettoId`, `data`, `approvata` e `provvisoria` (gli indicatori nelle due viste, decisione 11: `percentuale`, `trascorso`, `euro` e `giorni` con PV, EV, AC, SV, CV, SPI, CPI, EAC, ETC, VAC, TCPI, fonti del budget, `statoTempi`, `statoCosti`, `costiDa`, `daValorizzare`; null se non calcolabili), più il tracciamento (`sistema:evm`). Si salvano solo i progetti In corso con almeno una stima, dal giorno della data di inizio; le stime sono quelle del momento del calcolo, la percentuale quella del giorno (dallo storico `avanzamenti`). Indice unico `{ progettoId: 1, data: 1 }`: ripetere un giorno lo sovrascrive, non lo duplica.

## Collection `esecuzioni_batch`

Registro delle esecuzioni delle procedure pianificate (fase 4, decisione 12): `procedura` (es. `evm`), `inizio`, `fine`, `stato` (`inCorso`, `completata`, `completataConAvvisi`, `fallita`, `interrotta`), `avviataDa` (`notturna`, `avvio` o l'id dell'utente che ha premuto "Esegui ora"), `daGiorno`, `ultimoGiornoCompletato`, `giorniElaborati`, `avvisi`, `motivo`. La prossima esecuzione riparte dal giorno dopo l'ultimo completato; ogni giorno si salva in una transazione insieme all'avanzamento di `ultimoGiornoCompletato` e `giorniElaborati`. Un'esecuzione `inCorso` blocca le altre (indice unico parziale `una_in_corso_per_procedura` su `procedura` con `stato: inCorso`, migrazione 010); se resta in corso oltre un'ora la successiva la segna `interrotta`. `avvisi`: al massimo 100.

## Collection `offerte`, `offerte_revisioni`, `listino_vendita`, `contatori` (fase 5)

Sezione Offerte e preventivi, create dalla migrazione `011-offerte` con validatori e indici; modello completo in [analisi-offerte.md](analisi-offerte.md) ("Modello dei dati").

- `offerte`: un'offerta — `numero` (OFF-AAAA-NNNN, unico), `clienteId`, `titolo`, `descrizione`, `tipo` (`corpo`, `consuntivo`, `pacchetto`), `stato` (`bozza`, `inApprovazione`, `approvata`, `inviata`, `vinta`, `persa`, `ritirata`), `responsabile` {utenteId}, `stimatori` [utenteId], `centroCostoId`, `dataRichiesta`, `scadenzaRisposta`, `validitaGiorni`, `inviataIl`, `revisioneCorrente`, `esito` {stato, data, motivo, nota, da}, `progettoId`, `versione`. Indici: `numero` unico; `stato` + `scadenzaRisposta`; `clienteId`; `responsabile.utenteId`; `stimatori`.
- `offerte_revisioni`: una revisione — `offertaId`, `numero` (unico per offerta), `stato` (`bozza`, `inApprovazione`, `approvata`, `respinta`, `inviata`, `superata`), `gruppi` [{_id, nome, voci [{_id, ruoloId, giorni, descrizione}]}], `contingenzaPercento` e `scontoPercento` (0–100), `prezzoACorpoCentesimi`, `dataRiferimento`, `tariffe` (fotografate all'invio in approvazione), `totali`, `condizioni`, `preparataDa`, `approvazione` e `rifiuto` {da, il, nota|motivo}, `inviataIl`, `versione`. Dal blocco F3: all'invio in approvazione si fotografano `tariffe` (costo e vendita giornalieri per ruolo, con la provenienza), `totali` e `dataRiferimento`; una revisione respinta torna `bozza` con `rifiuto` (lo stato `respinta` resta nel validatore ma non si usa); dopo l'invio la revisione è `inviata` e, con una nuova revisione, `superata`. Sull'offerta `esito` {stato, data, motivo, nota, da}. Dal blocco F2 `totali` (risultato di `calcolaStima`) si ricalcola e si salva a ogni salvataggio della bozza; `versione` di offerta e revisione cresce a ogni modifica (409 a chi salva con una versione superata).
- `listino_vendita`: tariffa giornaliera di vendita — `ruoloId`, `clienteId` (null = standard), `validoDal`, `validoAl`, `centesimiGiorno` (≥ 0). Indice unico `ruoloId` + `clienteId` + `validoDal`. Dal blocco F1 il backend rifiuta i periodi sovrapposti per lo stesso ruolo e cliente (o standard).
- `contatori`: `_id` (es. `offerte-2026`) e `valore`, per i numeri progressivi delle offerte.
- `progetti`: indice sparso su `offertaId` (collegamento al progetto creato da un'offerta vinta, blocco F4).

## Collection `milestone_progetto`, `piani_fatturazione`, `rate_fatturazione`, `sal`, `maturato_mensile` (fase 6)

Sezione Fatturazione e SAL, create dalla migrazione `012-fatturazione` con validatori e indici; modello completo in [analisi-fatturazione.md](analisi-fatturazione.md) ("Modello dei dati"). Le rate di fatturazione stanno in `rate_fatturazione` perché `rate` è già la collection delle scale di probabilità del Pianificatore.

- `milestone_progetto`: sviluppi, rilasci e consegne di un progetto — `progettoId`, `numero` (unico per progetto), `nome`, `descrizione`, `attivitaIds`, `dataPrevista`, `dataEffettiva`, `stato` (`pianificata`, `raggiunta`, `annullata`), `annullamento` {da, il, motivo}, `versione`. Indici: `progettoId` + `numero` unico; `stato` + `dataPrevista`.
- `piani_fatturazione`: un piano per progetto (`progettoId` unico) — `offertaId`, `stato` (`bozza`, `confermato`), `conferma` {da, il}, `accordi` [{_id, `modalita` (`corpo`, `consuntivo`, `pacchetto`, `canone`), `nome`, `valoreCentesimi`, `dal`, `al`, `tariffe` [{ruoloId, centesimiGiorno}], `scontoPercento`, `attivitaIds`, `giornateAcquistate`, `tettoGiornate`, `tettoCentesimi`, `canone` {importoCentesimi, `periodicita` (`mensile`, `trimestrale`, `semestrale`, `annuale`), anticipato}, `note`}], `versione`. Indice sparso su `offertaId`.
- `rate_fatturazione`: le rate di tutti gli accordi — `progettoId`, `pianoId`, `accordoId`, `numero` (unico per piano e accordo), `descrizione`, `importoCentesimi` (≥ 0), `percentuale`, `dataPrevista`, `condizione` (`data`, `viaLibera`, `consuntivo`, `canone`, `milestone`, `sal`), `milestoneId` e `salId` (solo se legata), `periodo` {dal, al}, `dettaglio` (consuntivi), `stato` (`prevista`, `daFatturare`, `fatturata`, `annullata`), `pronta` {il, perche, da} (quando e perché è diventata da fatturare), `fattura` {data, numero, importoCentesimi, nota, da, il} (fattura emessa nel gestionale), `storni` [{fattura, motivo, da, il}] (fatture stornate: la rata torna da fatturare), `annullamento`, `versione`. Indici: `stato` + `dataPrevista`; `progettoId`; sparsi su `milestoneId` e `salId`.
- `sal`: SAL per il cliente — `progettoId`, `numero` (unico per progetto), `data`, `avanzamento` [{attivitaId, percentuale 0–100}], `percentualeComplessiva`, `milestone`, `mostraImporti`, `maturatoCentesimi`, `fatturatoCentesimi`, `note`, `rateIds` (rate "Al SAL approvato" scelte nel SAL; dal G5), `stato` (`bozza`, `inviato`, `approvato`, `contestato`), `inviatoIl`, `esito` {da, il, data, riferimento, motivo}, `sostituisce`, `versione`. Dall'invio `milestone` (raggiunte e da raggiungere alla data del SAL, con il ritardo) e gli importi (se mostrati) sono la fotografia di quel giorno; sulle rate `salId` dice quale SAL le sblocca.
- `maturato_mensile`: SAL interno dei mesi chiusi — `mese` (AAAA-MM), `progettoId`, `accordoId` (unici insieme), `modalita`, `centroCostoId`, `clienteId`, `maturatoCentesimi`, `fatturatoCentesimi`, `daEmettereCentesimi`, `anticipatoCentesimi`, `avanzamento`, `giornate`, `calcolatoIl`. Indice anche su `progettoId` + `mese`.

## Collection `richieste`, `sla_progetti`, `notifiche` (fase 7)

Sezioni delle richieste, create dalla migrazione `013-richieste` con validatori e indici; modello completo in [analisi-richieste.md](analisi-richieste.md) ("Modello dei dati").

- `richieste`: le richieste dei quattro tipi — `numero` (`CR|RE|BF|AS-AAAA-NNNN`, unico), `tipo` (`cr`, `evolutiva`, `bugFixing`, `assistenza`; non cambia), `progettoId`, `clienteId`, `titolo`, `descrizione`, `priorita` (`bloccante`, `alta`, `media`, `bassa`), `stato` (`nuova`, `inStima`, `inApprovazione`, `preventivoInviato`, `approvata`, `rifiutata`, `inLavorazione`, `inAttesaCliente`, `risolta`, `chiusa`, `annullata`), `richiedente` {nome, contatto}, `origine` (`mail`, `telefono`, `riunione`, `interna`, `esterna`), `sistemaEsterno`, `riferimentoEsterno`, `ricevutaIl`, `desiderataIl`, `previstaIl`, `assegnatariIds`, `attivitaId`, `autoreId` (utente che l'ha registrata, dal blocco H1: la risorsa vede le sue), `stimaGiorni`, `stima` (dal blocco H3: gruppi e voci, contingenza, sconto, prezzo a corpo, condizioni, totali e tariffe fotografati all'invio, data di riferimento, data di invio, numero della versione), `stimeRifiutate` (versioni precedenti con esito e motivo della riapertura), `approvazioneInterna` {da, il, nota o motivo}, `esitoCliente` {esito, data, riferimento, motivo, da, il}, `fatturazione` {modo (`preventivo`, `consuntivo`, `pacchetto`, `nonFatturata`), accordoId}, `sla` {scadenze, minuti sospesi, stato, avvisi}, `risoltaIl`, `chiusura`, `annullamento`, `eventi`, `link`, `versione`. Indici: `tipo` + `stato` + `ricevutaIl`; `progettoId` + `tipo` + `stato`; `assegnatariIds`; `attivitaId`; `sistemaEsterno` + `riferimentoEsterno` unico quando ci sono entrambi.
- `sla_progetti`: tabella SLA di un progetto (`progettoId` unico) — `livelli` [{priorita, orePresaInCarico, oreRisoluzione}], `versione`.
- `notifiche`: notifiche in ToolPM per utente (scelta tecnica T3) — `utenteId`, `testo`, `link`, `argomento`, `chiave` (unica per utente quando c'è: niente doppioni), `letta`, `creataIl`, `lettaIl`.
- `attivita`: indice sparso su `richiestaId` — dal blocco H2 l'attività nata dalla presa in carico di una richiesta porta `richiestaId`: codice = numero della richiesta, descrizione = titolo, risorse e stato seguono la richiesta (chiusa con la richiesta chiusa o annullata, riaperta con la richiesta riaperta).

## Collection `utenti`

Utenti che accedono a ToolPM (fase 1, blocco B2). Indice unico su `email` (migrazione `003-indici-utenti`).

| Campo | Tipo | Obbl. | Note |
|---|---|---|---|
| `email` | string | sì | Nome utente; minuscolo, unico |
| `passwordHash` | string | sì | Hash scrypt; mai restituito dalle API |
| `nome` | string | | Nome mostrato |
| `risorsaId` | ObjectId | | Risorsa (persona) collegata |
| `abilitazione` | string \| null | | `TL`, `PM`, `PMSenior` o `null` |
| `ruoli` | string[] | | `risorsa`, `controller`, `admin`, `commerciale` (fase 5) (default `["risorsa"]`) |
| `attivo` | boolean | | Default `true`; gli utenti non si cancellano, si disattivano |
| `deveCambiarePassword` | boolean | | `true` dopo una password provvisoria |
| `ultimoAccesso` | Date | | Aggiornato a ogni accesso |

Più i campi di tracciamento.

## Collection `parametri`

Parametri di sistema, un documento per chiave (indice unico su `chiave`). Valori iniziali creati dalle migrazioni `001-parametri`, `011-offerte`, `012-fatturazione` e `013-richieste`.

| Chiave | Valore iniziale | Uso |
|---|---|---|
| `oreGiorno` | `8` | Ore che fanno un giorno, per confrontare ore consuntivate e stime in giorni |
| `soglieEvm` | `{ anticipo: 1.05, ritardo: 0.95, fortementeInRitardo: 0.85 }` | Soglie degli stati di tempi e costi dell'EVM |
| `fatturazione` | `{ sogliaPacchettoPercento: 80, mesiCanoni: 12, avanzamentoVecchioGiorni: 31 }` | Fatturazione (fase 6): consumo dei pacchetti oltre il quale avvisare, mesi in avanti delle rate dei canoni, giorni dopo i quali un avanzamento non aggiornato si segnala |
| `richieste` | `{ sogliaScadenzaPercento: 80, giorniPropostaChiusura: 30, oraInizio: 9, oraFine: 18 }` | Richieste (fase 7): tempo SLA consumato oltre il quale un ticket è "in scadenza", giorni da Risolta dopo i quali si propone la chiusura, orario lavorativo degli SLA |
| `offerte` | `{ margineMinimoPercento: 25, validitaGiorni: 60, motiviPerdita: [Prezzo, Tempi, Concorrente, Rinuncia del cliente, Altro] }` | Offerte (fase 5): margine sotto il quale l'approvazione chiede una nota, validità predefinita dall'invio, motivi di perdita |

Campi: `chiave` (string, unica), `valore` (qualsiasi tipo), `descrizione`, più i campi di tracciamento.

## Collection `migrazioni`

Registro delle migrazioni eseguite da `npm run migra`: `_id` è il nome dello script (es. `001-parametri`), poi `descrizione`, `eseguitaIl`, `durataMs`, `risultato` (riepilogo restituito dallo script) e i campi di tracciamento. Non va modificata a mano: togliere un documento fa rieseguire la migrazione.

| Migrazione | Cosa fa |
|---|---|
| `001-parametri` | Crea la collection `parametri` con indice unico e i valori iniziali (non tocca parametri già presenti) |
| `002-tracciamento-esistenti` | Aggiunge i campi di tracciamento ai documenti di `risorse`, `skills`, `rate`, `certificazioni` che non li hanno, con autore `sistema:migrazione` |
| `003-indici-utenti` | Indice unico su `utenti.email` |
| `004-comuni` | Crea `clienti`, `centri_costo`, `ruoli`, `progetti`, `attivita`, `avanzamenti` con i validatori `$jsonSchema` (o li aggiorna se esistono) e i loro indici; indice unico parziale su `risorse.email` |
| `005-alias-pianificatore` | Indice su `progetti.aliasPianificatore` |
| `006-allocazioni-progettoid` | Toglie i testi `cliente` e `progetto` dalle allocazioni che hanno `progettoId` (conservando `clienteTesto` e `progettoTesto`); non tocca quelle non collegate |
| `007-consuntivazione` | Crea `tipologie_costo`, `tariffe_standard`, `tariffe_personalizzate`, `consuntivi` con i validatori `$jsonSchema` e i loro indici; aggiunge le quattro tipologie iniziali (ORDINARIA predefinita) senza toccare quelle già presenti |
| `008-controllo` | Crea `periodi` e `audit_log` con i validatori `$jsonSchema` e i loro indici (fase 3) |
| `011-offerte` | Collection `offerte`, `offerte_revisioni`, `listino_vendita`, `contatori` con validatori e indici; indice sparso `offertaId` su `progetti`; parametro `offerte` (margine minimo 25%, validità 60 giorni, motivi di perdita), senza toccarlo se esiste già (fase 5, blocco F0) |
| `012-fatturazione` | Collection `milestone_progetto`, `piani_fatturazione`, `rate_fatturazione`, `sal`, `maturato_mensile` con validatori e indici; parametro `fatturazione` (soglia dei pacchetti 80%, canoni 12 mesi avanti, avanzamento vecchio dopo 31 giorni), senza toccarlo se esiste già (fase 6, blocco G0) |
| `013-richieste` | Collection `richieste`, `sla_progetti`, `notifiche` con validatori e indici; indice su `attivita.richiestaId`; parametro `richieste` (in scadenza all'80%, proposta di chiusura dopo 30 giorni, orario 9–18), senza toccarlo se esiste già (fase 7, blocco H0) |
| `010-blocco-batch` | Indice unico parziale `una_in_corso_per_procedura` su `esecuzioni_batch` (una sola esecuzione `inCorso` per procedura); le eventuali esecuzioni rimaste in corso diventano `interrotta` (fase 4, blocco E3) |
| `009-report` | Crea `evm_giornalieri` (indice unico progetto + giorno) ed `esecuzioni_batch` con i validatori; indice `consuntivi { "righe.stato": 1, data: 1 }` per i report di periodo (fase 4) |

L'importazione della migrazione dei dati del Pianificatore (blocco B7, `npm run migrazione-dati -- importa`) si registra nella stessa collection con `_id` `B7-importa` e il riepilogo dell'ultima esecuzione.

## Regole sui dati

1. **Le anagrafiche del Pianificatore sono suggerimenti, non vincoli.** Una risorsa può avere skill e livelli non presenti nelle anagrafiche; il backend non li rifiuta. I progetti invece, dal blocco B5, devono esistere nella collection `progetti`. Rinominare o eliminare un valore di anagrafica **non** modifica le risorse che lo usano.
2. **L'ordine nelle scale conta**: il primo valore è il livello più alto. È la base per confronti tra livelli.
3. **`n.a.`** significa "non applicabile/non valutato": nei filtri per skill una skill valutata `n.a.` non conta come posseduta.
4. **Pesi di probabilità**: la percentuale pesata usa i pesi definiti nel codice del backend (`backend/src/pianificatore/pianificazione/pesi.ts`), legati ai nomi dei valori: sicura 1, probabile 0,75, forse 0,5, improbabile 0,25, nessuna 0; un valore sconosciuto pesa 0, una probabilità assente pesa 1. Rinominare questi valori nella scala `rate.probabilitaAllocazione` richiede di aggiornare anche `pesi.ts`.
5. **Confronto dei nomi di skill** nei filtri: senza distinzione tra maiuscole e minuscole.

## Indici

Gli indici delle collection comuni li crea la migrazione `004-comuni`, quelli della Consuntivazione la `007-consuntivazione` e la `008-controllo` (vedi le singole collection). Definiti nello schema di `risorse`:

| Indice | Uso |
|---|---|
| `{ "planned.mese": 1 }` | Ricerche per mese |
| `{ "skillTecnici.skillName": 1 }` | Filtro per skill tecnica |
| `{ email: 1 }` unico, solo dove `email` è un testo | Email unica (creato dalla migrazione `004-comuni`) |

Il backend **non crea gli indici automaticamente** (`autoIndex` disattivato) per non modificare un database esistente. Per crearli all'avvio impostare `MONGODB_AUTO_INDEX=true` nell'ambiente del backend, oppure crearli a mano:

```js
use toolpm
db.risorse.createIndex({ "planned.mese": 1 })
db.risorse.createIndex({ "skillTecnici.skillName": 1 })
```

Con i volumi attuali (decine di risorse) gli indici non sono necessari; diventano utili con migliaia di documenti.

## Dati di esempio e import

La cartella `db/` contiene un file JSON per collection (`risorse.json`, `skills.json`, `rate.json`, `certificazioni.json`), nel formato di export di MongoDB (gli `_id` in forma `{"$oid": "..."}` sono convertiti in ObjectId).

Script: `backend/scripts/seed.mjs`

| Comando | Effetto |
|---|---|
| `docker compose exec backend node scripts/seed.mjs` | Importa solo nelle collection **vuote** |
| `docker compose exec backend node scripts/seed.mjs --replace` | **Svuota** le 4 collection e le reimporta dai file |
| `cd backend && npm run seed` | Come il primo, fuori da Docker (usa `MONGODB_URI` o `localhost`) |

Variabili: `MONGODB_URI` (connessione), `SEED_DIR` (cartella dei JSON; in Docker `/db`).

## Backup e ripristino

Prima di ogni migrazione della fase 1 serve un backup: i comandi da usare con MongoDB in un container sono in [mongodb-replica-set.md](mongodb-replica-set.md#2-backup).

Con gli strumenti standard di MongoDB (dal container di MongoDB o da un PC con i MongoDB Database Tools):

```bash
mongodump  --uri "mongodb://localhost:27017/toolpm" --out ./backup-AAAAMMGG
mongorestore --uri "mongodb://localhost:27017" ./backup-AAAAMMGG
```
