"""Run against the local CALMAPIT build. Usage: python qa/planner.py [http://127.0.0.1:3000]."""
from pathlib import Path
from urllib.parse import urlsplit
import re
import sys
from playwright.sync_api import expect, sync_playwright

URL = (sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:3000').rstrip('/')
assert urlsplit(URL).hostname in ('127.0.0.1', 'localhost', '::1')
out = Path(__file__).with_name('qa-results')
out.mkdir(exist_ok=True)
expect.set_options(timeout=5500)

def rx(pattern):
    return re.compile(pattern, re.I)

def action(root, name):
    return root.locator('button:visible, a:visible, [role=button]:visible, [role=tab]:visible').and_(
        root.get_by_role("button", name=rx(name)).or_(root.get_by_role("link", name=rx(name))).or_(
        root.get_by_role("tab", name=rx(name)))).first

def field(root, label):
    return root.get_by_label(rx(label)).and_(root.locator('input:visible, select:visible, textarea:visible')).first

def snap(page, key):
    page.evaluate('document.fonts.ready')
    page.screenshot(path=out / f'{key}.png', animations='disabled')
    widths = page.evaluate('[window.innerWidth, document.documentElement.scrollWidth]')
    assert widths[1] <= widths[0] + 1, (key, 'page wider than viewport', widths)
    broken = page.locator('img:visible').evaluate_all('(imgs) => imgs.filter(i=>i.complete && !i.naturalWidth).map(i=>i.currentSrc)')
    assert not [src for src in broken if src.startswith(URL)], broken

def watch(page, errors, external):
    page.set_default_timeout(5500)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda msg: (
        (errors if (msg.location.get('url') or URL).startswith(URL) else external).append(msg.text)
        if msg.type == 'error' else None))
    page.on('response', lambda r: errors.append(f'{r.status} {r.url}') if r.status >= 400 and r.url.startswith(URL) else None)

def launch(page):
    page.goto(URL + '/classic.html', wait_until='domcontentloaded')
    expect(page.locator('body')).to_contain_text('Singapore Adventure')
    check_planner_tabs(page)

def check_planner_tabs(page):
    expect(page.locator('.workspace .tabs button:visible')).to_have_text(['Calendar', 'Map', 'Itinerary'])

def trip_data(page):
    response = page.request.get(URL + '/api/trips')
    assert response.ok, response.status
    return response.json()

def save(page, root, name):
    with page.expect_response(lambda r: r.url == URL + '/api/trips' and r.request.method == 'PUT') as info:
        action(root, name).click()
    assert info.value.ok, (info.value.status, info.value.text())

