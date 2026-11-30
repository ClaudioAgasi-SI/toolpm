"""
Prova nel browser delle Offerte (fase 5, blocco F2): nuova offerta con numero assegnato, stima dell'esempio
"Portale ordini" dell'analisi inserita dalla pagina (stessi numeri al centesimo), prezzo a corpo, TL stimatore
che stima i giorni senza vedere euro né in pagina né nelle risposte, PM non coinvolto che non vede l'offerta.

Prima: database preparato con backend/scripts/e2e-prepara.mjs E POI backend/scripts/e2e-offerte.mjs, backend e
frontend avviati (e2e/README.md).
Uso:  python3 e2e/offerte.py            (BASE=http://localhost:4201/toolpm, CHROME=/usr/bin/google-chrome)
"""
import json
import os
import re

from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get('BASE', 'http://localhost:4201/toolpm')
CHROME = os.environ.get('CHROME', '/usr/bin/google-chrome')
SCREENSHOT = os.environ.get('SCREENSHOT', '/tmp')
VIETATI = re.compile(r'centesimi|sconto|margine|prezzo|^costo|vendita|ruoliSenza', re.I)

PORTALE = [
    ('Analisi', [('P-PM', '2'), ('P-AN', '10')]),
    ('Sviluppo', [('P-SS', '20'), ('P-SJ', '30')]),
    ('Collaudo', [('P-TE', '8')]),
]


def passo(titolo):
    print(f'- {titolo}')


def entra(p, chi):
    p.context.clear_cookies()
    p.goto(f'{BASE}/accesso')
    p.fill('input[name=email]', f'{chi}@prova.it')
    p.fill('input[name=password]', 'Password-e2e-1')
    p.click('button[type=submit]')
    p.wait_for_url(lambda u: '/accesso' not in u)


def chiavi(v):
    if isinstance(v, list):
        return [k for x in v for k in chiavi(x)]
    if isinstance(v, dict):
        return [k for kk, x in v.items() for k in [kk, *chiavi(x)]]
    return []


def controlla_risposte(risposte):
    """Nessun campo in euro nelle risposte JSON arrivate finora (da leggere prima di cambiare pagina)."""
    n = 0
    for r in risposte:
        if r.ok and 'json' in (r.headers.get('content-type') or ''):
            vietati = [k for k in chiavi(json.loads(r.text())) if VIETATI.search(k)]
            assert not vietati, (r.url, vietati)
            n += 1
    risposte.clear()
    return n


def salvato(p):
    expect(p.locator('.salvataggio')).to_have_text('Salvato', timeout=10_000)


