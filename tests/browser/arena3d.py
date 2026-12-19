"""Local Chromium smoke test. Requires Python Playwright and Chromium."""
import shutil
import sys
import threading
from pathlib import Path
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'server'))
# Shared fixtures (ready state) live with the core tests.
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'core'))
from server import ArenaHTTPServer, ArenaHandler


class Quiet(ArenaHandler):
    def log_message(self, *args):
        pass


def check(browser, base):
    errors = []
    dashboard = browser.new_page()
    dashboard.on('pageerror', lambda error: errors.append(str(error)))
    dashboard.goto(base)
    preview = dashboard.frames[1]
    preview.wait_for_selector('canvas[data-renderer="2d"]')
    control = dashboard.locator('#arenaView')
    capture = browser.new_page()
    capture.on('pageerror', lambda error: errors.append(str(error)))
    textures = set()
    def inspect_asset(response):
        if '/assets/models/' in response.url and response.ok:
            textures.add(response.url.rsplit('/', 1)[-1])
    capture.on('response', inspect_asset)
    capture.on('console', lambda msg: errors.append(msg.text)
               if 'THREE.WebGLProgram: Shader Error' in msg.text else None)
    capture.goto(base + '/overlay.html?capture=1')
    capture.wait_for_selector('canvas[data-renderer="2d"]')
    def command(**payload):
        res = dashboard.request.post(base + '/api/command', data=payload,
                                     headers={'X-Boxing-Request': '1'})
        assert res.ok, res.text()
        return res.json()['state']

    def check_format(wide):
        w, h = (960, 540) if wide else (540, 960)
        preview.wait_for_selector(f'canvas[width="{w}"][height="{h}"]')
        capture.wait_for_selector(f'canvas[width="{2*w}"][height="{2*h}"]')
        assert dashboard.locator('#formatTag').inner_text() == ('16:9' if wide else '9:16')
        for box in (dashboard.locator('iframe').bounding_box(), capture.locator('canvas').bounding_box()):
            assert abs(box['width'] / box['height'] - w / h) < 0.02, box

    formats = dashboard.locator('#streamFormat')
    check_format(False)
    formats.select_option('landscape')
    check_format(True)
    capture.reload()
    capture.wait_for_selector('canvas[data-renderer="2d"][width="1920"]')
    dashboard.locator('[data-tab="setup"]').click()
    dashboard.locator('#maxHp').fill('500')
    dashboard.locator('#save').click()
    capture.wait_for_selector('canvas[data-max-hp="500"]')
    dashboard.locator('[data-tab="live"]').click()
    command(type='settings', patch=dict(mode='endless', duration=180, language='he', blueHealGift='6064'))
    started = command(type='start')
    assert started['blueHp'] == started['redHp'] == 500
    control.select_option('3d')
    for view in (capture, preview):
        view.wait_for_selector('canvas[data-renderer="3d"][data-phase="running"]')
    assert {'wardrobe.jpg', 'oxford.jpg', 'supporters.jpg', 'hands.jpg', 'portraits.jpg', 'stands.bin', 'head.glb'} <= textures
    assert command(type='gift', giftId='5269', count=10)['blueHp'] == 490
    healed = command(type='gift', giftId='6064', count=2)
    assert healed['blueHp'] == 492 and healed['endsAt'] == started['endsAt']
    formats.select_option('portrait')
    check_format(False)
    formats.select_option('landscape')
    check_format(True)
    switched = dashboard.request.get(base+'/api/state').json()['state']
    for key in ('endsAt', 'round', 'blueScore', 'redScore', 'blueHp', 'redHp', 'blueHealGift'):
        assert switched[key] == healed[key], key
    control.select_option('high')
    capture.wait_for_selector('canvas[data-camera="high"]')
    control.select_option('overhead')
    capture.wait_for_selector('canvas[data-camera="overhead"]')
    command(type='settings', patch=dict(giftInfoPosition='aboveNames'))
    capture.wait_for_selector('canvas[data-gift-info-position="aboveNames"]')
    assert capture.locator('html').get_attribute('dir') == 'rtl'
    control.select_option('ringside')
    capture.wait_for_selector('canvas[data-camera="ringside"]')
    won = command(type='gift', giftId='5655', count=500)
    assert won['blueScore'] == 1
    capture.wait_for_selector('canvas[data-floor-score="1-0"]')
    capture.wait_for_selector('canvas[data-renderer="3d"][data-round="2"][data-phase="running"]')
    fresh = dashboard.request.get(base+'/api/state').json()['state']
    assert fresh['streamFormat'] == 'landscape'
    assert fresh['blueHp'] == fresh['redHp'] == 500
    control.select_option('2d')
    for view in (preview, capture):
        view.wait_for_selector('canvas[data-renderer="2d"][data-round="2"]')
    check_format(True)
    capture.close()
    preview.evaluate("""() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(type,...args){
        return type.includes('webgl') ? null : original.call(this,type,...args);
      }
    }""")
    control.select_option('3d')
    preview.wait_for_selector('canvas[data-renderer="fallback"]')
    dashboard.wait_for_selector('#viewError:visible')
    control.select_option('2d')
    dashboard.wait_for_selector('#viewError', state='hidden')
    assert not errors, errors
    print('PASS: 9:16 and 16:9, 2D/3D sync across profiles, RTL, cameras, gifts, KO, next round and fallback.')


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
