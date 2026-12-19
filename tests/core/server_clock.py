"""Regression: a frozen dashboard must not stop tie/win auto-advance."""
import importlib.util
import json
from pathlib import Path
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'server'))
import capture_window
from match_server import BREAK_MS, clock_tick, command
spec = importlib.util.spec_from_file_location('clock_server', Path(__file__).resolve().parents[2] / 'server' / 'server.py')
server_module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(server_module)


def ready(mode='endless'):
    return dict(language='en', phase='ready', winner=None, duration=15, remaining=15,
                revision=int(time.time()*1000), startedAt=0, endsAt=0, action=None,
                blueName='BIBI', redName='EISENKOT', blueImage='', redImage='', blueHp=100,
                redHp=100, blueVotes=0, redVotes=0, blueCoins=0, redCoins=0,
                blueAttackGifts=['5655'], redAttackGifts=['5269'], blueHealGift='', redHealGift='',
                mode=mode, round=1, blueScore=0, redScore=0, nextRoundAt=0,
                remainingMs=15000, seriesWinner=None, giftInfoPosition='bottom')


class ClockTests(unittest.TestCase):
    def test_all_catalog_gifts(self):
        catalog = server_module.CATALOG
        self.assertEqual(len(catalog), 2384)
        now = int(time.time()*1000)
        initial = server_module.validate_state(dict(ready('untimed'), blueAttackGifts=[], redAttackGifts=[]))
        running = command(initial, dict(type='start', maxHp=100000), now, catalog)
        for gift_id, gift in catalog.items():
            event = dict(type='gift', giftId=gift_id)
            attack = server_module.validate_state(dict(running, blueAttackGifts=[gift_id]))
            damaged = server_module.validate_state(command(attack, event, now, catalog))
            self.assertEqual(damaged['redHp'], 100000-gift['coins'], gift_id)
            self.assertEqual(damaged['action']['amount'], gift['coins'], gift_id)
            heal = server_module.validate_state(dict(damaged, blueAttackGifts=[], redHealGift=gift_id))
            restored = server_module.validate_state(command(heal, event, now, catalog))
            self.assertEqual(restored['redHp'], 100000, gift_id)
            self.assertEqual(restored['action']['amount'], gift['coins'], gift_id)

    def test_untimed_rounds(self):
        state = server_module.validate_state(ready('untimed'))
        now = int(time.time()*1000)

        def apply(kind, **fields):
            nonlocal state
            state = server_module.validate_state(command(state, dict(type=kind, **fields), now, server_module.CATALOG))

        apply('start')
        self.assertEqual(state['endsAt'], 0)
        with self.assertRaises(ValueError):
            server_module.validate_state(dict(state, endsAt=now+1000))
        with self.assertRaises(ValueError):
            server_module.validate_state(dict(state, mode='endless'))
        apply('gift', giftId='5655', count=40)
        self.assertIsNone(clock_tick(state, now+86400000))
        apply('pause')
        apply('start')
        self.assertEqual((state['endsAt'], state['redHp']), (0, 60))
        for score in range(1, 5):
            apply('gift', giftId='5655', count=100)
            self.assertEqual((state['phase'], state['winner'], state['blueScore']), ('intermission', 'blue', score))
            now = state['nextRoundAt']
            state = server_module.validate_state(clock_tick(state, now))
            self.assertEqual((state['round'], state['redHp'], state['endsAt']), (score+1, 100, 0))
        apply('reset')
        apply('settings', patch={'mode':'endless'})
        apply('start')
        self.assertEqual(state['endsAt'], now+15000)

    def test_stream_formats(self):
        state = server_module.validate_state(ready())
        self.assertEqual(state['streamFormat'], 'portrait')
        state = command(state, {'type':'start'}, 1000, server_module.CATALOG)
        for name in ('landscape', 'portrait'):
            patch = {'type':'settings', 'patch':{'streamFormat': name}}
            changed = server_module.validate_state(command(state, patch, 2000, server_module.CATALOG))
            self.assertEqual(changed['streamFormat'], name)
            self.assertEqual(changed['endsAt'], state['endsAt'])
            state = changed
        for value in ('unknown', True, [], 1080):
            with self.assertRaises(ValueError):
                server_module.validate_state(dict(state, streamFormat=value))

    def test_health_settings(self):
        state = server_module.validate_state(ready())
        self.assertEqual(state['maxHp'], 100)
        def apply(kind, **fields):
            nonlocal state
            state = server_module.validate_state(command(state, dict(type=kind, **fields), 1000, server_module.CATALOG))
        for value in [0, 100001, True, 99.5, '500']:
            with self.assertRaises(ValueError):
                apply('settings', patch={'maxHp':value})
        apply('settings', patch={'maxHp':500, 'redHealGift':'6064'})
        apply('start')
        apply('gift', giftId='5655', count=469)
        self.assertEqual(state['redHp'],31)
        with self.assertRaises(ValueError):
            apply('settings', patch={'maxHp':100})
        apply('gift', giftId='6064', count=550)
        self.assertEqual((state['redHp'], state['action']['amount']), (500,469))
        apply('gift', giftId='5655', count=500)
        self.assertEqual((state['blueScore'], state['redHp']), (1,0))
        state = clock_tick(state,state['nextRoundAt'])
        self.assertEqual((state['redHp'],state['blueHp']), (500,500))
        apply('reset')
        self.assertEqual(state['maxHp'],500)

    def test_damage_limit(self):
        state = server_module.validate_state(ready())
        self.assertEqual(state['hitLimit'], 0)
        def apply(kind, **fields):
            nonlocal state
            state = server_module.validate_state(command(state, dict(type=kind, **fields), 1000, server_module.CATALOG))
        for value in [5, 100, True, '25', None]:
            with self.assertRaises(ValueError):
                apply('settings', patch={'hitLimit': value})
        expensive = next(g for g in server_module.CATALOG.values() if g['coins'] >= 1000)
        apply('settings', patch={'maxHp': 1000, 'hitLimit': 25, 'blueAttackGifts': ['5655', expensive['id']], 'redHealGift': '6064'})
        apply('start')
        apply('gift', giftId=expensive['id'])
        self.assertEqual((state['redHp'], state['action']['amount']), (750, 250))
        self.assertEqual(state['blueCoins'], expensive['coins'], 'coin totals keep the real gift value')
        apply('gift', giftId=expensive['id'], count=2)
        self.assertEqual(state['redHp'], 250, 'the cap applies per gift, so streaks still add up')
        apply('gift', giftId='5655', count=10)
        self.assertEqual(state['redHp'], 240, 'gifts below the cap are unchanged')
        apply('settings', patch={'hitLimit': 0})
        apply('gift', giftId=expensive['id'])
        self.assertEqual((state['redHp'], state['blueScore']), (0, 1), 'no limit keeps 1 coin = 1 HP')
        apply('reset')
        apply('settings', patch={'maxHp': 100000})
        self.assertEqual(state['blueHp'], 100000)

    def test_win_tie_and_recovery(self):
        s=command(ready(), {'type':'start'}, 1000, server_module.CATALOG)
        s=command(s, {'type':'gift','giftId':'5655','count':100}, 1100, server_module.CATALOG)
        self.assertEqual((s['phase'],s['winner'],s['blueScore']),('intermission','blue',1))
        s=clock_tick(s,1100+BREAK_MS)
        self.assertEqual((s['phase'],s['round'],s['redHp']),('running',2,100))
        s=clock_tick(s,s['endsAt'])
        self.assertEqual((s['phase'],s['winner'],s['blueScore']),('intermission','draw',1))
        s=clock_tick(s,s['nextRoundAt'])
        self.assertEqual((s['phase'],s['round'],s['blueScore']),('running',3,1))
        stuck={**s,'phase':'finished','winner':'draw','endsAt':0}
        recovered=clock_tick(stuck,30000)
        self.assertEqual(recovered['phase'],'intermission')
        self.assertEqual(recovered['blueScore'],1)

    def test_background_clock_without_browser_or_http_reads(self):
        class Quiet(server_module.ArenaHandler):
            state=None
            def log_message(self,*args):
                pass
        server=server_module.ArenaHTTPServer(('127.0.0.1',0),Quiet)
        thread=threading.Thread(target=server.serve_forever,daemon=True)
        thread.start()
        try:
            now=int(time.time()*1000)
            state=command(ready(),{'type':'start'},now,server_module.CATALOG)
            state.update(endsAt=now+80)
            with Quiet.lock: Quiet.state=state
            deadline=time.time()+1
            while time.time()<deadline:
                with Quiet.lock: current=Quiet.state.copy()
                if current['phase']=='intermission': break
                time.sleep(.02)
            self.assertEqual((current['phase'],current['winner']),('intermission','draw'))
            with Quiet.lock: Quiet.state['nextRoundAt']=int(time.time()*1000)+80
            deadline=time.time()+1
            while time.time()<deadline:
                with Quiet.lock: current=Quiet.state.copy()
                if current['phase']=='running': break
                time.sleep(.02)
            self.assertEqual((current['round'],current['blueScore'],current['redScore']),(2,0,0))
        finally:
            server.shutdown();server.server_close();thread.join()

    def test_settings_commands_cannot_set_health_or_scores(self):
        with self.assertRaises(ValueError):
            command(ready(),{'type':'settings','patch':{'blueHp':0}},1000,server_module.CATALOG)
        s=command(ready(),{'type':'settings','patch':{'mode':'best3'}},1000,server_module.CATALOG)
        self.assertEqual((s['mode'],s['round'],s['blueScore']),('best3',1,0))

    def test_windows_capture_is_separate_app_not_a_shell_command(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder);edge=root/'Microsoft/Edge/Application/msedge.exe'
            edge.parent.mkdir(parents=True);edge.write_bytes(b'test executable placeholder')
            with patch.object(capture_window.sys,'platform','win32'), patch.dict(capture_window.os.environ,{'PROGRAMFILES':folder,'PROGRAMFILES(X86)':folder,'LOCALAPPDATA':folder}), patch.object(capture_window.subprocess,'Popen') as launch:
                self.assertTrue(capture_window.launch_capture_window(8766))
                args=launch.call_args.args[0]
                self.assertIn('--app=http://127.0.0.1:8766/overlay.html?capture=1',args)
                self.assertIn('--start-fullscreen',args)
                self.assertTrue(any(x.startswith('--user-data-dir=') for x in args))
                self.assertIs(launch.call_args.kwargs['shell'],False)


if __name__=='__main__':
    unittest.main(verbosity=2)
