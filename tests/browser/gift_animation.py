"""Simulated TikFinity gifts through the dashboard and an isolated capture."""
import json
import shutil
import threading
from playwright.sync_api import sync_playwright, expect
from arena3d import ArenaHTTPServer, Quiet


def check(browser, base):
    dashboard, capture = browser.new_page(), browser.new_page()
    errors, sockets = [], []
    for page in (dashboard, capture):
        page.on('pageerror', lambda error: errors.append(str(error)))
    dashboard.route_web_socket('ws://localhost:21213/', lambda socket: sockets.append(socket))
    dashboard.goto(base)
    # Stall drawing without blocking HTTP polling. Observe actual canvas text.
    capture.add_init_script("""
        const raf = window.requestAnimationFrame;
        window.requestAnimationFrame = cb => raf(function next(t) {
            if (window.stalled) raf(next);
            else cb(t);
        });
        const fill = CanvasRenderingContext2D.prototype.fillText;
        const effects = [];
        CanvasRenderingContext2D.prototype.fillText = function(label, ...args) {
            if (/^[−+][0-9]+$/.test(label) && effects.at(-1) !== label) {
                effects.push(label);
                this.canvas.dataset.effects = effects.join(',');
            }
            return fill.call(this, label, ...args);
        };
    """)
    capture.goto(base + '/overlay.html?capture=1')
    canvas = capture.locator('canvas')
    expect(canvas).to_have_attribute('data-phase', 'ready')
    dashboard.click('#tab-setup')
    dashboard.select_option('#matchMode', 'untimed')
    expect(canvas).to_have_attribute('data-mode', 'untimed')
    dashboard.fill('#maxHp', '300')
    dashboard.click('#tab-live')
    dashboard.click('#start')
    expect(canvas).to_have_attribute('data-phase', 'running')
    expect(canvas).to_have_attribute('data-max-hp', '300')
    expect(dashboard.locator('#blueStat')).to_have_text('300 / 300')
    dashboard.click('#tab-setup')
    dashboard.select_option('#redHealGift', '6064')
    dashboard.click('#save')
    dashboard.click('#tab-connection')
    dashboard.click('#connect')
    expect(dashboard.locator('#connectionBadge')).to_have_attribute('data-connected', '1')

    def gift(msg, gift_id, count):
        data = dict(giftId=gift_id, giftType=1, repeatEnd=True, repeatCount=count,
                    msgId=msg, groupId=msg, userId='test')
        sockets[0].send(json.dumps(dict(event='gift', data=data)))

    capture.evaluate('window.stalled = true')
    gift('jab', '5655', 1)
    gift('combo', '5655', 3)
    gift('combo', '5655', 3)
    gift('heal', '6064', 2)
    expect(dashboard.locator('#redStat')).to_have_text('298 / 300')
    expect(canvas).to_have_attribute('aria-label', 'BIBI: 300 · EISENKOT: 298')
    capture.wait_for_timeout(1200)
    capture.evaluate('window.stalled = false')
    expect(canvas).to_have_attribute('data-effects', '−1,−3,+2', timeout=8000)

    # Only the separate capture needs WebGL for this slow-frame check.
    dashboard.locator('iframe').evaluate('el => el.remove()')
    dashboard.select_option('#arenaView', 'ringside')
    expect(canvas).to_have_attribute('data-renderer', '3d', timeout=30000)
    capture.evaluate('window.stalled = true')
    gift('heavy', '5269', 20)
    expect(canvas).to_have_attribute('aria-label', 'BIBI: 280 · EISENKOT: 298', timeout=12000)
    capture.wait_for_timeout(1200)
    capture.evaluate('window.stalled = false')
    expect(canvas).to_have_attribute('data-effects', '−1,−3,+2,−20', timeout=30000)
    dashboard.select_option('#arenaView', '2d')
    expect(canvas).to_have_attribute('data-renderer', '2d', timeout=30000)
    gift('knockout', '5655', 298)
    expect(canvas).to_have_attribute('data-effects', '−1,−3,+2,−20,−298')
    expect(canvas).to_have_attribute('data-round', '2', timeout=8000)
    expect(canvas).to_have_attribute('aria-label', 'BIBI: 300 · EISENKOT: 300')
    dashboard.reload()
    expect(dashboard.locator('#maxHp')).to_have_value('300')
    assert not errors, errors
    print('PASS: 300 HP, delayed rendering, simulated streaks, healing, 3D hit, KO and refill.')


if __name__ == '__main__':
    with ArenaHTTPServer(('127.0.0.1', 0), Quiet) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as pw:
                browser = pw.chromium.launch(executable_path=shutil.which('chromium'),
                                             args=['--enable-unsafe-swiftshader'])
                check(browser, f'http://127.0.0.1:{server.server_port}')
                browser.close()
        finally:
            server.shutdown()
