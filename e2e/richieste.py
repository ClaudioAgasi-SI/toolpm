"""
Prova nel browser delle Richieste (fase 7).
H1: rita (risorsa assegnata a un'attività di ALFA) apre Bug fixing dal menu, registra un BF su ALFA con richiedente,
data desiderata e un link, lo ritrova con il numero BF-AAAA-0001 e ne corregge la descrizione finché è nuovo; luca
(nessun progetto) non ha "Nuova richiesta" e non vede richieste; pina (PM di ALFA) vede il BF nell'elenco con i contatori,
lo cerca per richiedente, ne alza la priorità a bloccante e ne legge lo storico; dalla pagina del progetto ALFA registra
una change request (progetto già scelto) che prende il numero CR-AAAA-0001; tito (TL di ALFA) vede le due richieste
nelle loro sezioni; carlo (controller) le trova nello Storico come "BF-AAAA-0001 · …".

Prima: database preparato con backend/scripts/e2e-prepara.mjs, backend e frontend avviati (e2e/README.md).
Uso:  python3 e2e/richieste.py      (BASE=http://localhost:4201/toolpm, CHROME=/usr/bin/google-chrome)
"""
import datetime
import os
import re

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

    passo('H1 rita registra un bug fixing su ALFA dal menu')
    entra(p, 'rita')
    p.get_by_role('link', name='Bug fixing').first.click()
    expect(p.get_by_role('heading', name='Bug fixing')).to_be_visible()
    expect(p.get_by_text('Nessuna richiesta.')).to_be_visible()
    p.get_by_role('link', name='Nuova richiesta').click()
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
    p.goto(f'{BASE}/richieste/bf')
    expect(p.get_by_text('Nessuna richiesta.')).to_be_visible()
    expect(p.get_by_role('link', name='Nuova richiesta')).to_have_count(0)

    passo('H1 pina vede il BF con i contatori, lo cerca e alza la priorità')
    entra(p, 'pina')
    p.goto(f'{BASE}/richieste/bf')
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
    sezione.get_by_role('link', name='Change request').click()
    expect(p.get_by_role('heading', name=re.compile('Nuova richiesta · Change request'))).to_be_visible()
    expect(p.locator('select[name=progettoId] option:checked')).to_contain_text('ALFA')
    p.fill('input[name=titolo]', 'Export degli ordini in Excel')
    p.select_option('select[name=origine]', 'riunione')
    p.get_by_role('button', name='Registra').click()
    expect(p.get_by_role('heading', name=f'CR-{anno}-0001 · Export degli ordini in Excel')).to_be_visible()

    passo('H1 tito (TL di ALFA) vede le due richieste nelle loro sezioni')
    entra(p, 'tito')
    p.goto(f'{BASE}/richieste/cr')
    expect(p.locator(f'tr[data-numero="CR-{anno}-0001"]')).to_be_visible()
    p.get_by_role('link', name='Bug fixing').first.click()
    expect(p.locator(f'tr[data-numero="BF-{anno}-0001"]')).to_contain_text('Bloccante')
    p.goto(f'{BASE}/richieste/re')
    expect(p.get_by_text('Nessuna richiesta.')).to_be_visible()

    passo('H1 carlo trova le richieste nello Storico')
    entra(p, 'carlo')
    p.goto(f'{BASE}/consuntivazione/storico')
    expect(p.get_by_text(re.compile(f'BF-{anno}-0001 · Totale ordine errato')).first).to_be_visible()
    expect(p.get_by_text(re.compile(f'CR-{anno}-0001 · Export degli ordini')).first).to_be_visible()
    p.screenshot(path=f'{SCREENSHOT}/richieste-h1-storico.png', full_page=True)

    browser.close()
    print('Prova delle richieste superata')
