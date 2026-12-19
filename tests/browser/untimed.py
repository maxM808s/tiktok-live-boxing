"""Verify untimed rounds against a real local server and separate capture."""
import shutil
import threading
from playwright.sync_api import sync_playwright, expect
from arena3d import ArenaHTTPServer, Quiet


def check(browser, base):
    dashboard = browser.new_page()
    capture = browser.new_page()
    errors = []
    for page in (dashboard, capture):
        page.on('pageerror', lambda e: errors.append(str(e)))
    dashboard.goto(base)
    capture.add_init_script("""
        const fill = CanvasRenderingContext2D.prototype.fillText;
        CanvasRenderingContext2D.prototype.fillText = function(label, ...args) {
            if (label === '∞') this.canvas.dataset.infinityWidth = this.canvas.width;
            return fill.call(this, label, ...args);
        };
    """)
    capture.goto(base + '/overlay.html?capture=1')
    canvas = capture.locator('canvas')
    expect(canvas).to_have_attribute('data-phase', 'ready')

    def state():
        return dashboard.request.get(base + '/api/state').json()['state']

    dashboard.click('#tab-setup')
    dashboard.fill('#duration', '15')
    dashboard.select_option('#language', 'he')
    dashboard.click('#save')
    expect(capture.locator('html')).to_have_attribute('dir', 'rtl')
    dashboard.select_option('#matchMode', 'untimed')
    expect(canvas).to_have_attribute('data-mode', 'untimed')
    expect(dashboard.locator('#duration')).to_be_hidden()
    expect(dashboard.locator('#matchMode option:checked')).to_contain_text('ללא הגבלת זמן')
    dashboard.click('#tab-live')
    dashboard.click('#start')
    expect(canvas).to_have_attribute('data-phase', 'running')
    expect(dashboard.locator('#timeStat')).to_have_text('∞')
    expect(canvas).to_have_attribute('data-infinity-width', '1080')
    dashboard.click('[data-test-gift="blue"]')
    expect(dashboard.locator('#redStat')).to_have_text('99 / 100')
    dashboard.click('#pause')
    expect(canvas).to_have_attribute('data-phase', 'paused')
    dashboard.reload()
    dashboard.click('#start')
    expect(canvas).to_have_attribute('data-phase', 'running')
    dashboard.select_option('#streamFormat', 'landscape')
    expect(canvas).to_have_attribute('data-infinity-width', '1920')
    snapshot = state()
    assert snapshot['endsAt'] == 0 and snapshot['duration'] == 15
    # Remain in the same round past the saved timer, despite unequal HP.
    dashboard.wait_for_timeout(16000)
    snapshot = state()
    assert (snapshot['phase'], snapshot['round'], snapshot['redHp']) == ('running', 1, 99)
    result = dashboard.request.post(base + '/api/command', headers={'X-Boxing-Request': '1'},
                                    data=dict(type='gift', giftId='5655', count=99))
    assert result.ok, result.text()
    expect(canvas).to_have_attribute('data-winner', 'blue')
    expect(canvas).to_have_attribute('data-round', '2', timeout=8000)
    expect(dashboard.locator('#timeStat')).to_have_text('∞')
    snapshot = state()
    assert snapshot['endsAt'] == 0 and snapshot['blueScore'] == 1
    assert snapshot['blueHp'] == snapshot['redHp'] == 100
    dashboard.click('#reset')
    expect(canvas).to_have_attribute('data-phase', 'ready')
    dashboard.click('#tab-setup')
    dashboard.select_option('#matchMode', 'endless')
    expect(dashboard.locator('#duration')).to_be_visible()
    expect(dashboard.locator('#duration')).to_have_value('15')
    assert not errors, errors
    print('PASS: untimed mode, both formats, pause/reload, no timeout, KO, score and timed settings.')


if __name__ == '__main__':
    with ArenaHTTPServer(('127.0.0.1', 0), Quiet) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as pw:
                browser = pw.chromium.launch(executable_path=shutil.which('chromium'))
                check(browser, f'http://127.0.0.1:{server.server_port}')
                browser.close()
        finally:
            server.shutdown()
