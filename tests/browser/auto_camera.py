"""Exercise the actual WebGL camera at fixed points in its automatic cycle."""
import shutil
import threading
import time
from playwright.sync_api import sync_playwright
from arena3d import ArenaHTTPServer, Quiet  # also puts server/ and tests/core on the path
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

    def sample(at, expected, settled=True):
        page.evaluate('t => {window.testNow = t}', at)
        deadline = time.monotonic() + 15
        while time.monotonic() < deadline:
            pose = page.evaluate('window.lastPose')
            if pose and pose['time'] == at:
                break
            page.wait_for_timeout(100)
        assert pose and pose['time'] == at, (pose, errors)
        # A settings change reaches the overlay on its next poll; allow a few frames.
        settle = time.monotonic() + 5
        while page.locator('canvas').get_attribute('data-camera') != expected and time.monotonic() < settle:
            page.wait_for_timeout(100)
        pose = page.evaluate('window.lastPose')
        assert page.locator('canvas').get_attribute('data-camera') == expected, (expected, pose)
        if not settled:
            return pose
        if expected == 'overhead':
            assert pose['y'] > 16 and pose['radius'] < 0.2, pose
        elif expected == 'high':
            assert 6 < pose['y'] < 7 and pose['radius'] > 5, pose
        elif expected == 'crane':
            assert 3 < pose['y'] < 4.2 and 3 < pose['radius'] < 4, pose
        elif expected == 'corner':
            assert pose['y'] < 1.6 and 3.4 < pose['radius'] < 4.5, pose
        elif expected == 'sign':
            # Tilted up at the follow / like & share board from in front of the ring.
            assert 2.2 < pose['y'] < 4 and pose['radius'] < 3.6, pose
        elif expected == 'winner':
            # Close on the winner, inside the ring and well clear of the crowd.
            assert pose['y'] < 2.1 and pose['radius'] < 4.6, pose
        else:
            assert pose['y'] < 2.2 and pose['radius'] > 3.5, pose
        return pose

    # Start on a shared cycle boundary. Shots hold for their own time, then glide for 3 s.
    shots = [('ringside', 6500), ('sign', 2000), ('corner', 6500), ('high', 6500), ('crane', 6500), ('corner', 6500)]
    starts, t = [], 0
    for _, hold in shots:
        starts.append(t)
        t += hold + 3000
    cycle = t
    epoch = (int(time.time()*1000)//cycle+1)*cycle
    command(type='settings', patch={'arenaView':'3d'})
    page.wait_for_selector('canvas[data-renderer="3d"]', timeout=60000)
    for (shot, hold), start in zip(shots, starts):
        sample(epoch + start + min(1500, hold // 2), shot)
        sample(epoch + start + hold - 500, shot)
    # Glides are slow: early in a move the camera is still between both shots.
    mid = sample(epoch + starts[2] + 6500 + 1200, 'corner', settled=False)
    assert 1.3 < mid['y'] < 6.4, mid
    sample(epoch + cycle + 1500, 'ringside')

    command(type='settings', patch={'arenaView':'overhead'})
    sample(epoch + cycle + 2500, 'overhead')
    # Single-round mode keeps the result on screen while the test samples it.
    # The server clock stays real while software WebGL samples the synthetic camera clock.
    command(type='settings', patch={'arenaView':'3d', 'streamFormat':'landscape', 'mode':'single', 'duration':120})
    command(type='start')
    page.wait_for_selector('canvas[width="1920"][data-phase="running"]')
    sample(epoch + cycle + starts[3] + 1500, 'high')
    sample(epoch + cycle + starts[4] + 1500, 'crane')
    sample(epoch + cycle + starts[1] + 1000, 'sign')

    # A knockout glides to the winner, then the next round returns to the automatic shots.
    ko = command(type='gift', giftId='5655', count=100)
    assert ko['redHp'] == 0 and ko['winner'] == 'blue', ko
    at = ko['action']['at']
    page.wait_for_selector('canvas[data-winner="blue"]')
    sample(at + 2500, 'winner')
    sample(at + 4000, 'winner')
    assert not errors, errors
    print('PASS: automatic shot cycle with slow glides, fixed overhead, and winner shot after a knockout.')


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
