"""
Prova nel browser delle Richieste (fase 7).
H1/H2b: rita (risorsa assegnata a un'attività di ALFA) apre Richieste dal menu (una sola voce), sceglie Bug fixing da "Nuova richiesta", registra un BF su ALFA con richiedente,
data desiderata e un link, lo ritrova con il numero BF-AAAA-0001 e ne corregge la descrizione finché è nuovo; luca
(nessun progetto) non ha "Nuova richiesta" e non vede richieste; pina (PM di ALFA) vede il BF nell'elenco con i contatori,
lo cerca per richiedente, ne alza la priorità a bloccante e ne legge lo storico; dalla pagina del progetto ALFA registra
una change request (progetto già scelto) che prende il numero CR-AAAA-0001; tito (TL di ALFA) vede le due richieste
nelle loro sezioni; carlo (controller) le trova nello Storico come "BF-AAAA-0001 · …".
H2: tito prende in carico il BF assegnandolo a rita con 1,5 giornate di stima: nasce l'attività BF-AAAA-0001 del
progetto (Lavorazione), che rita trova tra le attività del Mio consuntivo; nella pagina del progetto ALFA l'attività è
nascosta finché non si chiede di mostrare quelle nate dalle richieste, e non si modifica da lì; tito segna risolto il BF
ma non può chiuderlo; pina lo riapre (il motivo è obbligatorio), tito lo risolve di nuovo e pina lo chiude: l'attività
si chiude. pina avvia la stima della CR; registra un ticket di assistenza, lo prende in carico, lo mette in attesa del
cliente, lo riprende e lo annulla con il motivo; nello storico del BF i passaggi.
H3 (con i ruoli e le tariffe di backend/scripts/e2e-offerte.mjs, sara PMSenior): tito stima la CR (4 gg di
sviluppatore senior) senza vedere importi; pina vede costo 1.120,00 €, prezzo 1.920,00 €, margine 41,7%, manda il
preventivo e lo scarica in Word; registra l'approvazione del cliente e prende in carico la CR con la stima di 4 gg.

Prima: database preparato con backend/scripts/e2e-prepara.mjs, backend e frontend avviati (e2e/README.md).
Uso:  python3 e2e/richieste.py      (BASE=http://localhost:4201/toolpm, CHROME=/usr/bin/google-chrome)
"""
import datetime
import io
import os
import re
import zipfile

from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get('BASE', 'http://localhost:4201/toolpm')
CHROME = os.environ.get('CHROME', '/usr/bin/google-chrome')
SCREENSHOT = os.environ.get('SCREENSHOT', '/tmp')

oggi = datetime.date.today()
anno = oggi.year
tra_una_settimana = (oggi + datetime.timedelta(days=7)).isoformat()


def passo(titolo):
    print(f'- {titolo}')


