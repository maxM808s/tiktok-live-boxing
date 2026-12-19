"""End-to-end checks against an isolated local arena server."""
from concurrent.futures import ThreadPoolExecutor
from http.client import HTTPConnection
import json
import threading
import unittest
from unittest.mock import patch

from server_clock import ready, server_module as arena


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.blocked = threading.Event()
        self.resume = threading.Event()
        test = self

        class Handler(arena.ArenaHandler):
            state = None

            def log_message(self, *args):
                pass

            def reply(self, status, body):
                if self.headers.get('Test-Delay'):
                    test.blocked.set()
                    test.resume.wait(5)
                super().reply(status, body)

        server = arena.ArenaHTTPServer(('127.0.0.1', 0), Handler)
        self.port = server.server_port
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(thread.join)
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        self.addCleanup(self.resume.set)
        self.assertIsNone(self.request('state')['state'])
        self.initial = dict(ready(), maxHp=500, redHealGift='6064', duration=180)
        self.request('state', self.initial)
        self.command('start')

    def request(self, path, payload=None, status=200, delay=False):
        headers = {'Content-Type': 'application/json', 'X-Boxing-Request': '1'}
        if delay:
            headers['Test-Delay'] = '1'
        connection = HTTPConnection('127.0.0.1', self.port, timeout=8)
        try:
            body = json.dumps(payload) if payload is not None else None
            connection.request('POST' if body else 'GET', '/api/' + path, body, headers)
            response = connection.getresponse()
            data = json.loads(response.read())
            self.assertEqual(response.status, status, data)
            return data
        finally:
            connection.close()

    def command(self, kind, **fields):
        return self.request('command', dict(type=kind, **fields))['state']

    def test_full_library_assignment(self):
        ids = list(arena.CATALOG)
        patch = dict(blueAttackGifts=ids[:-1], redAttackGifts=[], redHealGift=ids[-1])
        self.command('settings', patch=patch)
        state = self.request('state')['state']
        for key, value in patch.items():
            self.assertEqual(state[key], value)
        self.request('command', dict(type='settings', patch=dict(blueHealGift=ids[-1])), status=400)
        self.assertEqual(self.request('state')['state'], state)

    def test_burst_and_healing(self):
        with ThreadPoolExecutor(max_workers=5) as pool:
            updates = list(pool.map(lambda _: self.command('gift', giftId='5655'), range(25)))
        self.assertEqual(sorted(s['redHp'] for s in updates), list(range(475, 500)))
        self.assertEqual(len({s['action']['id'] for s in updates}), 25)
        state = self.command('gift', giftId='6064', count=50)
        self.assertEqual((state['redHp'], state['action']['amount']), (500, 25))
        self.assertEqual((state['blueCoins'], state['redCoins']), (25, 50))
        for payload in [dict(type='gift', giftId='5655', count=-1), dict(type='like'), dict(type='comment')]:
            self.request('command', payload, status=400)
        self.request('state', self.initial, status=409)
        self.assertEqual(self.request('state')['state'], state)
        self.command('pause')
        self.assertEqual(self.command('gift', giftId='5655')['redHp'], 500)
        self.command('start')
        self.command('gift', giftId='5655', count=500)
        state = self.request('state')['state']
        self.assertEqual((state['phase'], state['blueScore']), ('intermission', 1))

    def test_health_at_start_and_capture_history(self):
        self.command('reset')
        for invalid in (0, 100001, '300', True, 5.5):
            self.request('command', dict(type='start', maxHp=invalid), status=400)
        state = self.command('start', maxHp=300)
        self.assertEqual((state['maxHp'], state['blueHp'], state['redHp']), (300, 300, 300))
        for _ in range(10):
            self.command('gift', giftId='5655')
        state = self.request('state')['state']
        self.assertEqual(state['redHp'], 290)
        self.assertEqual(len(state['previousActions']), 5)
        self.assertEqual(len({a['id'] for a in state['previousActions'] + [state['action']]}), 6)
        self.command('pause')
        resumed = self.command('start', maxHp=100)
        self.assertNotIn('previousActions', resumed)
        self.assertEqual((resumed['redHp'], resumed['maxHp']), (290, 300))

    def test_slow_client_does_not_block_next_gift(self):
        with ThreadPoolExecutor(max_workers=2) as pool:
            first = pool.submit(self.request, 'command', dict(type='gift', giftId='5655'), delay=True)
            try:
                self.assertTrue(self.blocked.wait(2))
                second = pool.submit(self.command, 'gift', giftId='5655')
                self.assertEqual(second.result(timeout=2)['redHp'], 498)
            finally:
                self.resume.set()
            self.assertEqual(first.result()['state']['redHp'], 499)

    def test_capture_responses(self):
        with patch.object(arena, 'launch_capture_window', return_value=True) as launch:
            self.assertEqual(self.request('capture-window', {}), dict(opened=True, kind='app'))
            launch.assert_called_once_with(self.port)
            launch.side_effect = OSError()
            self.assertEqual(self.request('capture-window', {}, status=501), dict(opened=False, kind='popup'))


if __name__ == '__main__':
    unittest.main(verbosity=2)
