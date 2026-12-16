"""
Prova nel browser della Fatturazione e SAL (fase 6).
G1: milestone di progetto nella pagina del progetto ALFA (Anagrafiche): pina (PM di ALFA) aggiunge una milestone già
scaduta e una futura con le attività, vede il ritardo, la segna raggiunta, ne annulla e ripristina un'altra; tito (TL
di ALFA) le legge senza comandi; luca (risorsa) non vede la sezione; carlo (controller) le trova nello Storico.
G2: dalla pagina del progetto pina apre il piano di fatturazione di ALFA, aggiunge un accordo a corpo da 30.000 € con
tre rate (30% e 40% a una data, 30% legata alla milestone "Collaudo finale"), vede la differenza finché le rate non
fanno il valore, aggiunge un canone mensile da 1.500 €, salva e conferma; toglie l'ultima rata del canone con il
motivo; tito (TL) vede il piano senza importi né comandi; luca non entra; carlo (controller) vede l'elenco dei piani
con il valore e il piano nello Storico.
G3: pina dà il via libera alla prima rata e segna raggiunta la milestone del collaudo (la terza rata diventa da
fatturare); carlo (controller) in Da fatturare mette le due rate su una fattura, ne storna una, la rifattura con un
importo diverso spiegato in una nota e scarica il CSV; tito (TL) non vede rate; nello Storico i passaggi delle rate.
G4 (dati di scripts/e2e-fatturazione.mjs: 12 giornate SVS approvate su ALFA nel mese scorso, avanzamento al 30%): pina
aggiunge al piano un accordo a consuntivo a 400 € al giorno; carlo chiude il mese scorso e trova in Da fatturare la rata
del consuntivo da 4.800 €, poi in Ricavo maturato il SAL interno salvato (consuntivo 4.800 €, a corpo 9.000 € al 30%)
per progetto e per cliente, e ne scarica il CSV; pina scarica dal piano il rendiconto del mese; la scheda costi di ALFA
mostra la fatturazione; tito vede il maturato senza euro.

Prima: database preparato con backend/scripts/e2e-prepara.mjs e poi backend/scripts/e2e-fatturazione.mjs, backend e
frontend avviati (e2e/README.md).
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
API = re.sub(r'/toolpm/?$', '', BASE)
inizio_scorso = (oggi.replace(day=1) - datetime.timedelta(days=1)).replace(day=1)
mese_scorso = inizio_scorso.strftime('%Y-%m')


def scaricato_csv(p, pulsante):
    """Clic su un pulsante Scarica, voce CSV: il testo del file."""
    with p.expect_download() as d:
        pulsante.click()
        p.get_by_role('menuitem', name=re.compile('CSV')).click()
    return open(d.value.path(), encoding='utf-8-sig').read()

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
    expect(storico).to_contain_text('Annullata')

    passo('G2: pina prepara il piano di fatturazione di ALFA: a corpo con tre rate e un canone')
    entra(p, 'pina')
    apri_alfa(p)
    p.get_by_role('link', name='Piano di fatturazione →').click()
    expect(p.get_by_role('heading', name=re.compile('Piano di fatturazione — ALFA'))).to_be_visible()
    expect(p.get_by_text('Il progetto non ha ancora un piano di fatturazione')).to_be_visible()
    p.locator('.barra .aggiungi').get_by_role('button', name='A corpo').click()
    accordo = p.locator('section.accordo').first
    accordo.locator('input[name=nome-0]').fill('Sviluppo')
    accordo.locator('input[name=valore-0]').fill('30000')
    accordo.locator('input[name="perc-0-0"]').fill('30')
    accordo.locator('input[name="data-0-0"]').fill((oggi + datetime.timedelta(days=10)).isoformat())
    accordo.locator('input[name="descr-0-0"]').fill('Alla firma')
    expect(accordo.locator('p.totale')).to_contain_text('mancano 21.000,00 €')
    accordo.get_by_role('button', name='+ Rata').click()
    accordo.locator('input[name="perc-0-1"]').fill('40')
    accordo.locator('input[name="data-0-1"]').fill((oggi + datetime.timedelta(days=60)).isoformat())
    accordo.get_by_role('button', name='+ Rata').click()
    accordo.locator('input[name="perc-0-2"]').fill('30')
    accordo.locator('select[name="cond-0-2"]').select_option('milestone')
    accordo.locator('select[name="ms-0-2"]').select_option(label='M2 Collaudo finale')
    expect(accordo.locator('p.totale')).to_have_text(re.compile('Le rate fanno 30.000,00 € su un valore di 30.000,00 €'))
    p.locator('.barra .aggiungi').get_by_role('button', name='Canone').click()
    canone = p.locator('section.accordo').nth(1)
    canone.locator('input[name=canone-1]').fill('1500')
    primo = (oggi.replace(day=1) + datetime.timedelta(days=32)).replace(day=1)
    canone.locator('input[name=dal-1]').fill(primo.isoformat())
    p.get_by_role('button', name='Salva').click()
    expect(p.locator('h1 .stato')).to_have_text('In bozza')
    expect(p.locator('.problemi')).to_have_count(0)
    righe_canone = canone.locator('table.rate tbody tr')
    expect(righe_canone.first).to_contain_text('1.500,00 €')
    n = righe_canone.count()
    assert 11 <= n <= 13, n
    p.get_by_role('button', name='Conferma il piano').click()
    expect(p.locator('h1 .stato')).to_have_text('Confermato')

    passo('G2: pina toglie l\'ultima rata del canone con il motivo')
    ultima = righe_canone.last
    ultima.get_by_role('button', name='Togli').click()
    ultima.locator('input').fill('Il contratto di assistenza termina prima')
    ultima.get_by_role('button', name='Conferma').click()
    expect(righe_canone.last).to_contain_text('Tolta')
    expect(righe_canone.last).to_contain_text('Il contratto di assistenza termina prima')
    p.screenshot(path=f'{SCREENSHOT}/e2e-fatturazione-piano.png', full_page=True)

    passo('G2: tito (TL) vede il piano senza importi né comandi; luca non entra')
    url_piano = p.url
    entra(p, 'tito')
    p.goto(url_piano)
    expect(p.locator('section.accordo')).to_have_count(2)
    expect(p.locator('body')).not_to_contain_text('€')
    expect(p.get_by_role('button', name='Salva')).to_have_count(0)
    expect(p.locator('section.accordo input:enabled, section.accordo select:enabled')).to_have_count(0)
    entra(p, 'luca')
    p.goto(url_piano)
    p.wait_for_url(lambda u: '/fatturazione/' not in u)

    passo('G2: carlo vede l\'elenco dei piani con il valore e il piano nello Storico')
    entra(p, 'carlo')
    p.goto(f'{BASE}/fatturazione/progetti')
    riga = p.locator('tr[data-progetto=ALFA]')
    expect(riga).to_contain_text('Confermato')
    expect(riga).to_contain_text('30.000,00 €')
    p.goto(f'{BASE}/consuntivazione/storico')
    p.locator('select[name=collezione]').select_option(label='Piano di fatturazione')
    expect(p.locator('table.elenco tbody')).to_contain_text('ALFA · piano di fatturazione')
    expect(p.locator('table.elenco tbody')).to_contain_text('Piano confermato')

    passo('G3: pina dà il via libera alla prima rata e segna raggiunta la milestone del collaudo')
    entra(p, 'pina')
    p.goto(url_piano)
    sviluppo = p.locator('section.accordo').first
    sviluppo.locator('tr[data-rata="1"]').get_by_role('button', name='Via libera').click()
    prima = sviluppo.locator('tr.fissa[data-rata="1"]')
    expect(prima).to_contain_text('Da fatturare')
    expect(prima).to_contain_text('(via libera)')
    apri_alfa(p)
    collaudo = p.locator('section.milestone tr[data-milestone="2"]')
    collaudo.get_by_role('button', name='Raggiunta').click()
    collaudo.locator('input[type=date]').fill(oggi.isoformat())
    collaudo.get_by_role('button', name='Conferma').click()
    expect(collaudo).to_contain_text('Raggiunta')
    p.goto(url_piano)
    expect(p.locator('section.accordo').first.locator('tr.fissa[data-rata="3"]')).to_contain_text('Da fatturare')

    passo('G3: carlo mette le due rate su una fattura')
    entra(p, 'carlo')
    p.goto(f'{BASE}/fatturazione')
    p.get_by_role('link', name='Da fatturare').click()
    expect(p.get_by_role('heading', name='Da fatturare')).to_be_visible()
    r1 = p.locator('tr[data-rata="ALFA-Sviluppo-1"]')
    r3 = p.locator('tr[data-rata="ALFA-Sviluppo-3"]')
    expect(r1).to_contain_text('9.000,00 €')
    expect(r3).to_contain_text('Milestone raggiunta: M2 Collaudo finale')
    expect(p.locator('table.rate tfoot')).to_contain_text('18.000,00 €')
    r1.locator('input[type=checkbox]').check()
    r3.locator('input[type=checkbox]').check()
    expect(p.locator('.selezione')).to_contain_text('2 rate selezionate · 18.000,00 €')
    p.get_by_role('button', name='Segna fatturate su una fattura').click()
    p.locator('input[name=m-numero]').fill('FT/E2E/1')
    p.locator('[data-pannello=multipla]').get_by_role('button', name='Conferma').click()
    expect(p.locator('p.ok')).to_contain_text('2 rate segnate fatturate con la fattura FT/E2E/1')
    expect(p.locator('table.rate tbody')).to_contain_text('Nessuna rata.')

    passo('G3: carlo storna la fattura della terza rata e la rifattura con un importo diverso')
    p.locator('select[name=stato]').select_option('fatturata')
    expect(r3).to_contain_text('FT/E2E/1')
    r3.get_by_role('button', name='Storna').click()
    p.locator('input[name=s-motivo]').fill('Nota di credito NC/E2E/1')
    p.get_by_role('button', name='Conferma storno').click()
    expect(p.locator('p.ok')).to_contain_text('Fattura stornata')
    expect(r3).to_have_count(0)
    p.locator('select[name=stato]').select_option('daFatturare')
    expect(r3).to_contain_text('1 storno')
    r3.get_by_role('button', name='Fatturata').click()
    p.locator('input[name=f-numero]').fill('FT/E2E/2')
    p.locator('input[name=f-importo]').fill('8000')
    conferma = p.locator('[data-pannello=fattura]').get_by_role('button', name='Conferma')
    expect(conferma).to_be_disabled()
    p.locator('input[name=f-nota]').fill('Sconto per il ritardo del collaudo')
    conferma.click()
    expect(p.locator('p.ok')).to_contain_text('segnata fatturata con la fattura FT/E2E/2')
    p.locator('select[name=stato]').select_option('fatturata')
    expect(r3).to_contain_text('FT/E2E/2')
    expect(r3).to_contain_text('Fatturati 8.000,00 €: Sconto per il ritardo del collaudo')
    p.screenshot(path=f'{SCREENSHOT}/e2e-fatturazione-da-fatturare.png', full_page=True)
    with p.expect_download() as scaricato:
        p.get_by_role('button', name=re.compile('Scarica')).click()
        p.get_by_role('menuitem', name=re.compile('CSV')).click()
    testo = open(scaricato.value.path(), encoding='utf-8-sig').read()
    assert 'FT/E2E/1' in testo and 'FT/E2E/2' in testo and 'Totale' in testo, testo

    passo('G3: tito (TL) non vede rate; nello Storico i passaggi delle rate')
    entra(p, 'tito')
    p.goto(f'{BASE}/fatturazione/da-fatturare')
    expect(p.locator('table.rate tbody')).to_contain_text('Nessuna rata.')
    entra(p, 'carlo')
    p.goto(f'{BASE}/consuntivazione/storico')
    p.locator('select[name=collezione]').select_option(label='Rata di fatturazione')
    storico = p.locator('table.elenco tbody')
    expect(storico).to_contain_text('ALFA · Sviluppo, rata 3')
    expect(storico).to_contain_text('Rata fatturata')
    expect(storico).to_contain_text('Fattura stornata')
    expect(storico).to_contain_text('Rata da fatturare')

    passo('G4: pina aggiunge al piano di ALFA un accordo a consuntivo a 400 € al giorno')
    entra(p, 'pina')
    p.goto(url_piano)
    p.locator('.barra .aggiungi').get_by_role('button', name='A consuntivo').click()
    evolutive = p.locator('section.accordo').nth(2)
    evolutive.locator('input[name=nome-2]').fill('Evolutive')
    evolutive.locator('input[name=valore-2]').fill('20000')
    evolutive.get_by_role('button', name='+ Tariffa').click()
    evolutive.locator('select[name="ruolo-2-0"]').select_option(label='SVS · Sviluppatore senior')
    evolutive.locator('input[name="tariffa-2-0"]').fill('400')
    evolutive.locator('input[name=dal-2]').fill(inizio_scorso.isoformat())
    p.get_by_role('button', name='Salva').click()
    expect(p.locator('app-riepilogo-fatturazione tr[data-accordo=Evolutive]')).to_be_visible()

    passo('G4: carlo chiude il mese scorso e trova la rata del consuntivo da 4.800 €')
    entra(p, 'carlo')
    r = p.request.post(f'{API}/api/consuntivazione/periodi/{mese_scorso.replace("-", "")}/chiusura', data={})
    assert r.ok, (r.status, r.text())
    p.goto(f'{BASE}/fatturazione/da-fatturare')
    rata = p.locator('tr[data-rata="ALFA-Evolutive-1"]')
    expect(rata).to_contain_text('Chiusura del mese')
    expect(rata).to_contain_text('4.800,00 €')

    passo('G4: carlo vede il ricavo maturato del mese chiuso, per progetto e per cliente, e scarica il CSV')
    p.goto(f'{BASE}/fatturazione')
    p.get_by_role('link', name='Ricavo maturato').click()
    expect(p.get_by_role('heading', name='Ricavo maturato')).to_be_visible()
    p.locator('input[name=mese]').fill(mese_scorso)
    expect(p.locator('p.fonte')).to_contain_text('SAL interno salvato')
    ev = p.locator('tr[data-accordo="ALFA-Evolutive"]')
    expect(ev).to_contain_text('12')
    expect(ev).to_contain_text('4.800,00 €')
    sv = p.locator('tr[data-accordo="ALFA-Sviluppo"]')
    expect(sv).to_contain_text('30%')
    expect(sv).to_contain_text('9.000,00 €')
    expect(p.locator('tr[data-riga=ALFA]')).to_contain_text('13.800,00 €')
    p.screenshot(path=f'{SCREENSHOT}/e2e-fatturazione-maturato.png', full_page=True)
    testo = scaricato_csv(p, p.get_by_role('button', name=re.compile('Scarica')))
    assert 'SAL interno salvato' in testo and 'Evolutive' in testo and 'Totale' in testo, testo
    p.locator('select[name=raggruppa]').select_option('cliente')
    expect(p.locator('table.maturato tbody tr').first).to_contain_text('1 progetto')
    expect(p.locator('table.maturato tfoot')).to_contain_text('13.800,00 €')

    passo('G4: pina scarica dal piano il rendiconto del mese scorso; la scheda costi mostra la fatturazione')
    entra(p, 'pina')
    p.goto(url_piano)
    riepilogo = p.locator('app-riepilogo-fatturazione')
    riepilogo.locator('input[name=mese-riepilogo]').fill(mese_scorso)
    expect(riepilogo).to_contain_text('mese chiuso, SAL interno salvato')
    expect(riepilogo.locator('tr[data-accordo=Evolutive]')).to_contain_text('4.800,00 €')
    testo = scaricato_csv(p, riepilogo.get_by_role('button', name=re.compile('Scarica il rendiconto')))
    assert 'Sviluppatore senior' in testo and '4800' in testo, testo
    p.goto(url_piano.replace('/fatturazione/progetti/', '/consuntivazione/progetti/'))
    scheda = p.locator('app-riepilogo-fatturazione')
    expect(scheda.get_by_role('heading', name='Fatturazione')).to_be_visible()
    expect(scheda).to_contain_text('Valore del piano')
    expect(scheda.get_by_role('link', name='Piano di fatturazione →')).to_be_visible()

    passo('G4: tito vede il ricavo maturato di ALFA senza euro')
    entra(p, 'tito')
    p.goto(f'{BASE}/fatturazione/maturato')
    p.locator('input[name=mese]').fill(mese_scorso)
    expect(p.locator('tr[data-accordo="ALFA-Evolutive"]')).to_contain_text('12')
    expect(p.locator('table.maturato')).not_to_contain_text('€')
    expect(p.locator('table.maturato th', has_text='Maturato')).to_have_count(0)

    browser.close()
    print('Prova della Fatturazione superata.')
