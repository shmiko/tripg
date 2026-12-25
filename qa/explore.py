"""Explore, routing and calendar smoke tests for a local CALMAPIT build.

Run python qa/explore.py after npm run build to use an isolated in-memory database.
Optionally pass the HTTP origin of an existing local test server as the first argument.
"""
from contextlib import contextmanager
from pathlib import Path
import os
import re
import shutil
import subprocess
import sys
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright

PLACE = 'Sydney Opera House'
expect.set_options(timeout=6500)


@contextmanager
def origin():
    if len(sys.argv) > 1:
        url = sys.argv[1].rstrip('/')
        target = urlsplit(url)
        if (target.hostname not in ('localhost', '127.0.0.1', '::1') or target.scheme != 'http'
                or target.username is not None or target.path or target.query or target.fragment):
            raise SystemExit('Use a local HTTP origin such as http://127.0.0.1:3000')
        yield url
        return

    start = """
    const app = require('node:http').createServer(require('./server').handler)
    app.listen(0, '127.0.0.1', () => console.log(app.address().port))
    """
    with subprocess.Popen(['node', '-e', start], cwd=Path(__file__).resolve().parents[1],
                          env={**os.environ, 'NODE_ENV': 'test', 'CALMAPIT_DB': ':memory:'},
                          stdout=subprocess.PIPE, text=True) as server:
        try:
            port = int(server.stdout.readline())
            yield f'http://127.0.0.1:{port}'
        finally:
            server.terminate()


def button(root, name):
    return root.get_by_role('button', name=name, exact=isinstance(name, str))


def dialog_for(page, name):
    if page.viewport_size['width'] < 760 and name != 'Share itinerary':
        button(page, 'Menu').click()
        button(page.get_by_role('dialog'), name).click()
    else:
        button(page, name).click()
    dialog = page.get_by_role('dialog')
    expect(dialog).to_be_visible()
    return dialog


def check_width(page):
    widths = page.evaluate('[innerWidth, document.documentElement.scrollWidth]')
    assert widths[1] <= widths[0] + 1, f'Horizontal overflow: {widths}'
    for area in page.locator('dialog:visible, dialog:visible section').all():
        assert area.evaluate('el => el.scrollWidth <= el.clientWidth + 1'), 'Dialog overflow'


def click_and_read(page, control):
    endpoint = page.url.split('#')[0].rstrip('/') + '/api/trips'
    with page.expect_response(lambda r: r.url == endpoint and r.request.method == 'PUT') as write:
        control.click()
    assert write.value.status == 200, write.value.status
    data = page.request.get(endpoint, max_redirects=0)
    assert data.status == 200
    return data.json()['trips'][0]


def journey(page):
    dialog = dialog_for(page, 'Journey')
    for stop in ('Merlion Park', 'Singapore Flyer', 'Gardens by the Bay', 'Marina Bay Sands'):
        expect(dialog).to_contain_text(stop)
    expect(dialog.locator('.walk-summary')).to_contain_text(re.compile(r'~\d+ min walk'))
    estimates = dialog.locator('.route-link span')
    expect(estimates).to_have_count(3)
    for estimate in estimates.all():
        expect(estimate).to_have_text(re.compile(r'~[1-9]\d* min · .+m'))
    coords = ['1.2868,103.8545', '1.2893,103.8631', '1.2816,103.8636', '1.2834,103.8607']
    for label, mode in [('Walk', 'walking'), ('Drive', 'driving'), ('Transit', 'transit')]:
        button(dialog, label).click()
        expect(button(dialog, label)).to_have_attribute('aria-pressed', 'true')
        links = dialog.locator('.route-link a').evaluate_all('a => a.map(x => x.href)')
        assert len(links) == 3
        for i, href in enumerate(links):
            url = urlsplit(href)
            assert url.scheme == 'https' and url.hostname == 'www.google.com' and url.path == '/maps/dir/'
            query = parse_qs(url.query)
            assert query['api'] == ['1'] and query['travelmode'] == [mode]
            assert query['origin'] == [coords[i]] and query['destination'] == [coords[i+1]]
    check_width(page)
    button(dialog, 'Close').click()
    print('PASS day four walking estimates and Google Maps destination links')


