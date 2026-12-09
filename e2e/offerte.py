"""
Prova nel browser delle Offerte (fase 5).
F2: nuova offerta con numero assegnato, stima dell'esempio "Portale ordini" dell'analisi inserita dalla pagina
(stessi numeri al centesimo), prezzo a corpo, TL stimatore che stima i giorni senza vedere euro né in pagina né
nelle risposte, PM non coinvolto che non vede l'offerta.
F3: ciclo di vita dalla barra di stato: invio in approvazione, rifiuto con motivo, approvazione del PMSenior,
invio al cliente, nuova revisione con confronto, esito "persa" con motivo.
F4: un'altra offerta "Portale ordini" vinta apre l'anteprima del progetto; scelti PM e centro di costo e
rinominata un'attività, il progetto nasce con 77 giorni e 18.867,20 € di stima manageriale e tre attività;
la scheda costi del progetto mostra l'offerta con ricavo e margine previsti; un secondo progetto non si crea.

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
# Origine delle API: quella del frontend (il proxy di ng serve inoltra /api al backend).
API = re.sub(r'/toolpm/?$', '', BASE)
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


def chiama(p, metodo, url, dati=None):
    """Chiamata alle API con i cookie della pagina (per preparare in fretta i dati di un passo)."""
    r = p.request.fetch(f'{API}{url}', method=metodo, data=dati)
    assert r.ok, (metodo, url, r.status, r.text())
    return r.json()


def azione(p, nome):
    """Pulsante della barra di stato e conferma del suo modulo."""
    p.locator('.barra-stato .azioni').get_by_role('button', name=nome, exact=True).click()
    p.locator('.barra-stato form').get_by_role('button', name=re.compile('^Conferma')).click()
    expect(p.locator('.barra-stato form')).to_have_count(0)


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

    passo('F3 commerciale: invia in approvazione; la stima non si modifica più')
    entra(p, 'cora')
    p.goto(url_offerta)
    azione(p, 'Invia in approvazione')
    expect(p.locator('.barra-stato')).to_contain_text('In approvazione')
    expect(p.locator('.barra-stato')).to_contain_text('preparata da cora@prova.it')
    expect(p.locator('.barra-stato')).to_contain_text("In attesa dell'approvazione di un PMSenior")
    expect(p.locator('.barra-stato .azioni button')).to_have_text(['Ritira'])
    expect(p.locator('input[name=contingenza]')).to_be_disabled()

    passo('F3 PMSenior: respinge con il motivo; torna in bozza con il motivo in vista')
    entra(p, 'sara')
    p.goto(url_offerta)
    expect(p.locator('.barra-stato .azioni button')).to_have_text(['Approva', 'Respingi', 'Ritira'])
    p.get_by_role('button', name='Respingi', exact=True).click()
    p.fill('textarea[name=motivo]', 'Rivedere i giorni di collaudo')
    p.get_by_role('button', name='Conferma: respingi').click()
    expect(p.locator('.barra-stato .respinta')).to_contain_text('Rivedere i giorni di collaudo')

    passo('F3 commerciale: reinvia; PMSenior approva; commerciale segna inviata al cliente')
    entra(p, 'cora')
    p.goto(url_offerta)
    azione(p, 'Invia in approvazione')
    entra(p, 'sara')
    p.goto(url_offerta)
    azione(p, 'Approva')
    expect(p.locator('.barra-stato')).to_contain_text('approvata da sara@prova.it')
    entra(p, 'cora')
    p.goto(url_offerta)
    azione(p, 'Segna inviata al cliente')
    expect(p.locator('.barra-stato .pallino').first).to_have_text('Inviata')
    expect(p.locator('.barra-stato')).to_contain_text('valida fino al')
    expect(p.locator('.barra-stato .azioni button')).to_have_text(['Nuova revisione', 'Vinta', 'Persa', 'Ritira'])

    passo('F3 commerciale: nuova revisione, collaudo a 12 gg, confronto con la revisione 1')
    azione(p, 'Nuova revisione')
    expect(p.locator('.sottotitolo')).to_contain_text('revisione 2')
    p.locator('.gruppo').nth(2).locator('table.voci tbody tr').first.locator('input[type=number]').fill('12')
    salvato(p)
    p.get_by_role('button', name='Revisioni (2)').click()
    confronto = p.locator('table.confronto')
    riga = lambda nome: confronto.locator('tbody tr').filter(has=p.locator('td', has_text=re.compile(f'^{nome}$')))
    expect(riga('Collaudo')).to_contain_text('+2,2')
    expect(riga('Giorni con contingenza')).to_contain_text('+2,2')
    expect(confronto.locator('tr.cambiata', has_text='Analisi')).to_have_count(0)
    p.screenshot(path=f'{SCREENSHOT}/e2e-offerte-revisioni.png', full_page=True)

    passo('F3: revisione 2 approvata e inviata, poi persa per prezzo')
    p.get_by_role('button', name='Stima').click()
    azione(p, 'Invia in approvazione')
    entra(p, 'sara')
    p.goto(url_offerta)
    azione(p, 'Approva')
    entra(p, 'cora')
    p.goto(url_offerta)
    azione(p, 'Segna inviata al cliente')
    p.get_by_role('button', name='Persa', exact=True).click()
    p.select_option('select[name=motivo]', 'Prezzo')
    p.fill('textarea[name=nota]', 'Concorrente più basso')
    p.get_by_role('button', name='Conferma: persa').click()
    expect(p.locator('.barra-stato .pallino').first).to_have_text('Persa')
    expect(p.locator('.barra-stato')).to_contain_text('Prezzo · Concorrente più basso')
    expect(p.locator('.barra-stato .azioni')).to_have_count(0)
    p.screenshot(path=f'{SCREENSHOT}/e2e-offerte-persa.png', full_page=True)

    passo('F4: seconda offerta "Portale ordini" preparata dalle API fino all\'invio al cliente')
    entra(p, 'cora')
    ruoli = {r['codice']: r['_id'] for r in chiama(p, 'GET', '/api/comuni/ruoli')}
    port = next(c['_id'] for c in chiama(p, 'GET', '/api/comuni/clienti') if c['codice'] == 'PORT')
    nuova = chiama(p, 'POST', '/api/offerte', {'clienteId': port, 'titolo': 'Portale ordini fase 2', 'tipo': 'corpo'})
    oid = nuova['_id']
    gruppi = [{'nome': n, 'voci': [{'ruoloId': ruoli[r], 'giorni': float(g)} for r, g in voci]} for n, voci in PORTALE]
    st = chiama(p, 'PUT', f'/api/offerte/{oid}/revisioni/1', {'versione': 1, 'gruppi': gruppi, 'contingenzaPercento': 10, 'scontoPercento': 5, 'prezzoACorpoCentesimi': 3000000})
    inv = chiama(p, 'POST', f'/api/offerte/{oid}/revisioni/1/approvazione', {'versione': st['versione']})
    entra(p, 'sara')
    chiama(p, 'POST', f'/api/offerte/{oid}/revisioni/1/esito-approvazione', {'decisione': 'approva', 'versione': inv['revisione']['versione']})
    entra(p, 'cora')
    chiama(p, 'POST', f'/api/offerte/{oid}/invio', {})

    passo('F4 commerciale: segna vinta dalla pagina e arriva all\'anteprima del progetto')
    p.goto(f'{BASE}/offerte/{oid}')
    p.locator('.barra-stato .azioni').get_by_role('button', name='Vinta', exact=True).click()
    p.locator('.barra-stato form').get_by_role('button', name=re.compile('^Conferma')).click()
    expect(p.locator('h1')).to_have_text("Nuovo progetto dall'offerta vinta")
    expect(p.locator('input[name=codice]')).to_have_value(re.compile(r'^PORT-\d{4}-\d{4}$'))
    expect(p.locator('.stime')).to_contain_text('77 gg')
    expect(p.locator('.stime')).to_contain_text('18.867,20 €')
    righe = p.locator('table.attivita tbody tr')
    expect(righe).to_have_count(3)
    expect(righe.nth(0).locator('td').nth(2)).to_have_text('13,2')
    expect(righe.nth(1).locator('td').nth(2)).to_have_text('55')
    expect(p.get_by_role('button', name='Crea il progetto')).to_be_disabled()

    passo('F4 commerciale: sceglie PM e centro di costo, rinomina un\'attività, crea il progetto')
    codice_progetto = p.locator('input[name=codice]').input_value()
    p.select_option('select[name=centroCostoId]', label='CDC-SVI — Sviluppo')
    p.select_option('select[name=pmRisorsaId]', label='Pina Prova (PM)')
    righe.nth(0).locator('input').nth(1).fill('Analisi funzionale')
    p.screenshot(path=f'{SCREENSHOT}/e2e-offerte-progetto.png', full_page=True)
    p.get_by_role('button', name='Crea il progetto').click()
    p.wait_for_url(re.compile(r'/comuni/progetti/[0-9a-f]{24}$'))
    pid = p.url.rsplit('/', 1)[-1]
    expect(p.locator('main')).to_contain_text(codice_progetto)
    expect(p.locator('main')).to_contain_text('Analisi funzionale')

    passo('F4: l\'offerta mostra il progetto e non propone più di crearlo; il secondo tentativo è rifiutato')
    p.goto(f'{BASE}/offerte/{oid}')
    expect(p.locator('.barra-stato')).to_contain_text(f'Progetto {codice_progetto}')
    expect(p.locator('.barra-stato .azioni')).to_have_count(0)
    r = p.request.post(f'{API}/api/offerte/{oid}/progetto', data={'codice': codice_progetto + '-2'})
    assert r.status == 409, r.status

    passo('F4 PM del progetto: la scheda costi mostra l\'offerta con ricavo e margine previsti')
    entra(p, 'pina')
    p.goto(f'{BASE}/consuntivazione/progetti/{pid}')
    expect(p.locator('.offerta')).to_contain_text(nuova['numero'])
    expect(p.locator('.offerta')).to_contain_text('ricavo previsto 30.000,00 €')
    expect(p.locator('.offerta')).to_contain_text('margine previsto 11.132,80 € (37,1%)')
    p.screenshot(path=f'{SCREENSHOT}/e2e-offerte-scheda.png', full_page=True)

    passo('F4 PM del progetto: apre l\'offerta dalla scheda e la legge, senza poterla modificare')
    p.locator('.offerta a').click()
    expect(p.locator('h1')).to_contain_text(nuova['numero'])
    expect(p.locator('main')).to_contain_text('Sei PM del progetto nato da questa offerta')
    expect(riquadro(p, 'Costo stimato')).to_have_text('18.867,20 €')
    expect(p.locator('.barra-stato .azioni')).to_have_count(0)
    expect(p.locator('input[name=contingenza]')).to_be_disabled()

    browser.close()
    print('Prova delle Offerte superata.')
