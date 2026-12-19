"""Loopback-only arena server. Serves an explicit public-file list, never the folder."""
import argparse
import json
import os
import re
import tempfile
import socket
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse
from match_server import ENDLESS_MODES, HIT_LIMITS, MAX_HP, SETTINGS, clock_tick, command, reset_match
from capture_window import launch_capture_window

# Everything the browser loads lives in web/. URLs stay at the site root (/overlay.html, /js/app.js …).
WEB = Path(__file__).resolve().parents[1] / 'web'
CATALOG = {g['id']: g for g in json.loads((WEB / 'data' / 'catalog.json').read_text(encoding='utf-8')) if g['id'] is not None}
PUBLIC_FILES = ({'index.html', 'overlay.html', 'css/style.css', 'data/catalog.json', 'vendor/three.module.min.js'}
                | {'js/' + name for name in ('app.js', 'arena3d.mjs', 'boxer.mjs', 'stadium.mjs', 'spectators.mjs',
                                              'tikfinity.mjs', 'gift-rules.mjs', 'playback.mjs', 'security.mjs', 'match.mjs')}
                | {'assets/models/' + name for name in ('stands.bin', 'head.glb', 'oxford.jpg', 'supporters.jpg',
                                                         'hands.jpg', 'portraits.jpg', 'wardrobe.jpg')}
                | {g['image'] for g in CATALOG.values() if re.fullmatch(r'assets/gifts/[0-9]+\.webp', g['image'])})
MAX_BODY = 32768
MAX_INTEGER = 9007199254740991


def number(value, low, high):
    return type(value) is int and low <= value <= high


def text(value, limit):
    if not isinstance(value, str):
        return False
    try:
        value.encode('utf-8')  # Reject lone JSON surrogate escapes before persisting.
        return len(value.encode('utf-16-le')) // 2 <= limit
    except UnicodeEncodeError:
        return False


def portrait(value):
    if value == '':
        return True
    if not text(value, 2048) or any(ord(c) <= 32 for c in value):
        return False
    try:
        url = urlparse(value)
        return url.scheme in ('http', 'https') and bool(url.hostname) and not url.username and not url.password
    except ValueError:
        return False


