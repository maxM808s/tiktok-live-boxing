"""Check save-on-change, a fresh profile, launcher restarts, and failed writes."""
from contextlib import contextmanager
import json
from pathlib import Path
import shutil
import tempfile
import threading
from unittest.mock import patch

from playwright.sync_api import expect, sync_playwright
from arena3d import ArenaHTTPServer, Quiet
from match_server import SETTINGS


@contextmanager
def launcher(path, port=0):
    class Handler(Quiet):
        state = None
    with ArenaHTTPServer(('127.0.0.1', port), Handler, settings_path=path) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield server
        finally:
            server.shutdown()
            thread.join()


def check(browser, path):
    errors = []

    def dashboard(server):
        page = browser.new_page()
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.route('https://fonts.**', lambda route: route.abort())
        page.goto(f'http://127.0.0.1:{server.server_port}/')
        for _ in range(100):
            if page.evaluate("localStorage.getItem('boxing-arena-v1') !== null"):
                break
            page.wait_for_timeout(50)
        else:
            raise AssertionError('Dashboard did not initialize')
        page.click('#tab-setup')
        return page

    with launcher(path) as server:
        page = dashboard(server)
        page.select_option('#preset', 'football')
        expect(page.locator('#blueName')).to_have_value('MESSI')
        page.fill('#blueName', 'כחול')
        page.fill('#redName', 'Red')
        page.fill('#duration', '90')
        page.fill('#maxHp', '300')
        page.select_option('#hitLimit', '25')
        page.select_option('#language', 'he')
        page.select_option('#matchMode', 'untimed')
        page.select_option('#giftInfoPosition', 'aboveNames')
        page.select_option('#blueHealGift', '6064')
        page.select_option('#giftSlot', 'red:gift')
        page.fill('#giftSearch', '#5487')
        page.click('[data-gift-id="5487"]')
        page.select_option('#streamFormat', 'landscape')
        status = page.locator('#saveStatus')
        expect(status).to_have_attribute('data-status', 'saved')
        saved = json.loads(path.read_text(encoding='utf-8'))
        assert set(saved) == SETTINGS
        assert saved['preset'] == 'custom' and saved['redAttackGifts'] == ['5269', '5487']
        assert saved['blueHealGift'] == '6064' and saved['maxHp'] == 300
        assert saved['blueName'] == 'כחול' and saved['redName'] == 'Red'
        assert saved['hitLimit'] == 25 and saved['duration'] == 90
        assert saved['streamFormat'] == 'landscape' and saved['mode'] == 'untimed'
        assert saved['giftInfoPosition'] == 'aboveNames' and saved['language'] == 'he'
        assert page.request.get(page.url + 'settings.json').status == 404
        page.click('#tab-connection')
        page.fill('#wsUrl', 'ws://localhost:22113/')
        page.click('#tab-live')
        page.reload()
        expect(page.locator('#wsUrl')).to_have_value('ws://localhost:22113/')
        expect(page.locator('#connectionBadge')).not_to_have_attribute('data-connected', '1')
        page.click('#start')
        page.click('[data-test-gift=blue]')
        expect(page.locator('#redStat')).to_have_text('299 / 300')
        assert json.loads(path.read_text(encoding='utf-8')) == saved
        port = server.server_port

    # A dashboard kept open across a launcher restart still restores the live match.
    with launcher(path, port) as server:
        for _ in range(100):
            state = page.request.get(page.url + 'api/state').json()['state']
            if state:
                break
            page.wait_for_timeout(50)
        assert state and state['redHp'] == 299
        page.close()

    # Neither browser storage nor the last server's state is available now.
    with launcher(path) as server:
        page = dashboard(server)
        expect(page.locator('html')).to_have_attribute('dir', 'rtl')
        for field in ('preset', 'blueName', 'redName', 'duration', 'maxHp', 'hitLimit', 'language',
                      'giftInfoPosition', 'blueHealGift', 'streamFormat', 'arenaView'):
            expect(page.locator('#' + field)).to_have_value(str(saved[field]))
        expect(page.locator('#matchMode')).to_have_value('untimed')
        expect(page.locator('#redStat')).to_have_text('300 / 300')
        expect(page.locator('#start')).to_be_enabled()
        expect(page.locator('#redTestGift option[value="5487"]')).to_have_count(1)
        page.click('#tab-live')
        page.click('#reset')
        page.click('#tab-setup')
        assert json.loads(path.read_text(encoding='utf-8')) == saved
        with patch('server.os.replace', side_effect=PermissionError):
            page.select_option('#hitLimit', '10')
            expect(page.locator('#saveStatus')).to_have_attribute('data-status', 'diskError')
            assert json.loads(path.read_text(encoding='utf-8')) == saved
        page.click('#save')
        expect(page.locator('#saveStatus')).to_have_attribute('data-status', 'saved')
        assert json.loads(path.read_text(encoding='utf-8'))['hitLimit'] == 10
        page.close()
    assert not errors, errors
    print('PASS: autosave, restart recovery, new profile, reset, private settings, failed write and retry.')


if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as temp, sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which('chromium'))
        check(browser, Path(temp) / 'Boxing' / 'settings.json')
        browser.close()
