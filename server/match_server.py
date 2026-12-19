"""Authoritative local match clock/commands, independent of browser scheduling."""
import copy
import uuid

BREAK_MS = 5000
ENDLESS_MODES = ('endless', 'untimed')
MAX_INTEGER = 9007199254740991
MAX_HP = 100000
# Optional per-gift cap, as a percentage of maximum health. 0 means no cap.
HIT_LIMITS = (0, 10, 25, 50)
SETTINGS = {'preset', 'maxHp', 'arenaView', 'streamFormat', 'mode', 'language', 'blueName', 'redName', 'blueImage', 'redImage', 'duration',
            'giftInfoPosition', 'hitLimit', 'blueAttackGifts', 'redAttackGifts', 'blueHealGift', 'redHealGift'}


def gift_effect(coins, count, max_hp, hit_limit):
    """Health change for `count` gifts. The optional cap applies to each single gift, so streaks still add up."""
    per_gift = min(coins, max(1, max_hp * hit_limit // 100)) if hit_limit else coins
    return per_gift * count


def target(mode):
    return {'single': 1, 'best3': 2, 'best5': 3}.get(mode, float('inf'))


def round_seconds(state):
    # Preserve the last timed setting while playing without a deadline.
    return 0 if state['mode'] == 'untimed' else state['duration']


def fresh_round(state, now, new_match=False):
    seconds = round_seconds(state)
    state.update(phase='running', round=1 if new_match else state['round'] + 1,
                 blueHp=state.get('maxHp', 100), redHp=state.get('maxHp', 100), blueVotes=0, redVotes=0, blueCoins=0, redCoins=0,
                 winner=None, seriesWinner=None, action=None, remaining=seconds,
                 remainingMs=seconds * 1000, startedAt=now,
                 endsAt=now + seconds * 1000 if seconds else 0, nextRoundAt=0)
    if new_match:
        state.update(blueScore=0, redScore=0)


def reset_match(state):
    seconds = round_seconds(state)
    state.update(phase='ready', round=1, blueScore=0, redScore=0, blueHp=state.get('maxHp', 100), redHp=state.get('maxHp', 100),
                 blueVotes=0, redVotes=0, blueCoins=0, redCoins=0, winner=None,
                 seriesWinner=None, action=None, remaining=seconds,
                 remainingMs=seconds * 1000, startedAt=0, endsAt=0, nextRoundAt=0)


def settle(state, winner, now):
    if state['phase'] != 'running':
        return
    if winner != 'draw':
        state[winner + 'Score'] += 1
    champion = 'blue' if state['blueScore'] >= target(state['mode']) else 'red' if state['redScore'] >= target(state['mode']) else None
    continuing = state['mode'] in ENDLESS_MODES or state['mode'] in ('best3', 'best5') and not champion
    remaining_ms = max(0, state['endsAt'] - now)
    state.update(phase='intermission' if continuing else 'finished', winner=winner,
                 seriesWinner=champion, remaining=(remaining_ms + 999) // 1000,
                 remainingMs=remaining_ms, endsAt=0, nextRoundAt=now + BREAK_MS if continuing else 0)


def clock_tick(value, now):
    if value is None:
        return None
    state = copy.deepcopy(value)
    if state['phase'] == 'running' and state['mode'] != 'untimed' and now >= state['endsAt']:
        winner = 'draw' if state['blueHp'] == state['redHp'] else 'blue' if state['blueHp'] > state['redHp'] else 'red'
        settle(state, winner, now)
    elif state['phase'] == 'intermission' and now >= state['nextRoundAt']:
        fresh_round(state, now)
    elif state['mode'] in ENDLESS_MODES and state['phase'] == 'finished':
        # Recover a previously stuck result without awarding the same point again.
        state.update(phase='intermission', seriesWinner=None, endsAt=0, nextRoundAt=now + BREAK_MS)
    else:
        return None
    state['revision'] = max(now, value['revision'] + 1)
    return state


def command(value, data, now, catalog):
    if value is None or not isinstance(data, dict) or data.get('type') not in ('start', 'reset', 'pause', 'settings', 'gift'):
        raise ValueError('Invalid command')
    state = copy.deepcopy(value)
    kind = data['type']
    if kind == 'start':
        if state['phase'] == 'paused':
            if state['winner']:
                fresh_round(state, now)
            else:
                state.update(phase='running', endsAt=0 if state['mode'] == 'untimed' else now + state['remainingMs'], action=None)
        elif state['phase'] in ('ready', 'finished'):
            # Bind the selected HP to the same operation that starts the match.
            maximum = data.get('maxHp', state.get('maxHp', 100))
            if type(maximum) is not int or not 1 <= maximum <= MAX_HP:
                raise ValueError('Invalid maximum health')
            state['maxHp'] = maximum
            fresh_round(state, now, new_match=True)
    elif kind == 'reset':
        reset_match(state)
    elif kind == 'pause' and state['phase'] in ('running', 'intermission'):
        remaining = max(0, state['endsAt'] - now) if state['phase'] == 'running' else state['remainingMs']
        state.update(phase='paused', remainingMs=remaining, remaining=(remaining + 999) // 1000, endsAt=0, nextRoundAt=0)
    elif kind == 'settings':
        patch = data.get('patch')
        if not isinstance(patch, dict) or not set(patch).issubset(SETTINGS):
            raise ValueError('Invalid settings')
        maximum = patch.get('maxHp', state.get('maxHp', 100))
        if type(maximum) is not int or not 1 <= maximum <= MAX_HP:
            raise ValueError('Invalid maximum health')
        changed = maximum != state.get('maxHp', 100)
        if changed and state['phase'] not in ('ready', 'finished'):
            raise ValueError('Reset before changing maximum health')
        old_mode = state['mode']
        if patch.get('mode', old_mode) != old_mode and state['phase'] not in ('ready', 'finished'):
            raise ValueError('Reset before changing mode')
        state.update(patch)
        if changed or state['mode'] != old_mode:
            reset_match(state)
        elif state['phase'] in ('ready', 'finished'):
            seconds = round_seconds(state)
            state.update(remaining=seconds, remainingMs=seconds * 1000)
    elif kind == 'gift':
        gift_id, count = data.get('giftId'), data.get('count', 1)
        if not isinstance(gift_id, str) or type(count) is not int or not 1 <= count <= 100000:
            raise ValueError('Invalid gift')
        gift = catalog.get(gift_id)
        if gift and state['phase'] == 'running':
            for side in ('blue', 'red'):
                healing = state[side + 'HealGift'] == gift_id
                if healing or gift_id in state[side + 'AttackGifts']:
                    power = gift['coins'] * count
                    if type(power) is not int or not 1 <= power <= MAX_INTEGER:
                        raise ValueError('Invalid coin value')
                    field = (side if healing else 'red' if side == 'blue' else 'blue') + 'Hp'
                    effect = gift_effect(gift['coins'], count, state.get('maxHp', 100), state.get('hitLimit', 0))
                    hp = min(state.get('maxHp', 100), max(0, state[field] + (effect if healing else -effect)))
                    amount = abs(hp - state[field])
                    state[field] = hp
                    state[side + 'Coins'] = min(MAX_INTEGER, state[side + 'Coins'] + power)
                    state['action'] = dict(side=side, type='heal' if healing else 'gift', power=power,
                                           amount=amount, giftId=gift_id, name=gift['name'], at=now, id=str(uuid.uuid4()))
                    if not healing and hp == 0:
                        settle(state, side, now)
                    break
    state['revision'] = max(now, value['revision'] + 1)
    return state
