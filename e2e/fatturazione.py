"""
Prova nel browser della Fatturazione e SAL (fase 6).
G1: milestone di progetto nella pagina del progetto ALFA (Anagrafiche): pina (PM di ALFA) aggiunge una milestone già
scaduta e una futura con le attività, vede il ritardo, la segna raggiunta, ne annulla e ripristina un'altra; tito (TL
di ALFA) le legge senza comandi; luca (risorsa) non vede la sezione; carlo (controller) le trova nello Storico.

Prima: database preparato con backend/scripts/e2e-prepara.mjs, backend e frontend avviati (e2e/README.md).
Uso:  python3 e2e/fatturazione.py      (BASE=http://localhost:4201/toolpm, CHROME=/usr/bin/google-chrome)
"""
import datetime
import os
import re

from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get('BASE', 'http://localhost:4201/toolpm')
CHROME = os.environ.get('CHROME', '/usr/bin/google-chrome')
SCREENSHOT = os.environ.get('SCREENSHOT', '/tmp')


def passo(titolo):
    print(f'- {titolo}')


def entra(p, chi):
    p.context.clear_cookies()
    p.goto(f'{BASE}/accesso')
    p.fill('input[name=email]', f'{chi}@prova.it')
    p.fill('input[name=password]', 'Password-e2e-1')
    p.click('button[type=submit]')
    p.wait_for_url(lambda u: '/accesso' not in u)


def apri_alfa(p):
    p.goto(f'{BASE}/comuni/progetti')
    p.get_by_role('link', name=re.compile('ALFA')).first.click()
    expect(p.get_by_role('heading', name=re.compile('ALFA'))).to_be_visible()


oggi = datetime.date.today()
passata = (oggi - datetime.timedelta(days=5)).isoformat()
futura = (oggi + datetime.timedelta(days=40)).isoformat()

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=CHROME)
    p = browser.new_page(viewport={'width': 1400, 'height': 1000})

    passo('G1: pina pianifica due milestone di ALFA, una già scaduta')
    entra(p, 'pina')
    apri_alfa(p)
    sezione = p.locator('section.milestone')
    expect(sezione.get_by_role('heading', name='Milestone di progetto')).to_be_visible()
    expect(sezione).to_contain_text('Nessuna milestone pianificata')
    sezione.locator('input[name=nm-nome]').fill('Rilascio 1')
    sezione.locator('input[name=nm-data]').fill(passata)
    sezione.locator('tr.nuova label', has_text='SVI').locator('input').check()
    sezione.get_by_role('button', name='Aggiungi').click()
    riga1 = sezione.locator('tr[data-milestone="1"]')
    expect(riga1).to_contain_text('Rilascio 1')
    expect(riga1).to_contain_text('SVI')
    expect(riga1).to_contain_text('in ritardo di 5 giorni')
    sezione.locator('input[name=nm-nome]').fill('Collaudo')
    sezione.locator('input[name=nm-descr]').fill('Con il cliente')
    sezione.locator('input[name=nm-data]').fill(futura)
    sezione.locator('tr.nuova label', has_text='TEST').locator('input').check()
    sezione.get_by_role('button', name='Aggiungi').click()
    riga2 = sezione.locator('tr[data-milestone="2"]')
    expect(riga2).to_contain_text('Collaudo')
    expect(riga2).to_contain_text('Pianificata')

    passo('G1: modifica, raggiunta (con lo scarto in giorni), annullata e ripristinata')
    riga2.get_by_role('button', name='Modifica').click()
    riga2.locator('input[name^="n-"]').fill('Collaudo finale')
    riga2.get_by_role('button', name='Salva').click()
    expect(riga2).to_contain_text('Collaudo finale')
    riga1.get_by_role('button', name='Raggiunta').click()
    riga1.locator('input[type=date]').fill(oggi.isoformat())
    riga1.get_by_role('button', name='Conferma').click()
    expect(riga1).to_contain_text('Raggiunta')
    expect(riga1).to_contain_text('5 giorni dopo la data prevista')
    expect(riga1.get_by_role('button', name='Riporta a pianificata')).to_be_visible()
    riga2.get_by_role('button', name='Annulla').click()
    riga2.locator('input[name^="m-"]').fill('Tolto dal perimetro')
    riga2.get_by_role('button', name='Conferma').click()
    expect(riga2).to_contain_text('Annullata')
    expect(riga2).to_contain_text('Tolto dal perimetro')
    p.screenshot(path=f'{SCREENSHOT}/e2e-fatturazione-milestone.png', full_page=True)
    riga2.get_by_role('button', name='Riporta a pianificata').click()
    expect(riga2).to_contain_text('Pianificata')

    passo('G1: tito (TL di ALFA) legge le milestone senza comandi; luca non vede la sezione')
    entra(p, 'tito')
    apri_alfa(p)
    sezione = p.locator('section.milestone')
    expect(sezione.locator('tr[data-milestone="2"]')).to_contain_text('Collaudo finale')
    expect(sezione.get_by_role('button')).to_have_count(0)
    entra(p, 'luca')
    apri_alfa(p)
    expect(p.get_by_role('heading', name='Attività')).to_be_visible()
    expect(p.locator('section.milestone')).to_have_count(0)

    passo('G1: carlo (controller) trova le milestone nello Storico')
    entra(p, 'carlo')
    p.goto(f'{BASE}/consuntivazione/storico')
    p.locator('select[name=collezione]').select_option(label='Milestone di progetto')
    storico = p.locator('table.elenco tbody')
    expect(storico).to_contain_text('ALFA · M1 Rilascio 1')
    expect(storico).to_contain_text('Milestone raggiunta')
    expect(storico).to_contain_text('Milestone annullata')

    browser.close()
    print('Prova della Fatturazione superata.')