def calendar(page):
    dialog = dialog_for(page, 'Share itinerary')
    select = dialog.get_by_label('Stop', exact=True)
    option = select.locator('option').filter(has_text='Singapore Flyer')
    select.select_option(value=option.get_attribute('value'))
    link = dialog.get_by_role('link', name='Open Google Calendar')
    url = urlsplit(link.get_attribute('href'))
    assert url.scheme == 'https' and url.hostname == 'calendar.google.com'
    query = parse_qs(url.query)
    assert query['action'] == ['TEMPLATE'] and query['text'] == ['Singapore Flyer']
    assert query['dates'] == ['20250715T103000/20250715T113000']
    assert 'details' not in query and '103.8631' not in url.query
    dialog.get_by_label('Time zone', exact=True).select_option(value='Asia/Singapore')
    zoned = parse_qs(urlsplit(link.get_attribute('href')).query)
    assert zoned['dates'] == ['20250715T023000Z/20250715T033000Z']
    assert zoned['ctz'] == ['Asia/Singapore']
    with page.expect_download() as download:
        button(dialog, 'Download stop (.ics)').click()
    calendar_data = Path(download.value.path()).read_text()
    assert calendar_data.count('BEGIN:VEVENT') == 1
    assert 'SUMMARY:Singapore Flyer' in calendar_data
    assert 'DTSTART:20250715T023000Z' in calendar_data
    check_width(page)
    button(dialog, 'Close').click()
    print('PASS floating and zoned calendar links and one-stop calendar export')


def explore(page):
    dialog = dialog_for(page, 'Explore')
    query = dialog.get_by_label('Search places', exact=True)
    query.fill(PLACE)
    save = button(dialog, 'Save ' + PLACE)
    expect(save).to_be_visible()
    check_width(page)
    trip = click_and_read(page, save)
    saved = [p for p in trip['savedPlaces'] if p['title'] == PLACE]
    assert len(saved) == 1 and not any(a['title'] == PLACE for a in trip['activities'])
    place = saved[0]
    assert abs(place['lat'] + 33.857) < .01 and abs(place['lng'] - 151.215) < .01
    page.reload(wait_until='domcontentloaded')
    dialog = dialog_for(page, 'Explore')
    dialog.get_by_role('button', name=re.compile(r'^Saved')).click()
    add = button(dialog, 'Add ' + PLACE + ' to itinerary')
    expect(add).to_be_visible()
    check_width(page)
    add.click()
    expect(dialog.get_by_label('Stop name')).to_have_value(PLACE)
    dialog.locator('input[type=time]').fill('21:00')
    trip = click_and_read(page, button(dialog, 'Save stop'))
    expect(dialog).not_to_be_visible()
    visits = [a for a in trip['activities'] if a['title'] == PLACE]
    assert len(visits) == 1
    visit = visits[0]
    assert visit['time'] == '21:00' and visit['date'] == '2025-07-15'
    for key in ('lat', 'lng', 'location'):
        assert visit[key] == place[key]
    page.reload(wait_until='domcontentloaded')
    expect(page.locator('.timeline')).to_contain_text(PLACE)
    button(page, 'Map').click()
    expect(page.locator('.map-pin').filter(has_text=PLACE)).to_be_visible()
    check_width(page)
    print('PASS search, save, reload, schedule, persist and locate on map')


def run(browser, url, mobile):
    errors = []
    context = browser.new_context(
        viewport={'width': 375, 'height': 740} if mobile else {'width': 1366, 'height': 840},
        is_mobile=mobile, has_touch=mobile, reduced_motion='reduce', service_workers='block',
    )

    def local_only(route):
        if route.request.url.startswith(url + '/'):
            route.continue_()
        else:
            errors.append('Blocked external request to ' + str(urlsplit(route.request.url).hostname))
            route.abort()

    context.route('**/*', local_only)
    page = context.new_page()
    page.set_default_timeout(6500)
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('console', lambda msg: errors.append(msg.text) if msg.type == 'error' else None)
    page.on('response', lambda r: errors.append(f'{r.status} {r.url}') if r.status >= 400 else None)
    print('Mobile' if mobile else 'Desktop')
    try:
        page.goto(url + '/classic.html', wait_until='domcontentloaded')
        expect(page.locator('h1')).to_have_text('Singapore Adventure')
        journey(page)
        calendar(page)
        explore(page)
    finally:
        context.close()
        for error in errors:
            print('Browser error:', error, file=sys.stderr)
    assert not errors, 'Browser errors reported'
    print('PASS no console, HTTP or runtime errors and no external requests')


if __name__ == '__main__':
    with origin() as url, sync_playwright() as pw:
        chromium = pw.chromium.launch(executable_path=shutil.which('chromium'))
        try:
            run(chromium, url, mobile=False)
            run(chromium, url, mobile=True)
        finally:
            chromium.close()