def validate_state(value):
    if not isinstance(value, dict):
        raise ValueError('Invalid state')
    now = int(time.time() * 1000)
    keys = {'language', 'phase', 'winner', 'duration', 'remaining', 'revision', 'startedAt', 'endsAt', 'action'}
    for side in ('blue', 'red'):
        keys.update(side + field for field in ('Name', 'Image', 'Hp', 'Coins', 'Votes', 'AttackGifts', 'HealGift'))
    if not keys.issubset(value):
        raise ValueError('Missing state fields')
    out = {key: value[key] for key in keys}
    names = (out['blueName'], out['redName'])
    inferred = 'bibi' if names == ('BIBI', 'EISENKOT') else 'football' if names == ('MESSI', 'RONALDO') else 'custom'
    out['preset'] = value.get('preset', inferred)
    if out['preset'] not in ('bibi', 'football', 'custom'):
        raise ValueError('Invalid preset')
    out['maxHp'] = value.get('maxHp', 100)
    if not number(out['maxHp'], 1, MAX_HP):
        raise ValueError('Invalid maximum health')
    out['hitLimit'] = value.get('hitLimit', 0)
    if type(out['hitLimit']) is not int or out['hitLimit'] not in HIT_LIMITS:
        raise ValueError('Invalid damage limit')
    out['streamFormat'] = value.get('streamFormat', 'portrait')
    if out['streamFormat'] not in ('portrait', 'landscape'):
        raise ValueError('Invalid stream format')
    out['arenaView'] = value.get('arenaView', '2d')
    if out['arenaView'] not in ('2d', '3d', 'ringside', 'high', 'overhead'):
        raise ValueError('Invalid arena view')
    out['giftInfoPosition'] = value.get('giftInfoPosition', 'bottom')
    if out['giftInfoPosition'] not in ('bottom', 'aboveNames'):
        raise ValueError('Invalid gift information position')
    if out['language'] not in ('en', 'he') or out['phase'] not in ('ready', 'running', 'intermission', 'paused', 'finished'):
        raise ValueError('Invalid flags')
    if out['winner'] not in (None, 'blue', 'red', 'draw') or (out['phase'] in ('ready', 'running') and out['winner'] is not None) or (out['phase'] in ('finished', 'intermission') and out['winner'] is None):
        raise ValueError('Invalid winner')
    for key, default in {'mode': 'single', 'round': 1, 'blueScore': 0, 'redScore': 0, 'remainingMs': 60000, 'nextRoundAt': 0, 'seriesWinner': None}.items():
        out[key] = value.get(key, default)
    if out['mode'] not in ('single', *ENDLESS_MODES, 'best3', 'best5') or not number(out['round'], 1, MAX_INTEGER) or not number(out['blueScore'], 0, MAX_INTEGER) or not number(out['redScore'], 0, MAX_INTEGER) or not number(out['remainingMs'], 0, 300000) or not number(out['nextRoundAt'], 0, now + 60000) or out['seriesWinner'] not in (None, 'blue', 'red'):
        raise ValueError('Invalid match mode state')
    if out['blueScore'] + out['redScore'] > out['round'] - (0 if out['winner'] else 1):
        raise ValueError('Invalid round score')
    if (out['phase'] == 'intermission' and (out['mode'] == 'single' or not out['nextRoundAt'] or out['endsAt'] != 0)) or (out['phase'] != 'intermission' and out['nextRoundAt'] != 0):
        raise ValueError('Invalid round transition')
    target = {'single': 1, 'best3': 2, 'best5': 3}.get(out['mode'], float('inf'))
    if out['seriesWinner'] is not None and (out['phase'] != 'finished' or out['seriesWinner'] != out['winner'] or out[out['seriesWinner'] + 'Score'] < target):
        raise ValueError('Invalid series winner')
    if out['phase'] == 'intermission' and (out['blueScore'] >= target or out['redScore'] >= target):
        raise ValueError('Series already finished')
    used = set()
    for side in ('blue', 'red'):
        if not text(out[side + 'Name'], 26) or not portrait(out[side + 'Image']):
            raise ValueError('Invalid fighter')
        if not number(out[side + 'Hp'], 0, out['maxHp']) or not number(out[side + 'Coins'], 0, MAX_INTEGER) or type(out[side + 'Votes']) is not int or out[side + 'Votes'] != 0:
            raise ValueError('Invalid fighter numbers')
        attacks, heal = out[side + 'AttackGifts'], out[side + 'HealGift']
        if not isinstance(attacks, list) or len(attacks) > len(CATALOG) or not isinstance(heal, str):
            raise ValueError('Invalid assignments')
        for gift_id in attacks + ([heal] if heal else []):
            if not isinstance(gift_id, str) or gift_id not in CATALOG or gift_id in used:
                raise ValueError('Duplicate or unknown gift')
            used.add(gift_id)
    for key, low, high in [('duration', 15, 300), ('remaining', 0, 300), ('revision', 0, now + 60000),
                           ('startedAt', 0, now + 60000), ('endsAt', 0, now + 360000)]:
        if not number(out[key], low, high):
            raise ValueError('Invalid match number')
    if out['mode'] == 'untimed' and out['endsAt']:
        raise ValueError('Unexpected deadline')
    if out['phase'] == 'running' and (not out['startedAt'] or (out['mode'] != 'untimed' and not out['endsAt'])):
        raise ValueError('Invalid round timing')
    action = out['action']
    if action is not None:
        if not isinstance(action, dict) or action.get('side') not in ('blue', 'red') or action.get('type') not in ('gift', 'heal'):
            raise ValueError('Invalid action')
        if not number(action.get('power'), 1, MAX_INTEGER) or not number(action.get('amount'), 0, out['maxHp']) or not number(action.get('at'), 0, now + 60000):
            raise ValueError('Invalid action numbers')
        if not isinstance(action.get('giftId'), str) or action['giftId'] not in CATALOG or not text(action.get('name'), 120) or not text(action.get('id'), 200) or not action['id']:
            raise ValueError('Invalid action identity')
        out['action'] = {key: action[key] for key in ('side', 'type', 'power', 'amount', 'giftId', 'name', 'at', 'id')}
    return out


def settings_file():
    # Store per Windows user, outside both the checkout and the served directory.
    root = os.environ.get('LOCALAPPDATA') or os.environ.get('XDG_CONFIG_HOME')
    return (Path(root) if root else Path.home() / '.config') / 'TikTokLiveBoxing' / 'settings.json'


