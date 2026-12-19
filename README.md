# 🥊 TikTok LIVE Boxing Arena

A browser-based boxing game for TikTok LIVE with 2D and 3D arena views, customizable fighters, a Hebrew/English control dashboard, and a vertical 9:16 or widescreen 16:9 overlay. Viewers support a fighter through assigned gifts that damage the opponent or heal their fighter.

TikFinity event handling has been tested with simulated events. Actual TikFinity LIVE gift delivery and Windows LIVE Studio capture still need verification on the streaming computer.

## Getting started

Requirements: Python 3, a modern browser, and TikFinity Desktop for live gift events. The game server uses Python's standard library; no additional Python packages are required.

1. Download the repository, or pull the latest `main` updates in GitHub Desktop.
2. On Windows, double-click **Start-Boxing.cmd**. The dashboard opens automatically. If needed, open http://127.0.0.1:8766/index.html.
3. In **Match setup**, choose fighters, language, round duration, and gift assignments. Changes save automatically. Finish editing a text or number field by clicking outside it.
4. In **Live control**, press **Start match**. Use the gift simulation controls to check damage and healing before connecting live events.
5. Keep the server and one dashboard open while streaming. The dashboard receives TikFinity gifts; the server manages round timing and synchronizes the overlay.

On other systems, run `python server/server.py` from the project folder and open the dashboard URL above. When updating, close the old server before starting the launcher again.

## Remembering settings

The launcher saves the fighter preset, names, portrait links, match rules, health, damage limit, gift assignments, language, gift panel position, camera and stream format. On Windows the file is `%LOCALAPPDATA%\TikTokLiveBoxing\settings.json`. It stays outside the game folder when you pull updates. Portrait URLs are stored as plain text, so use public image links.

After closing both the dashboard and the launcher, start with **Start-Boxing.cmd** to open a fresh match with your saved setup. **Reset** keeps the setup. If a disk write fails, check folder permissions and press **Save settings** to retry.

The browser remembers the connection type and simple local WebSocket addresses separately. Remote bridge addresses, paths and tokens are excluded. Press **Connect** each session.

## Stream format

Choose **Stream format** above the live preview. The dashboard, separate game window and browser source switch together. Changing the format during a round preserves the timer, health, scores and gifts.

| Format | Capture size | Aspect ratio |
| --- | --- | --- |
| TikTok (default) | 1080 × 1920 | 9:16 |
| YouTube | 1920 × 1080 | 16:9 |

For YouTube, set the OBS canvas, output and browser source to **1920 × 1080**. Use `http://127.0.0.1:8766/overlay.html` as the source URL or capture the separate game window. The dashboard preview uses a smaller canvas. A window with a different aspect ratio may show space around the game.

The YouTube option changes the video layout only. Viewer gifts still come from TikFinity. Broadcasting and YouTube chat are outside the game.

## Arena views

Choose **Arena view** above the dashboard preview. The selection applies immediately to the preview and separate capture window, including during a round. Switching views preserves health, points, gift assignments and the timer.

- **2D · Classic** is the default and uses the original artwork.
- **3D · Auto camera** works like a TV broadcast: a wide ringside shot, a short look up at the follow board, a low corner shot, the high angle, a crane shot over the fighters and the opposite corner. Each fight shot holds for about 6.5 seconds and the follow board for 2 seconds; the camera glides slowly (3 seconds) between them.
- **Follow board:** a TikTok-style sign on top of the back wall reads "שימו עוקב / תעשו לייק ותשתפו" in Hebrew or "HIT FOLLOW / LIKE & SHARE" in English, following the selected language.
- **Winner shot:** after a knockout or a decision, every 3D view lets the final punch land, then glides to a low, close shot of the winner celebrating (both fists up, bouncing) beside the beaten opponent. On a decision the loser drops their guard and hangs their head. When the next round starts, the camera glides back.
- **3D · Ringside** keeps the camera close to the fighters.
- **3D · High angle** looks down at the fighters and floor scores from the side.
- **3D · Overhead** shows the ring, seating and aisles from directly above.

The 3D arena features suited fighters with a high guard. Floating labels show their names and health. The floor panels display each fighter’s name and wins. Gift cards show the action, icon and catalog coin value. Custom names and portraits appear on their scorecards. Portraits do not replace the 3D heads. Set the language and gift panel position in Match setup. The lower-resolution dashboard preview saves graphics capacity for capture.

3D requires WebGL. Each window falls back to 2D if it cannot start the 3D renderer. If a capture source shows 2D, check hardware acceleration in that browser or use the separate game window. Switch to Classic and back to retry. Check frame rate in LIVE Studio on the streaming PC before using 3D live.

## Game modes

Timed rounds last 15–300 seconds and end at the deadline or a knockout. The fighter with more health at the deadline wins; equal health is a tie. Each win adds one point. Ties add no points.