def riquadro(p, voce):
    return p.locator('.riquadro dt', has_text=re.compile(f'^{voce}$')).locator('xpath=following-sibling::dd[1]')


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=CHROME)
    p = browser.new_page(viewport={'width': 1400, 'height': 1000})

    passo('commerciale: nuova offerta a corpo per PORT con tito stimatore; il numero lo assegna il sistema')
    entra(p, 'cora')
    p.goto(f'{BASE}/offerte')
    p.get_by_role('link', name='Offerte', exact=True).click()
    p.get_by_role('link', name='Nuova offerta').click()
    p.fill('input[name=titolo]', 'Portale ordini')
    p.select_option('select[name=clienteId]', label='PORT — Portale S.r.l.')
    p.select_option('select[name=tipo]', 'corpo')
    p.select_option('select[name=nuovoStimatore]', label='tito@prova.it (TL)')
    p.get_by_role('button', name="Crea l'offerta").click()
    expect(p.locator('h1')).to_contain_text(re.compile(r'OFF-\d{4}-\d{4} · Portale ordini'))
    numero = p.locator('h1').inner_text().split(' · ')[0]
    url_offerta = p.url

    passo('commerciale: stima "Portale ordini" (70 gg, contingenza 10%, sconto 5%) dalla pagina')
    p.fill('input[name=contingenza]', '10')
    for i, (nome, voci) in enumerate(PORTALE):
        p.get_by_role('button', name='+ Gruppo').click()
        gruppo = p.locator('.gruppo').nth(i)
        gruppo.locator('input.nome-gruppo').fill(nome)
        for j, (ruolo, giorni) in enumerate(voci):
            if j:
                gruppo.get_by_role('button', name='+ Voce').click()
            riga = gruppo.locator('table.voci tbody tr').nth(j)
            scelta = riga.locator('select')
            scelta.select_option(scelta.locator('option', has_text=re.compile(f'^{ruolo} ')).get_attribute('value'))
            riga.locator('input[type=number]').fill(giorni)
    p.fill('input[name=sconto]', '5')
    salvato(p)
    expect(p.locator('.totale-generale')).to_contain_text('77 gg')
    expect(riquadro(p, 'Costo stimato')).to_have_text('18.867,20 €')
    expect(riquadro(p, 'Prezzo da listino')).to_have_text('32.274,00 €')
    expect(riquadro(p, 'Prezzo calcolato')).to_have_text('30.660,30 €')
    expect(riquadro(p, 'Margine')).to_contain_text('11.793,10 €')
    expect(riquadro(p, 'Margine')).to_contain_text('38,5%')
    expect(p.locator('.gruppo').nth(1).locator('.giorni-gruppo')).to_have_text('55 gg')

    passo('commerciale: prezzo a corpo 30.000 € → margine 11.132,80 € (37,1%)')
    p.fill('input[name=corpo]', '30000')
    salvato(p)
    expect(riquadro(p, "Prezzo dell'offerta")).to_have_text('30.000,00 €')
    expect(riquadro(p, 'Margine')).to_contain_text('11.132,80 €')
    expect(riquadro(p, 'Margine')).to_contain_text('37,1%')
    p.screenshot(path=f'{SCREENSHOT}/e2e-offerte-stima.png', full_page=True)

    passo('commerciale: la stima resta dopo il ricaricamento')
    p.reload()
    expect(riquadro(p, 'Margine')).to_contain_text('11.132,80 €')
    expect(p.locator('.gruppo')).to_have_count(3)

    passo('TL stimatore: stima i giorni, nessun euro in pagina né nelle risposte')
    risposte = []
    p.on('response', lambda r: risposte.append(r) if '/api/offerte' in r.url and r.request.method in ('GET', 'PUT') and 'listino' not in r.url else None)
    entra(p, 'tito')
    p.goto(url_offerta)
    expect(p.locator('h1')).to_contain_text(numero)
    expect(p.locator('.riquadro')).to_have_count(0)
    expect(p.locator('input[name=contingenza]')).to_be_disabled()
    collaudo = p.locator('.gruppo').nth(2)
    collaudo.locator('table.voci tbody tr').first.locator('input[type=number]').fill('10')
    salvato(p)
    expect(p.locator('.totale-generale')).to_contain_text('79,2 gg')
    assert '€' not in p.locator('main').inner_text(), 'Il TL vede importi in euro'
    p.screenshot(path=f'{SCREENSHOT}/e2e-offerte-tl.png', full_page=True)
    controllate = controlla_risposte(risposte)
    p.goto(f'{BASE}/offerte/elenco')
    expect(p.locator('table.elenco tbody tr', has_text=numero)).to_have_count(1)
    assert '€' not in p.locator('main').inner_text()
    controllate += controlla_risposte(risposte)
    assert controllate >= 3, controllate  # dettaglio, salvataggio della stima, elenco

    passo('PM non coinvolto: non vede l\'offerta né nell\'elenco né dal collegamento')
    entra(p, 'pina')
    p.goto(f'{BASE}/offerte/elenco')
    expect(p.locator('table.elenco tbody')).to_contain_text('Nessuna offerta')
    p.goto(url_offerta)
    expect(p.locator('.errore')).to_contain_text('non trovata')

    passo('PMSenior: vede costi e margine aggiornati dalla stima del TL')
    entra(p, 'sara')
    p.goto(url_offerta)
    expect(riquadro(p, 'Costo stimato')).to_have_text('19.360,00 €')

    browser.close()
    print('Prova delle Offerte superata.')