def read_setup(path):
    if path is None or not path.is_file() or path.is_symlink():
        return None
    try:
        with path.open('rb') as stream:
            raw = stream.read(MAX_BODY + 1)
        if len(raw) > MAX_BODY:
            raise ValueError('Oversized settings')
        setup = json.loads(raw.decode('utf-8'))
        if not isinstance(setup, dict) or set(setup) != SETTINGS or not number(setup['duration'], 15, 300):
            raise ValueError('Invalid settings')
        setup['revision'] = 0
        reset_match(setup)
        return validate_state(setup)
    except (OSError, ValueError, TypeError, OverflowError, RecursionError):
        print('Could not load Boxing settings. Falling back to the dashboard copy.')
        return None


def write_setup(path, state):
    settings = {key: state[key] for key in sorted(SETTINGS)}
    data = json.dumps(settings, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    # A shutdown during a write must leave the previous complete file intact.
    temp = tempfile.NamedTemporaryFile(dir=path.parent, delete=False)
    try:
        with temp:
            temp.write(data)
        os.replace(temp.name, path)
    finally:
        Path(temp.name).unlink(missing_ok=True)


class ArenaHandler(SimpleHTTPRequestHandler):
    state = None
    lock = threading.Lock()
    server_version = 'BoxingArena'
    sys_version = ''
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, '.mjs': 'text/javascript', '.js': 'text/javascript', '.webp': 'image/webp'}

    @classmethod
    def advance(cls, now=None):
        now = int(time.time() * 1000) if now is None else now
        next_state = clock_tick(cls.state, now)
        if next_state is not None:
            cls.state = validate_state(next_state)

    def setup(self):
        super().setup()
        self.connection.settimeout(5)

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(WEB), **kwargs)

    def end_headers(self):
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Referrer-Policy', 'no-referrer')
        self.send_header('X-Frame-Options', 'SAMEORIGIN')
        self.send_header('Cross-Origin-Resource-Policy', 'same-origin')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' http: https:; connect-src 'self' ws: wss:; frame-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'; object-src 'none'")
        super().end_headers()

    def reply(self, status, body):
        data = json.dumps(body, ensure_ascii=True, allow_nan=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(data)

    def allowed(self, write=False):
        hosts = {f'127.0.0.1:{self.server.server_port}', f'localhost:{self.server.server_port}'}
        host = self.headers.get('Host')
        if len(self.headers.get_all('Host', [])) != 1 or host not in hosts:
            return False
        if len(self.headers.get_all('Origin', [])) > 1:
            return False
        origin = self.headers.get('Origin')
        if origin is not None and origin != f'http://{host}':
            return False
        if write and (self.headers.get('Sec-Fetch-Site') == 'cross-site' or self.headers.get('X-Boxing-Request') != '1'):
            return False
        return True

    def serve_public(self):
        if not self.allowed():
            self.reply(403, {'error': 'Local same-origin access only'})
            return
        try:
            parsed = urlparse(self.path)
        except ValueError:
            self.reply(400, {'error': 'Invalid URL'})
            return
        if parsed.scheme or parsed.netloc:
            self.reply(404, {'error': 'Not found'})
            return
        path = unquote(parsed.path)
        if path == '/api/state':
            with self.lock:
                type(self).advance()
                snapshot = type(self).state
            body = {'protocol': 'boxing-arena-v1', 'clock': 'server', 'state': snapshot}
            if snapshot is None and getattr(self.server, 'saved_setup', None):
                body['savedSetup'] = self.server.saved_setup
            self.reply(200, body)
            return
        name = 'index.html' if path == '/' else (path[1:] if path.startswith('/') else path)
        if name not in PUBLIC_FILES or path not in ('/', '/' + name):
            self.reply(404, {'error': 'Not found'})
            return
        target = WEB / name
        if target.resolve() != target or not target.is_file():
            self.reply(404, {'error': 'Not found'})
            return
        # Use only the canonical allowlisted path with SimpleHTTPRequestHandler.
        self.path = '/' + name
        super().do_GET() if self.command == 'GET' else super().do_HEAD()

    def do_GET(self):
        self.serve_public()

    def do_HEAD(self):
        self.serve_public()

    def do_POST(self):
        self.close_connection = True
        if not self.allowed(write=True):
            self.reply(403, {'error': 'Local same-origin JSON requests only'})
            return
        if self.path not in ('/api/state', '/api/command', '/api/capture-window'):
            self.reply(404, {'error': 'Unknown endpoint'})
            return
        if len(self.headers.get_all('Content-Type', [])) != 1 or self.headers.get_content_type() != 'application/json':
            self.reply(415, {'error': 'JSON content type required'})
            return
        if self.headers.get('Transfer-Encoding') or len(self.headers.get_all('Content-Length', [])) != 1:
            self.reply(400, {'error': 'Invalid request framing'})
            return
        try:
            length = int(self.headers['Content-Length'])
            if not 0 < length <= MAX_BODY:
                self.reply(413, {'error': 'State exceeds 32 KiB'})
                return
            raw = self.rfile.read(length)
            if len(raw) != length:
                raise ValueError('Incomplete body')
            data = json.loads(raw, parse_constant=lambda _: (_ for _ in ()).throw(ValueError('Non-finite number')))
            if self.path == '/api/capture-window':
                if data != {}:
                    raise ValueError('Capture accepts no arguments')
                try:
                    opened = launch_capture_window(self.server.server_port)
                except OSError:
                    opened = False
                self.reply(200 if opened else 501, {'opened': opened, 'kind': 'app' if opened else 'popup'})
                return
            state = validate_state(data) if self.path == '/api/state' else None
            with self.lock:
                type(self).advance()
                current = type(self).state
                if self.path == '/api/command':
                    state = validate_state(command(current, data, int(time.time() * 1000), CATALOG))
                    # A capture window may poll only once during a burst. Retain a
                    # short history of validated actions, never client-supplied history.
                    if state['action'] and current['action']:
                        recent = current.get('previousActions', [])
                        if state['action']['id'] != current['action']['id']:
                            cutoff = state['action']['at'] - 2000
                            recent = [a for a in recent[-4:] + [current['action']] if a['at'] >= cutoff]
                        if recent:
                            state['previousActions'] = recent
                if current and state['revision'] <= current['revision']:
                    status, body = 409, {'error': 'Stale state'}
                elif self.path == '/api/state' and current and self.headers.get('X-Boxing-Revision') != str(current['revision']):
                    status, body = 409, {'error': 'State changed; reload current state', 'clock': 'server', 'state': current}
                else:
                    type(self).state = state
                    status, body = 200, {'ok': True, 'clock': 'server', 'state': state}
                    if getattr(self.server, 'settings_path', None) and (
                            current is None or self.path == '/api/state' or data.get('type') in ('settings', 'start')):
                        body['settingsSaved'] = self.server.persist_setup(state)
            # A slow response must not hold the match clock or other gifts.
            self.reply(status, body)
        except (ValueError, TypeError, UnicodeDecodeError, RecursionError, OverflowError):
            self.reply(400, {'error': 'Invalid state'})
        except socket.timeout:
            self.reply(408, {'error': 'Request timed out'})


class ArenaHTTPServer(ThreadingHTTPServer):
    def __init__(self, address, handler, *, settings_path=None):
        super().__init__(address, handler)
        self.settings_path = settings_path
        self.saved_setup = read_setup(settings_path)

    def persist_setup(self, state):
        if self.saved_setup and all(self.saved_setup[key] == state[key] for key in SETTINGS):
            return True
        try:
            write_setup(self.settings_path, state)
        except OSError:
            return False
        self.saved_setup = {key: state[key] for key in SETTINGS}
        self.saved_setup['revision'] = 0
        reset_match(self.saved_setup)
        return True

    def serve_forever(self, poll_interval=0.1):
        stopped = threading.Event()
        def run_clock():
            while not stopped.wait(0.05):
                with self.RequestHandlerClass.lock:
                    self.RequestHandlerClass.advance()
        clock = threading.Thread(target=run_clock, daemon=True, name='boxing-match-clock')
        clock.start()
        try:
            super().serve_forever(poll_interval)
        finally:
            stopped.set()
            clock.join(timeout=1)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=8766)
    parser.add_argument('--open-dashboard', action='store_true')
    args = parser.parse_args()
    print(f'Boxing Arena: http://127.0.0.1:{args.port}/index.html', flush=True)
    server = ArenaHTTPServer(('127.0.0.1', args.port), ArenaHandler, settings_path=settings_file())
    if args.open_dashboard:
        import webbrowser
        threading.Thread(target=lambda: webbrowser.open(f'http://127.0.0.1:{args.port}/index.html'), daemon=True).start()
    server.serve_forever()
