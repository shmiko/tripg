"""Account and dashboard smoke tests. Run against a disposable local CALMAPIT database.

Usage: python qa/accounts.py http://127.0.0.1:3000
Each run creates a new random test account. No external services are required.
"""
import re
import secrets
import shutil
import sys
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


URL = (sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:3000').rstrip('/')
target = urlsplit(URL)
if (target.hostname not in ('localhost', '127.0.0.1', '::1') or target.scheme != 'http'
        or target.username is not None or target.path or target.query or target.fragment):
    raise SystemExit('Use a local HTTP origin such as http://127.0.0.1:3000')

USERNAME = 'qa_' + secrets.token_hex(8)
PASSWORD = secrets.token_urlsafe(24)
NEW_PASSWORD = secrets.token_urlsafe(24)
DESKTOP_STOP = 'Guest morning walk'
MOBILE_STOP = 'Mobile guest dinner'
TRIP_NAME = 'Holiday in Katong'
expect.set_options(timeout=6500)


def button(root, name):
    return root.get_by_role('button', name=name, exact=isinstance(name, str))


def menu(page, name):
    if page.viewport_size['width'] <= 760:
        button(page, 'Menu').click()
        button(page.get_by_role('dialog'), name).click()
    else:
        button(page, name).click()
    if name == 'Home':
        expect(page.get_by_role('heading', name='My trips', exact=True)).to_be_visible()
        check_width(page)
        return
    dialog = page.get_by_role('dialog')
    expect(dialog).to_be_visible()
    if name == 'Account':
        build = page.request.get(URL + '/health?build=1').json()['build']
        assert build
        expect(dialog.get_by_text(f'CALMAPIT · Build {build}', exact=True)).to_be_visible()
    return dialog


def check_width(page):
    widths = page.evaluate('[innerWidth, document.documentElement.scrollWidth]')
    assert widths[1] <= widths[0] + 1, f'Horizontal overflow: {widths}'
    for area in page.locator('dialog:visible, dialog:visible section').all():
        assert area.evaluate('el => el.scrollWidth <= el.clientWidth + 1'), 'Dialog overflow'


def open_planner(browser, errors, mobile=False):
    page = browser.new_page(
        viewport={'width': 375, 'height': 740} if mobile else {'width': 1366, 'height': 840},
        is_mobile=mobile,
        has_touch=mobile,
        reduced_motion='reduce',
    )
    page.set_default_timeout(6500)
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('console', lambda msg: errors.append(msg.text) if msg.type == 'error' else None)
    page.on('response', lambda r: errors.append(f'{r.status} {r.url}') if r.status >= 400 else None)
    page.route('**/*', lambda route:
               route.continue_() if route.request.url.startswith(URL + '/') else route.abort())
    page.goto(URL, wait_until='domcontentloaded')
    expect(page.locator('h1')).to_have_text('Singapore Adventure')
    check_width(page)
    return page


def records(page):
    response = page.request.get(URL + '/api/trips', max_redirects=0)
    assert response.status == 200, response.status
    return response.json()


def persist(page, control):
    with page.expect_response(lambda r: r.url == URL + '/api/trips' and r.request.method == 'PUT') as response:
        control.click()
    assert response.value.status == 200, response.value.status


def save(page, dialog, name):
    persist(page, button(dialog, name))
    expect(dialog).not_to_be_visible()


def edit_guest(page, title):
    button(page, 'Edit Merlion Park').click()
    dialog = page.get_by_role('dialog')
    dialog.get_by_label('Stop name', exact=True).fill(title)
    save(page, dialog, 'Save stop')
    expect(page.locator('.timeline')).to_contain_text(title)
    guest = records(page)
    assert guest['user'] is None
    assert title in [a['title'] for a in guest['trips'][0]['activities']]
    return guest['trips']


def auth(page, operation, submit):
    # Every successful auth action reloads the planner with the new session.
    with page.expect_response(lambda r: r.url == URL + '/api/trips' and r.request.method == 'GET') as load:
        with page.expect_response(URL + '/api/auth/' + operation) as result:
            submit.click()
        assert result.value.status == 200, (operation, result.value.status)
    assert load.value.status == 200
    expect(page.locator('h1')).to_be_visible()
    return load.value.json()


def sign_in(page, create=False):
    dialog = menu(page, 'Account')
    if not create:
        button(dialog, 'Sign in').click()
    dialog.get_by_label('Username', exact=True).fill(USERNAME)
    password = dialog.get_by_label('Password', exact=True)
    password.fill(PASSWORD if create else NEW_PASSWORD)
    check_width(page)
    label = 'Create account' if create else 'Sign in'
    state = auth(page, 'register' if create else 'login', button(dialog, label))
    assert state['user']['username'] == USERNAME
    return state['trips']


def logout(page):
    dialog = menu(page, 'Account')
    expect(dialog).to_contain_text(USERNAME)
    state = auth(page, 'logout', button(dialog, 'Sign out'))
    assert state['user'] is None
    return state['trips']


def register(page):
    guest_data = edit_guest(page, DESKTOP_STOP)
    assert sign_in(page, create=True) == guest_data
    expect(page.locator('.timeline')).to_contain_text(DESKTOP_STOP)
    dialog = menu(page, 'Account')
    button(dialog, 'Change password').click()
    dialog.get_by_label('Current password', exact=True).fill(PASSWORD)
    dialog.get_by_label('New password', exact=True).fill(NEW_PASSWORD)
    changed = auth(page, 'password', button(dialog, 'Save password'))
    assert changed['user']['username'] == USERNAME
    assert changed['trips'] == guest_data
    print('PASS guest edits transferred to a new account and survived a password change')
    assert not logout(page)
    expect(page.locator('.timeline')).to_contain_text('Merlion Park')
    expect(page.locator('body')).not_to_contain_text(DESKTOP_STOP)
    print('PASS sign-out after registration returned to a clean guest')
    return guest_data


def checklist(page):
    button(page, 'Show checklist for Singapore Adventure').click()
    name = 'Book a harbour cruise'
    box = page.get_by_role('checkbox', name=name)
    page.get_by_role('textbox', name='Add task').fill(name)
    persist(page, button(page, 'Add task'))
    expect(box).not_to_be_checked()
    persist(page, box)
    expect(box).to_be_checked()
    button(page, 'Show checklist for ' + TRIP_NAME).click()
    expect(box).not_to_be_visible()
    button(page, 'Show checklist for Singapore Adventure').click()
    expect(box).to_be_checked()
    check_width(page)
    print('PASS add, check and switch per-trip task lists')


def archive(page):
    persist(page, button(page, 'Archive Bay weekend'))
    expect(button(page, 'Open Bay weekend')).not_to_be_visible()
    page.reload(wait_until='domcontentloaded')
    button(page, 'Archived').click()
    check_width(page)
    expect(button(page, 'Open Bay weekend')).to_be_visible()
    expect(button(page, 'Open Singapore Adventure')).not_to_be_visible()
    persist(page, button(page, 'Restore Bay weekend'))
    expect(button(page, 'Open Bay weekend')).to_be_visible()
    expect(button(page, 'Open Singapore Adventure')).to_be_visible()
    expect(button(page, 'All trips')).to_have_attribute('aria-pressed', 'true')
    copied_task = page.get_by_role('checkbox', name='Book a harbour cruise')
    expect(copied_task).not_to_be_checked()
    persist(page, button(page, 'Remove Book a harbour cruise'))
    expect(copied_task).not_to_be_visible()
    button(page, 'Show checklist for Singapore Adventure').click()
    expect(copied_task).to_be_checked()
    print('PASS archive, reload, restore and remove a copied task without affecting its source')


def dashboard(page):
    menu(page, 'Home')
    button(page, 'New trip').click()
    dialog = page.get_by_role('dialog')
    dialog.get_by_label('Trip name').fill(TRIP_NAME)
    dialog.get_by_label('Destination').fill('Singapore')
    dialog.get_by_label('Start date').fill('2027-07-12')
    dialog.get_by_label('End date').fill('2027-07-19')
    check_width(page)
    save(page, dialog, 'Create trip')
    expect(page.locator('h1')).to_have_text(TRIP_NAME)
    menu(page, 'Home')
    search = page.get_by_label('Search trips')
    search.fill('katONG')
    expect(button(page, 'Open ' + TRIP_NAME)).to_be_visible()
    expect(button(page, 'Open Singapore Adventure')).not_to_be_visible()
    search.fill('')
    checklist(page)
    button(page, 'Duplicate Singapore Adventure').click()
    dialog.get_by_label('Trip name').fill('Bay weekend')
    dialog.get_by_label('Start date').fill('2028-08-01')
    save(page, dialog, 'Create copy')
    expect(page.locator('h1')).to_have_text('Bay weekend')
    data = records(page)['trips']
    assert len(data) == 3
    copy = next(t for t in data if t['title'] == 'Bay weekend')
    source = next(t for t in data if t['title'] == 'Singapore Adventure')
    assert copy['id'] != source['id']
    assert len(copy['activities']) == len(source['activities'])
    assert copy['end'] == '2028-08-08'
    assert next(a for a in copy['activities'] if a['title'] == DESKTOP_STOP)['date'] == '2028-08-04'
    assert next(a for a in source['activities'] if a['title'] == DESKTOP_STOP)['date'] == '2025-07-15'
    menu(page, 'Home')
    archive(page)
    button(page, 'Open Singapore Adventure').click()
    expect(page.locator('h1')).to_have_text('Singapore Adventure')
    print('PASS mobile dashboard create, search, duplicate with rescheduled activities and open')


def main():
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which('chromium'))
        try:
            desktop = open_planner(browser, errors)
            saved = register(desktop)
            mobile = open_planner(browser, errors, mobile=True)
            guest = edit_guest(mobile, MOBILE_STOP)
            assert sign_in(mobile) == saved
            expect(mobile.locator('.timeline')).to_contain_text(DESKTOP_STOP)
            expect(mobile.locator('body')).not_to_contain_text(MOBILE_STOP)
            print('PASS second browser signed in with the new password and loaded the same data')
            dashboard(mobile)
            assert logout(mobile) == guest
            mobile.reload(wait_until='domcontentloaded')
            expect(button(mobile.locator('.timeline'), re.compile(r'^Day 4 '))).to_have_attribute('aria-pressed','true')
            expect(mobile.locator('.timeline')).to_contain_text(MOBILE_STOP)
            expect(mobile.locator('body')).not_to_contain_text(DESKTOP_STOP)
            assert not records(desktop)['trips']
            print('PASS sign-out restored the second guest and the first browser remained isolated')
        finally:
            browser.close()
            for error in errors:
                print('Browser error:', error, file=sys.stderr)
        assert not errors, 'Browser errors reported'
        print('PASS no console, runtime or HTTP errors')


if __name__ == '__main__':
    main()