| Mode | Behavior |
| --- | --- |
| Single timed round | The result remains visible until a new match starts. |
| Endless timed rounds | After every win or tie, the result and winner celebration play for five seconds, then a fresh round starts automatically. |
| Endless rounds · No time limit | The clock shows ∞. Only a knockout ends the round. The winner earns a point and the next round starts five seconds later. |
| Best of 3 | First to two wins becomes champion. Tied rounds continue the series. |
| Best of 5 | First to three wins becomes champion. Tied rounds continue the series. |

Set **Match setup → Health per fighter** to a whole number from 1 to 100,000. The selected value applies when you start a match. Higher health lets rounds survive big gifts; large values appear shortened on the scoreboard (for example 87.6K). Existing configurations start at 100 HP. Reset an active match before changing the limit. Changing it after a match clears the previous result.

Fresh rounds restore both fighters to the selected health limit and clear round coin totals while preserving assignments and match points. Round numbers include ties. Automatic transitions continue while the dashboard is in the background, provided the server remains running.

**Pause** stops the round timer or progression between rounds. **Resume match** continues play. **Reset** clears the match and points while retaining settings. **New match** starts a finished match over. Reset before changing modes during an active match.

## Gifts and healing

The [Battle catalog](https://github.com/maxM808s/tiktok-live-battle) snapshot includes 2,576 entries. You can assign 2,384 with known IDs to attack or heal. The 192 without IDs are preview only. Check prices and regional IDs in TikFinity.

The original 154 icons are local. Extra icons load as needed from Battle on GitHub Pages, so pulling this update adds no image files. Without internet, those pictures may be unavailable. Names, prices and game rules remain local. Future changes to Battle’s catalog require a Boxing catalog refresh.

Search **500** for exactly 500 coins, **500-1k** for an inclusive range, or **rose 1** for roses costing one coin. Use **#5655** or **id:5655** for an ID and **name:2025** for a numeric name.

**Availability** lets you view all assignable gifts, unassigned or assigned gifts, preview-only entries, or local or shared artwork. Sort by relevance, name, or coin price. **Show more** adds another page of gifts.

In **Match setup → Gift library & healing**:

1. Assign punch gifts to the blue or red fighter using the gift library.
2. Select one healing gift per fighter using the healing selectors. Leave the selection empty to disable healing.
3. Assignments take effect immediately, including during a live match. Check the saved status in **Match setup**.

Each gift can have only one assignment across the game. Assigning it elsewhere moves it from its previous slot. Multiple punch gifts can support each fighter. By default, Rose supports blue and TikTok supports red; neither fighter has a healing gift selected.

- **Damage:** gift coin value × completed gift count, applied to the opponent.
- **Healing:** gift coin value × completed gift count, restored to the assigned fighter.
- Health stays between 0 and the selected limit. A 1-coin gift deals 1 damage or restores 1 health.
- **Max damage per gift** (Match setup) optionally caps each single gift at 50%, 25% or 10% of health, so one big gift cannot end a round alone. The cap applies per gift, so streaks still add up, and it applies to healing too. Coin totals always show the real gift value. The default is **No limit**.
- Streak gifts apply when the combo completes. Duplicate native gift events are filtered.
- Health updates immediately. Each overlay queues up to six recent effects so a slower capture window can show the hits. A knockout takes priority. Heavy traffic can skip older visuals without changing the score.
- Unknown and unassigned gifts are ignored. Comments, likes, and follows do not affect gameplay.
- Gifts received while paused, between rounds, or after a match finishes are ignored rather than carried into the next round.

The overlay labels gifts **Punch / אגרוף** and **Heal / ריפוי**. The scoreboard groups each fighter’s name, wins, gifts and health together. **Punch & healing information position** places the gift row above or below the names inside the scoreboard. Up to four gifts appear per fighter, including the selected healing gift. Additional assignments remain active.

## Connect TikFinity

1. Open TikFinity Desktop on the same computer and connect it to TikTok LIVE.
2. Open the dashboard's **Connections** tab and select **TikFinity Desktop**.
3. Use `ws://localhost:21213/`, or the address documented by the installed TikFinity version, and press **Connect TikFinity**.
4. Start a round and verify an assigned gift changes the correct fighter's health. Test healing while that fighter has missing health and compare the dashboard with the overlay.

A connected socket confirms the connection, not successful live gift scoring. If the connection drops, the dashboard shows **Reconnecting** and retries automatically (1, 2, 4… up to every 10 seconds) until TikFinity is back or you press **Disconnect**. See the [TikFinity Event API documentation](https://tikfinity.zerody.one/tiktok/dapi) for its desktop event interface.

Use one dashboard as the live controller. Keep its browser storage available and do not clear gift replay history during a stream. If replay protection blocks events, check the dashboard log and [security notes](SECURITY.md). The advanced normalized test bridge is intended for development; use native TikFinity mode with TikFinity Desktop.

## Capture in TikTok LIVE Studio

Select **TikTok** in **Stream format**, set up a **1080×1920** scene and choose either capture method.

- **Separate window:** press **Open separate game window**. On Windows, an installed Edge or Chrome browser opens the overlay in a dedicated app window. Select **Boxing Arena — Game Capture** in LIVE Studio Window Capture. Press **F** or the auto-hiding fullscreen button to toggle fullscreen. If the app browser is unavailable, allow the fallback popup.
- **Browser source:** if supported by the installed LIVE Studio version, use `http://127.0.0.1:8766/overlay.html` and fit the 9:16 overlay to the scene.

Keep the dashboard outside the captured scene. Dashboard and overlay must use the same server address and port. The server binds to this computer only; its URLs cannot be opened from another computer.

## Customization and languages

Built-in Bibi and Eisenkot fighters have distinct arcade designs. Match setup supports custom names, fighter presets, and HTTP(S) portrait URLs. Failed portraits fall back to a built-in face. Select English or Hebrew for the dashboard and overlay; Hebrew uses right-to-left layout.

## Troubleshooting

- **Launcher closes or Python is missing:** install Python 3 and enable **Add Python to PATH**, then run the launcher again.
- **Port already in use:** close the previous arena server before restarting.
- **Server closed during a match:** start it again. An open dashboard reloads the current match into the server automatically and logs "Server restarted — match restored".
- **Overlay is stale or rounds stop advancing:** ensure the current `server/server.py` is running, refresh the dashboard and overlay, and check that both use the same address and port.
- **Gifts have no effect:** check TikFinity's connection, saved gift assignments, and that a round is running. Streak gifts must complete before applying. Healing has no visible effect at full health.
- **Capture window does not open:** allow popups or use the browser-source URL. Confirm Edge or Chrome is installed for the dedicated Windows app window.

## Development and security

### Project layout

```
Start-Boxing.cmd      Windows launcher (double-click)
server/               local server: server.py (HTTP + API), match_server.py (match clock and rules), capture_window.py
web/                  everything the browser loads; served as the site root, so URLs stay /index.html, /overlay.html
  index.html          dashboard
  overlay.html        capture overlay
  css/style.css
  js/                 app.js (controls, 2D view), arena3d.mjs (3D view and cameras), boxer.mjs, stadium.mjs,
                      spectators.mjs, match.mjs, playback.mjs, gift-rules.mjs, security.mjs, tikfinity.mjs
  data/catalog.json   gift catalog
  assets/             gifts/ (gift icons), models/ (3D meshes and textures)
  vendor/             Three.js
tests/core/           fast rule, gift and security tests (Node and Python)
tests/browser/        Chromium tests
tools/                Blender crowd builder
```

Use `server/server.py` for normal operation and cross-browser synchronization.

Core checks require Python 3 and Node.js 22 or newer. Run them from the project folder:

```sh
node tests/core/match.mjs
node tests/core/tikfinity.mjs
node tests/core/playback.mjs
node tests/core/security.mjs
python tests/core/server_clock.py
python tests/core/api_flow.py
python tests/core/security_server.py
```

With Chromium and Python Playwright installed, run `python tests/browser/settings.py`, `python tests/browser/gift_library.py` and `python tests/browser/gift_animation.py`. These start isolated local servers and simulate TikFinity events. The JavaScript browser scripts in `tests/browser/` use a dedicated Chromium debugging session and the server ports specified in each script. Automated tests do not establish actual TikFinity LIVE or Windows capture compatibility.

See [SECURITY.md](SECURITY.md) for the security review, local trust boundary, and replay-protection limitations.


### 3D assets

The fighters use the [Lee Perry-Smith head scan and color map](https://github.com/mrdoob/three.js/tree/r160/examples/models/gltf/LeePerrySmith) by Lee Perry-Smith / Infinite-Realities, licensed under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). The renderer trims and reshapes the scan for each fighter. Front and profile textures in `portraits.jpg` follow the head as it turns. The outfits and fists use `wardrobe.jpg` and `hands.jpg`. These texture sheets were generated from art direction based on the arena references. All character assets ship with the game. No external modeling service is required at runtime.

The front rows use six faces in sixteen pose and clothing combinations from `web/js/spectators.mjs`. Meshy generated the reference images for the fitted leather shoes (`oxford.jpg`) and four of the spectator faces (`supporters.jpg`). The 3D shoe geometry, spectator poses and clothing movement are built locally in JavaScript. The seven lighter background models in `web/assets/models/stands.bin` include reduced versions of the same credited scan with baked colors. The Blender source script generates seated, standing and cheering poses. To rebuild them from the repository root, run `blender -b --factory-startup --python-exit-code 1 -P tools/build_crowd.py` with Blender 4.3. The game loads the exported meshes directly.

The 3D view uses [Three.js](https://threejs.org/) 0.160.1 bundled locally under the [MIT license](web/vendor/three-LICENSE.txt). The browser tests `python tests/browser/untimed.py`, `python tests/browser/arena3d.py` and `python tests/browser/auto_camera.py` require Python Playwright and Chromium. They start temporary local game servers and check untimed knockouts, automatic camera heights, view switching, score synchronization, gift effects, round transitions and WebGL fallback.
