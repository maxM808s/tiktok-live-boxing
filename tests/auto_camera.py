"""Exercise the actual WebGL camera at fixed points in its automatic cycle."""
import shutil
import threading
import time
from playwright.sync_api import sync_playwright
from arena3d import ArenaHTTPServer, Quiet
from server_clock import ready


def check(browser, base):
    page = browser.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(base + '/overlay.html?capture=1')
    page.wait_for_selector('canvas[data-renderer="2d"]')
    # Sample actual Three.js camera coordinates, independently of the shot label.
    page.evaluate("""async () => {
        const {PerspectiveCamera} = await import('./vendor/three.module.min.js');
        const update = PerspectiveCamera.prototype.updateMatrixWorld;
        PerspectiveCamera.prototype.updateMatrixWorld = function(...args) {
            window.lastPose = {time: Date.now(), y: this.position.y,
                               radius: Math.hypot(this.position.x, this.position.z)};
            return update.apply(this, args);
        };
        window.testNow = Date.now();
        Date.now = () => window.testNow;
    }""")

    def command(**payload):
        res = page.request.post(base + '/api/command', data=payload,
                                headers={'X-Boxing-Request': '1'})
        assert res.ok, res.text()
        return res.json()['state']

    def sample(at, expected):
        page.evaluate('t => {window.testNow = t}', at)
        deadline = time.monotonic() + 15
        while time.monotonic() < deadline:
            pose = page.evaluate('window.lastPose')
            if pose and pose['time'] == at:
                break
            page.wait_for_timeout(100)
        assert pose and pose['time'] == at, (pose, errors)
        assert page.locator('canvas').get_attribute('data-camera') == expected, pose
        if expected == 'overhead':
            assert pose['y'] > 16 and pose['radius'] < 0.2, pose
        elif expected == 'high':
            assert 6 < pose['y'] < 7 and pose['radius'] > 5, pose
        else:
            assert pose['y'] < 2.2 and pose['radius'] > 3.5, pose

    # Start on a shared cycle boundary. These are capture timestamps only.
    epoch = (int(time.time()*1000)//14000+1)*14000
    command(type='settings', patch={'arenaView':'3d'})
    page.wait_for_selector('canvas[data-renderer="3d"]')
    sample(epoch+1500, 'ringside')
    sample(epoch+6200, 'high')
    sample(epoch+10500, 'overhead')
    sample(epoch+15100, 'ringside')

    command(type='settings', patch={'streamFormat':'landscape'})
    command(type='start')
    page.wait_for_selector('canvas[width="1920"][data-phase="running"]')
    sample(epoch+20200, 'high')
    sample(epoch+24500, 'overhead')
    sample(epoch+29500, 'ringside')
    assert not errors, errors
    print('PASS: automatic ringside, high, overhead and return in preview and untimed play.')


if __name__ == '__main__':
    Quiet.state = ready('untimed')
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