def entra(p, chi):
    p.context.clear_cookies()
    p.goto(f'{BASE}/accesso')
    p.fill('input[name=email]', f'{chi}@prova.it')
    p.fill('input[name=password]', 'Password-e2e-1')
    p.click('button[type=submit]')
    p.wait_for_url(lambda u: '/accesso' not in u)


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=CHROME or None)
    p = browser.new_page(viewport={'width': 1400, 'height': 1000})

    passo('H1 rita registra un bug fixing su ALFA da Richieste → Nuova richiesta')
    entra(p, 'rita')
    p.get_by_role('link', name='Richieste', exact=True).first.click()
    expect(p.get_by_role('heading', name='Richieste', exact=True)).to_be_visible()
    expect(p.get_by_text('Nessuna richiesta.')).to_be_visible()
    # Il menu ha una sola voce per le richieste (decisione 2 cambiata il 22/12).
    expect(p.get_by_role('link', name='Bug fixing')).to_have_count(0)
    p.get_by_role('button', name='Nuova richiesta').click()
    p.locator('.menu a[data-tipo=bugFixing]').click()
    expect(p.get_by_role('heading', name=re.compile('Nuova richiesta · Bug fixing'))).to_be_visible()
    # rita lavora solo su ALFA: il progetto è già scelto.
    expect(p.locator('select[name=progettoId]')).to_have_value(re.compile('.+'))
    expect(p.locator('select[name=progettoId] option:checked')).to_contain_text('ALFA')
    p.fill('input[name=titolo]', 'Totale ordine errato con lo sconto')
    p.select_option('select[name=priorita]', 'alta')
    p.fill('input[name=richiedenteNome]', 'Mario Bianchi')
    p.fill('input[name=richiedenteContatto]', 'm.bianchi@cliente.it')
    p.fill('input[name=desiderataIl]', tra_una_settimana)
    p.get_by_role('button', name='Aggiungi un link').click()
    p.fill('input[name=url0]', 'https://posta.example.it/messaggio/42')
    p.fill('input[name=descr0]', 'Mail del cliente')
    p.get_by_role('button', name='Registra').click()
    expect(p.get_by_role('heading', name=f'BF-{anno}-0001 · Totale ordine errato con lo sconto')).to_be_visible()
    expect(p.locator('.stato-ric')).to_have_text('Nuova')
    expect(p.get_by_role('link', name='Mail del cliente')).to_have_attribute('href', 'https://posta.example.it/messaggio/42')
    expect(p.get_by_text('Mario Bianchi · m.bianchi@cliente.it')).to_be_visible()

    passo('H1 rita corregge la descrizione finché la richiesta è nuova')
    p.get_by_role('button', name='Modifica i dati').click()
    p.fill('textarea[name=descrizione]', 'Il totale non tiene conto dello sconto di riga')
    p.get_by_role('button', name='Salva').click()
    expect(p.get_by_text('Il totale non tiene conto dello sconto di riga')).to_be_visible()
    p.get_by_role('button', name='Storico').click()
    expect(p.locator('table.elenco tbody tr')).to_have_count(2)
    expect(p.locator('table.elenco tbody tr').first).to_contain_text('descrizione')
    p.screenshot(path=f'{SCREENSHOT}/richieste-h1-pagina.png', full_page=True)

    passo('H1 luca, senza progetti, non registra e non vede richieste')
    entra(p, 'luca')
    p.goto(f'{BASE}/richieste')
    expect(p.get_by_text('Nessuna richiesta.')).to_be_visible()
    expect(p.get_by_role('button', name='Nuova richiesta')).to_have_count(0)

    passo('H1 pina vede il BF con i contatori, lo cerca e alza la priorità')
    entra(p, 'pina')
    # Il vecchio indirizzo della sezione porta all'elenco filtrato sui BF.
    p.goto(f'{BASE}/richieste/bf')
    expect(p).to_have_url(re.compile(r'/richieste\?tipo=bf$'))
    expect(p.locator('.tipi button[data-tipo=bugFixing]')).to_have_class(re.compile('scelto'))
    riga = p.locator(f'tr[data-numero="BF-{anno}-0001"]')
    expect(riga).to_contain_text('ALFA')
    expect(riga).to_contain_text('Alta')
    expect(p.locator('.contatori button[data-stato=nuova]')).to_contain_text('1')
    p.fill('input[name=testo]', 'bianchi')
    p.press('input[name=testo]', 'Enter')
    expect(p.locator('table.elenco tbody tr')).to_have_count(1)
    p.fill('input[name=testo]', 'nessuno così')
    p.press('input[name=testo]', 'Enter')
    expect(p.get_by_text('Nessuna richiesta.')).to_be_visible()
    p.fill('input[name=testo]', '')
    p.press('input[name=testo]', 'Enter')
    p.get_by_role('link', name=f'BF-{anno}-0001').click()
    p.get_by_role('button', name='Modifica i dati').click()
    p.select_option('select[name=priorita]', 'bloccante')
    p.get_by_role('button', name='Salva').click()
    expect(p.locator('.intestazione .priorita')).to_have_text('Priorità bloccante')
    p.get_by_role('button', name='Storico').click()
    expect(p.locator('table.elenco tbody tr').first).to_contain_text('priorità: alta → bloccante')
    expect(p.locator('table.elenco tbody tr').first).to_contain_text('Pina Prova')

    passo('H1 pina registra una change request dalla pagina del progetto ALFA')
    p.goto(f'{BASE}/comuni/progetti')
    p.get_by_role('link', name=re.compile('ALFA')).first.click()
    sezione = p.locator('section.richieste')
    expect(sezione.locator('tbody tr')).to_contain_text(f'BF-{anno}-0001')
    sezione.get_by_role('button', name='Nuova richiesta').click()
    sezione.locator('.menu a[data-tipo=cr]').click()
    expect(p.get_by_role('heading', name=re.compile('Nuova richiesta · Change request'))).to_be_visible()
    expect(p.locator('select[name=progettoId] option:checked')).to_contain_text('ALFA')
    p.fill('input[name=titolo]', 'Export degli ordini in Excel')
    p.select_option('select[name=origine]', 'riunione')
    p.get_by_role('button', name='Registra').click()
    expect(p.get_by_role('heading', name=f'CR-{anno}-0001 · Export degli ordini in Excel')).to_be_visible()

    passo('H2b tito (TL di ALFA) vede le due richieste nell\'elenco unico e filtra per tipo')
    entra(p, 'tito')
    p.goto(f'{BASE}/richieste')
    expect(p.locator(f'tr[data-numero="CR-{anno}-0001"]')).to_be_visible()
    expect(p.locator(f'tr[data-numero="BF-{anno}-0001"]')).to_contain_text('Bloccante')
    expect(p.locator('.contatori button[data-stato=nuova]')).to_contain_text('2')
    p.locator('.tipi button[data-tipo=cr]').click()
    expect(p).to_have_url(re.compile(r'tipo=cr$'))
    expect(p.locator('table.elenco tbody tr')).to_have_count(1)
    p.locator('.tipi button[data-tipo=bugFixing]').click()
    expect(p).to_have_url(re.compile(r'tipo=cr%2Cbf$|tipo=cr,bf$'))
    expect(p.locator('table.elenco tbody tr')).to_have_count(2)
    p.locator('.tipi button[data-tipo=cr]').click()
    p.locator('.tipi button[data-tipo=bugFixing]').click()
    p.locator('.tipi button[data-tipo=evolutiva]').click()
    expect(p.get_by_text('Nessuna richiesta.')).to_be_visible()

    passo('H2 tito prende in carico il BF: nasce l\'attività del progetto')
    entra(p, 'tito')
    p.goto(f'{BASE}/richieste')
    p.get_by_role('link', name=f'BF-{anno}-0001').click()
    p.get_by_role('button', name='Prendi in carico').click()
    p.locator('.scelta-risorse label', has_text='Rita').locator('input').check()
    p.fill('input[name=stimaGiorni]', '1.5')
    p.get_by_role('button', name='Conferma').click()
    expect(p.locator('.intestazione .stato-ric')).to_have_text('In lavorazione')
    expect(p.locator('.dati')).to_contain_text(f'BF-{anno}-0001 · aperta alle ore')
    expect(p.locator('.dati')).to_contain_text('1,5 gg')
    expect(p.locator('.dati')).to_contain_text('Rita Prova')
    expect(p.locator('.dati')).not_to_contain_text('costo')
    p.screenshot(path=f'{SCREENSHOT}/richieste-h2-lavorazione.png', full_page=True)

    passo('H2 rita trova l\'attività del BF nel suo consuntivo')
    entra(p, 'rita')
    p.goto(f'{BASE}/consuntivazione/settimana')
    expect(p.get_by_text(f'BF-{anno}-0001').first).to_be_attached(timeout=10000)

    passo('H2 nella pagina di ALFA l\'attività si vede a richiesta e non si modifica da lì')
    entra(p, 'pina')
    p.goto(f'{BASE}/comuni/progetti')
    p.get_by_role('link', name=re.compile('ALFA')).first.click()
    riga_att = p.locator(f'tr[data-attivita="BF-{anno}-0001"]')
    expect(riga_att).to_have_count(0)
    p.check('input[name=mostraDaRichieste]')
    expect(riga_att).to_contain_text('Dalla richiesta')
    expect(riga_att.get_by_role('button', name='Modifica')).to_have_count(0)

    passo('H2 tito risolve ma non chiude; pina riapre, poi chiude')
    entra(p, 'tito')
    p.goto(f'{BASE}/richieste')
    p.get_by_role('link', name=f'BF-{anno}-0001').click()
    p.get_by_role('button', name='Segna risolta').click()
    p.get_by_role('button', name='Conferma').click()
    expect(p.locator('.intestazione .stato-ric')).to_have_text('Risolta')
    expect(p.locator('button[data-azione=chiudi]')).to_have_count(0)
    entra(p, 'pina')
    p.goto(f'{BASE}/richieste')
    p.get_by_role('link', name=f'BF-{anno}-0001').click()
    p.get_by_role('button', name='Riapri').click()
    expect(p.get_by_role('button', name='Conferma')).to_be_disabled()
    p.fill('textarea[name=motivo]', 'Il totale è ancora sbagliato con due sconti')
    p.get_by_role('button', name='Conferma').click()
    expect(p.locator('.intestazione .stato-ric')).to_have_text('In lavorazione')
    p.get_by_role('button', name='Segna risolta').click()
    p.get_by_role('button', name='Conferma').click()
    p.get_by_role('button', name='Chiudi').click()
    p.fill('textarea[name=motivo]', 'Confermato dal cliente')
    p.get_by_role('button', name='Conferma').click()
    expect(p.locator('.intestazione .stato-ric')).to_have_text('Chiusa')
    expect(p.locator('.azioni-stato')).to_have_count(0)
    p.get_by_role('button', name='Lavorazione').click()
    expect(p.locator('.dati')).to_contain_text(f'BF-{anno}-0001 · chiusa')
    p.get_by_role('button', name='Storico').click()
    righe = p.locator('table.elenco tbody tr')
    expect(righe.nth(0)).to_contain_text('Chiusa')
    expect(righe.nth(2)).to_contain_text('Riaperta')
    expect(righe.nth(2)).to_contain_text('due sconti')

    passo('H2 pina avvia la stima della CR; un ticket di assistenza attende il cliente e si annulla')
    p.goto(f'{BASE}/richieste')
    p.get_by_role('link', name=f'CR-{anno}-0001').click()
    p.get_by_role('button', name='Avvia la stima').click()
    p.get_by_role('button', name='Conferma').click()
    expect(p.locator('.intestazione .stato-ric')).to_have_text('In stima')
    p.goto(f'{BASE}/richieste')
    p.get_by_role('button', name='Nuova richiesta').click()
    p.locator('.menu a[data-tipo=assistenza]').click()
    p.select_option('select[name=progettoId]', label='ALFA · Portale clienti')
    p.fill('input[name=titolo]', 'Il portale non risponde')
    p.select_option('select[name=priorita]', 'bloccante')
    p.get_by_role('button', name='Registra').click()
    expect(p.get_by_role('heading', name=f'AS-{anno}-0001 · Il portale non risponde')).to_be_visible()
    p.get_by_role('button', name='Prendi in carico').click()
    p.locator('.scelta-risorse label', has_text='Tito').locator('input').check()
    p.get_by_role('button', name='Conferma').click()
    p.get_by_role('button', name='In attesa del cliente').click()
    p.fill('textarea[name=motivo]', 'Servono i log del server')
    p.get_by_role('button', name='Conferma').click()
    expect(p.locator('.intestazione .stato-ric')).to_have_text('In attesa del cliente')
    p.get_by_role('button', name='Riprendi').click()
    p.get_by_role('button', name='Conferma').click()
    p.get_by_role('button', name='Annulla', exact=True).first.click()
    p.fill('textarea[name=motivo]', 'Problema della rete del cliente')
    p.get_by_role('button', name='Conferma').click()
    expect(p.locator('.intestazione .stato-ric')).to_have_text('Annullata')

    passo('H3 tito stima la CR in giornate, senza importi')
    entra(p, 'tito')
    p.goto(f'{BASE}/richieste')
    p.get_by_role('link', name=f'CR-{anno}-0001').click()
    p.get_by_role('button', name='Stima e preventivo').click()
    expect(p.locator('aside.riquadro')).to_have_count(0)
    expect(p.locator('input[name=contingenza]')).to_be_disabled()
    p.get_by_role('button', name='+ Gruppo').click()
    gruppo = p.locator('.gruppo').first
    gruppo.locator('input.nome-gruppo').fill('Sviluppo export')
    scelta = gruppo.locator('table.voci tbody tr').first.locator('select')
    scelta.select_option(scelta.locator('option', has_text=re.compile('^P-SS ')).get_attribute('value'))
    gruppo.locator('table.voci tbody tr').first.locator('input[type=number]').fill('4')
    expect(p.locator('.salvataggio')).to_have_text('Salvato', timeout=10_000)
    expect(p.locator('.totale-generale')).to_contain_text('4 gg')
    expect(p.locator('button[data-azione=inviaPreventivo]')).to_have_count(0)

    passo('H3 pina vede costo, prezzo e margine, manda il preventivo e lo scarica in Word')
    entra(p, 'pina')
    p.goto(f'{BASE}/richieste')
    p.get_by_role('link', name=f'CR-{anno}-0001').click()
    p.get_by_role('button', name='Stima e preventivo').click()
    riquadro = p.locator('aside.riquadro')
    expect(riquadro).to_contain_text('1.120,00 €')
    expect(riquadro).to_contain_text('1.920,00 €')
    expect(riquadro).to_contain_text('41,7%')
    p.fill('textarea[name=condizioni]', 'Consegna entro 10 giorni lavorativi dall\'approvazione.')
    expect(p.locator('.salvataggio')).to_have_text('Salvato', timeout=10_000)
    p.get_by_role('button', name='Invia il preventivo').click()
    p.get_by_role('button', name='Conferma').click()
    expect(p.locator('.intestazione .stato-ric')).to_have_text('Preventivo inviato')
    p.get_by_role('button', name='Stima e preventivo').click()
    expect(p.locator('.preventivo')).to_contain_text('versione 1')
    expect(p.locator('input[name=contingenza]')).to_be_disabled()
    p.locator('.preventivo').get_by_role('button', name=re.compile('^Scarica')).click()
    with p.expect_download() as scaricato:
        p.get_by_role('menuitem', name='Preventivo in Word (.docx)').click()
    assert scaricato.value.suggested_filename == f'CR-{anno}-0001.docx', scaricato.value.suggested_filename
    with open(scaricato.value.path(), 'rb') as f:
        testo_word = zipfile.ZipFile(io.BytesIO(f.read())).read('word/document.xml').decode()
    assert '1.920,00 €' in testo_word and 'Consegna entro 10 giorni' in testo_word and '1.120' not in testo_word

    passo('H3 pina registra l\'approvazione del cliente e prende in carico la CR')
    p.get_by_role('button', name='Approvata dal cliente').click()
    p.fill('input[name=riferimento]', 'Mail del cliente di oggi')
    p.get_by_role('button', name='Conferma').click()
    expect(p.locator('.intestazione .stato-ric')).to_have_text('Approvata')
    p.get_by_role('button', name='Prendi in carico').click()
    expect(p.locator('input[name=stimaGiorni]')).to_have_value('4')
    p.locator('.scelta-risorse label', has_text='Rita').locator('input').check()
    p.get_by_role('button', name='Conferma').click()
    expect(p.locator('.dati')).to_contain_text(f'CR-{anno}-0001 · aperta alle ore')
    expect(p.locator('.dati')).to_contain_text('4 gg')
    p.screenshot(path=f'{SCREENSHOT}/richieste-h3.png', full_page=True)

    passo('H1 carlo trova le richieste nello Storico')
    entra(p, 'carlo')
    p.goto(f'{BASE}/consuntivazione/storico')
    expect(p.get_by_text(re.compile(f'BF-{anno}-0001 · Totale ordine errato')).first).to_be_visible()
    expect(p.get_by_text(re.compile(f'CR-{anno}-0001 · Export degli ordini')).first).to_be_visible()
    p.screenshot(path=f'{SCREENSHOT}/richieste-h1-storico.png', full_page=True)

    browser.close()
    print('Prova delle richieste superata')