def desktop(page):
    launch(page)
    body = page.locator('body')
    expect(body).to_contain_text('Merlion Park')
    expect(body).to_contain_text('Gardens by the Bay')
    marker = page.locator('.leaflet-marker-icon:visible, .map-marker:visible')
    expect(marker.first).to_be_visible()
    assert page.locator('.leaflet-overlay-pane svg').first.bounding_box()['width'] > 200
    snap(page, 'default')
    action(page, r'Day 3\b').click()
    expect(body).to_contain_text(rx('Singapore Zoo|River Wonders|Mandai'))
    action(page, r'Day 4\b').click()
    expect(body).to_contain_text('Merlion Park')
    marker.nth(1).click()
    expect(page.locator('.preview-stop')).to_contain_text('Singapore Flyer')
    expect(page.locator('.stop.selected')).to_contain_text('Singapore Flyer')
    snap(page, 'marker')
    print('PASS day and marker interaction')
    action(page, 'Calendar').click()
    expect(page.locator('.month')).to_be_visible()
    expect(page.locator('.agenda')).to_contain_text('Merlion Park')
    snap(page, 'calendar')
    action(page, '^Map$').click()
    action(page, r'^(?:\+\s*)?Add(?: stop| activity)?$').click()
    modal = page.locator('dialog:visible, [role=dialog]:visible').first
    expect(modal).to_be_visible()
    title = field(modal, 'name|title')
    title.fill('')
    action(modal, 'Save|Add stop|Add activity').click()
    expect(modal).to_be_visible()
    title.fill('QA sunset')
    field(modal, '^location$').fill('Marina Bay')
    modal.locator('input[type=time]').first.fill('22:30')
    save(page, modal, 'Save|Add stop|Add activity')
    expect(body).to_contain_text('QA sunset')
    assert 'QA sunset' in str(trip_data(page))
    action(page, '^Edit QA sunset$').click()
    if not modal.is_visible():
        action(page, 'Edit').first.click()
    field(modal, 'name|title').fill('QA sunset edited')
    save(page, modal, 'Save|Update')
    page.reload(wait_until='domcontentloaded')
    expect(body).to_contain_text('QA sunset edited')
    print('PASS add, edit and reload')
    with page.expect_response(lambda r: r.url == URL + '/api/trips' and r.request.method == 'PUT') as info:
        page.locator('article').filter(has_text='QA sunset edited').drag_to(action(page, r'^Day 5 '))
    assert info.value.ok
    expect(page.locator('.day-title')).to_contain_text('Day 5')
    action(page, '^Share itinerary$').click()
    with page.expect_download() as download:
        action(modal, 'Download calendar').click()
    cal = Path(download.value.path()).read_text()
    assert 'SUMMARY:QA sunset edited' in cal and 'DTSTART:20250716T223000' in cal
    action(modal, '^Close$').click()
    action(page, '^Trip details$').click()
    with page.expect_download() as download:
        action(modal, 'Save a copy').click()
    import json
    assert json.loads(Path(download.value.path()).read_text()) == trip_data(page)['trips'][0]
    action(modal, '^Close$').click()
    action(page, '^Edit QA sunset edited$').click()
    page.once('dialog', lambda d: d.accept())
    save(page, modal, '^Remove stop$')
    expect(body).not_to_contain_text('QA sunset')
    print('PASS drag, ICS, JSON and delete')
    action(page, r'^Day 4 ').click()
    action(page, 'Add a stop by dropping a pin').click()
    page.locator('.leaflet').click(position={'x':95,'y':150})
    field(modal, 'Stop name').fill('QA pin')
    save(page, modal,'Save stop')
    expect(page.locator('.map-pin')).to_have_count(5)
    print('PASS drop a pin')
    button = action(page, 'New trip|Create trip')
    if not button.is_visible():
        action(page, 'Singapore Adventure|Switch trip|Home').click()
    button.click()
    expect(modal).to_be_visible()
    field(modal, 'name|title').fill('QA Edinburgh')
    field(modal, 'destination').fill('Edinburgh')
    dates = modal.locator('input[type=date]')
    dates.nth(0).fill('2027-06-10')
    dates.nth(1).fill('2027-06-09')
    action(modal, 'Create trip').click()
    expect(modal.get_by_role('alert')).to_contain_text('on or after')
    dates.nth(1).fill('2027-06-13')
    save(page, modal, 'Create|Save')
    expect(body).to_contain_text('QA Edinburgh')
    data = trip_data(page)
    assert len(data['trips']) == 2 and 'QA pin' in str(data)
    expect(page.locator('.leaflet-tooltip')).to_contain_text('Edinburgh')
    snap(page, 'trip')
    print('PASS create a trip and preserve previous trip')

def responsive(page):
    launch(page)
    expect(page.locator('body')).not_to_contain_text('QA Edinburgh')
    expect(page.locator('body')).not_to_contain_text('QA sunset')
    for width, height in [(1024, 768), (768, 1024), (390, 844), (320, 640)]:
        page.set_viewport_size({'width':width, 'height':height})
        page.wait_for_timeout(275)
        check_planner_tabs(page)
        snap(page, f'width-{width}')
    page.set_viewport_size({'width':390,'height':844})
    page.reload(wait_until='domcontentloaded')
    expect(action(page, '^Itinerary$')).to_have_attribute('aria-pressed','true')
    snap(page,'mobile-itinerary')
    action(page, '^Map$').click()
    expect(page.locator('.leaflet-marker-icon:visible').first).to_be_visible()
    page.locator('.leaflet-marker-icon:visible').nth(1).click()
    expect(page.locator('.preview-stop')).to_contain_text('Singapore Flyer')
    snap(page,'mobile-pin')
    action(page, '^Calendar$').click()
    expect(page.locator('.month')).to_be_visible()
    snap(page,'mobile-calendar')
    print('PASS browser isolation, tablet and mobile widths')

def main():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path='/usr/bin/chromium', args=['--no-sandbox'])
        errors, external = [], []
        try:
            for test in (desktop, responsive):
                page = browser.new_page(viewport={'width':1440, 'height':900}, reduced_motion='reduce')
                watch(page, errors, external)
                try:
                    test(page)
                except Exception:
                    print(page.locator('body').aria_snapshot()[:6500])
                    page.screenshot(path=out / 'failure.png')
                    raise
                finally:
                    page.close()
        finally:
            browser.close()
            if external: print('Third-party errors:', len(external), external[:2])
            if errors: print('App errors:', errors[:6])
        assert not errors, errors
        print('PASS no app console or HTTP errors')
if __name__ == '__main__':
    main()
