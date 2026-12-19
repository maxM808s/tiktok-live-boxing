"""Exercise the Battle picker and synthetic TikFinity events without internet or gifts."""
import json
import shutil
import threading
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from arena3d import ArenaHTTPServer, Quiet


def check(browser, base):
    page = browser.new_page(viewport={'width': 1440, 'height': 1000})
    errors, sockets, requests = [], [], []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.route_web_socket('ws://localhost:21213/', lambda socket: sockets.append(socket))
    icon = (Path(__file__).resolve().parents[2] / 'web/assets/gifts/5655.webp').read_bytes()

    def art(route):
        requests.append(route.request)
        if route.request.url.endswith('/1545266.webp'):
            route.abort()  # Missing artwork must not prevent healing.
        else:
            route.fulfill(body=icon, content_type='image/webp', headers={'Access-Control-Allow-Origin': '*'})

    page.route('https://maxm808s.github.io/tiktok-live-battle/assets/gifts/*', art)
    page.route('https://fonts.**', lambda route: route.abort())
    page.goto(base)
    page.click('#tab-setup')
    cards = page.locator('.gift-card')
    expect(cards).to_have_count(154)
    expect(page.locator('#redHealGift option')).to_have_count(2385)
    expect(page.locator('#giftCount')).to_contain_text('2576 of 2576')
    assert not requests
    first = cards.first.element_handle()
    page.click('#giftMore')
    expect(cards).to_have_count(308)
    assert first.evaluate('el => el === document.querySelector(".gift-card")')
    page.fill('#giftSearch', '500')
    expect(cards).to_have_count(133)
    assert cards.evaluate_all("els => els.every(el => el.querySelector('.gift-value').textContent.startsWith('500 coins'))")
    expect(page.locator('.gift-card:disabled')).to_have_count(6)
    expect(page.locator('#giftMore')).to_be_hidden()
    page.select_option('#giftFilter', 'preview')
    expect(cards).to_have_count(6)
    page.select_option('#giftFilter', 'ready')
    expect(cards).to_have_count(127)
    page.fill('#giftSearch', '500-1k')
    page.select_option('#giftOrder', 'high')
    values = page.locator('.gift-value').evaluate_all('els => els.map(el => parseInt(el.textContent))')
    assert values == sorted(values, reverse=True) and all(500 <= n <= 1000 for n in values)
    page.select_option('#giftFilter', 'online')
    page.fill('#giftSearch', 'Punk Mohawk')
    expect(cards).to_have_count(1)
    page.fill('#giftSearch', '#1487248')
    damage = page.locator('[data-gift-id="1487248"]')
    damage.scroll_into_view_if_needed()
    page.wait_for_function("document.querySelector('.gift-card img').naturalWidth > 0")
    damage.click()
    page.select_option('#redHealGift', '1545266')
    page.select_option('#giftFilter', 'used')
    page.fill('#giftSearch', '500')
    expect(cards).to_have_count(2)
    expect(page.locator('#redHealIcon')).to_be_hidden()
    page.fill('#maxHp', '2000')
    page.click('#save')
    page.click('#tab-live')
    page.click('#start')
    expect(page.locator('#redStat')).to_have_text('2000 / 2000')
    canvas = page.frame_locator('iframe').locator('canvas')
    expect(canvas).to_have_attribute('data-phase', 'running')
    page.click('#tab-connection')
    page.click('#connect')
    expect(page.locator('#connectionBadge')).to_have_attribute('data-connected', '1')
    for gift_id, hp in [(1487248, 1500), (1545266, 2000)]:
        sockets[0].send(json.dumps(dict(event='gift', data=dict(giftId=gift_id, giftType=0, msgId=str(gift_id)))))
        expect(page.locator('#redStat')).to_have_text(f'{hp} / 2000')
        expect(canvas).to_have_attribute('aria-label', f'BIBI: 2000 · EISENKOT: {hp}')
    assert canvas.evaluate("el => el.getContext('2d').getImageData(0,0,1,1).data.length") == 4
    assert any(r.url.endswith('/1487248.webp') and r.headers.get('origin') for r in requests)
    assert all('referer' not in r.headers for r in requests)
    page.reload()
    page.click('#tab-setup')
    expect(page.locator('#redHealGift')).to_have_value('1545266')
    page.select_option('#language', 'he')
    page.select_option('#giftFilter', 'used')
    page.fill('#giftSearch', '500')
    expect(cards).to_have_count(2)
    expect(page.locator('#giftCount')).to_contain_text('2 מתוך 2576')
    assert not errors, errors
    print('PASS: pagination, 500-coin filters, assignments, shared and missing artwork, attack, heal, reload, RTL.')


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
