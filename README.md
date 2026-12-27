# Games

A single Docker container (nginx for the static files, plus a small Node WebSocket relay for multiplayer)
that hosts several browser games behind one game picker.

```
server/                   # multiplayer relay (Node + ws), proxied by nginx at /ws
scripts/                  # commit message check, release script
tests/                    # unit tests (node --test) and browser tests (Playwright)
site/
├── index.html            # game picker (reads games.json)
├── games.json            # list of available games
└── games/
    ├── underpurr/        # Underpurr, 2D survival sandbox as a cat (ES modules, all art drawn in code)
    ├── floorbyfloor/     # Floor by Floor, skyscraper builder (ES modules, all art drawn in code)
    ├── minesweeper/      # Minesweeper, Windows XP style (canvas, no image assets)
    └── solitaire/        # Klondike Solitaire, Windows XP style
        ├── index.html
        ├── style.css
        ├── favicon.png
        ├── js/solitaire.js
        └── img/<RANK>_<SUIT>.png   # RANK: A 2-9 0(=10) J Q K, SUIT: C D H S
```

## Run

```sh
docker run -d --name games -p 3012:8080 --restart unless-stopped ghcr.io/juldenereaz/games:latest
# or: docker compose up -d
# or a released version: ghcr.io/juldenereaz/games:v1.0.0 (see the GitHub releases and CHANGELOG.md)
```

Open http://localhost:3012 (the container listens on 8080 internally; pick any free host port). Put it behind your reverse proxy for your domain. All paths are relative, so it also
works under a sub-path such as `https://example.com/games/`. The health check is at `/healthz` (and the relay's at `/ws/healthz`).

Multiplayer needs WebSocket connections to `/ws`: if your reverse proxy sits in front, let it pass the upgrade
headers through (nginx: `proxy_http_version 1.1; proxy_set_header Upgrade $http_upgrade; proxy_set_header Connection "upgrade";`,
and a long `proxy_read_timeout`; Caddy and Traefik do it by default).

### Local development

```sh
npm install && npm install --prefix server     # dev tools (and the commit-msg hook), the relay's dependency
npm run dev                                    # serves the site and the relay: http://localhost:3012
npm test                                       # unit and relay tests
npx playwright install chromium                # once, then:
npm run test:e2e                               # browser tests (single player and multiplayer)
```

### Commits and releases

Commit messages look like `[feat] underpurr: nuzzle a friend's cat with Q` (types: `feat`, `fix`, `perf`,
`refactor`, `style`, `docs`, `test`, `build`, `ci`, `chore`, `revert`); a hook and CI check them. Every push
to `main` runs the tests and publishes `latest`. When it brings features or fixes, it is also released on its own:
version (feat → minor, fix → patch), changelog, tag, GitHub release and `vX.Y.Z` image. So: work on a branch,
open one pull request, merge it, done. Details in [CLAUDE.md](CLAUDE.md).

## Adding a game

1. Create `site/games/<name>/` with an `index.html` (plain static files, no build step).
2. Add an entry to `site/games.json` (`aspect` = width/height of the frame it is shown in on the homepage;
   `"fillPhone": true` gives it the whole screen on phones, so it then needs its own "exit" action).
   If the game has an "exit" action, have it call
   `window.parent.postMessage({ type: 'games:exit' }, location.origin)` when embedded.
3. Commit it as `[feat] <name>: add <Name>` and push to `main`. CI tests it and publishes the image to
   `ghcr.io/juldenereaz/games` (`latest` and `sha-<commit>`); and it is released as a new feature version.

## Solitaire

- Draw One / Draw Three, Standard / Vegas / no scoring, timed game, cumulative Vegas score (Game menu)
- Drag & drop, double-click to send a card to a foundation, right-click to send every possible card up
- `F2` / `Space` deals a new game, `Ctrl+Z` undoes the last move (one level, like the original)
- Standard scoring follows the classic rules, including the −2 every 10 s penalty and the 700000 / seconds win bonus
- The bouncing-card win animation

## Minesweeper

- Beginner (9×9, 10), Intermediate (16×16, 40), Expert (30×16, 99) and Custom fields
- First click is always safe; left-click opens, right-click flags (and `?` marks, toggleable)
- Both buttons or middle-click on a number opens its neighbours when enough flags are placed
- Touch: tap to open, long-press to flag, tap a number to open its neighbours
- Smiley / `F2` for a new game, best times per level with names (stored in the browser)

## Floor by Floor

A 2D pixel-art skyscraper builder. The title menu has Continue, New game, Load
(up to five towers) and Settings. Towers are saved in the browser, every few seconds and when you leave; nothing
happens in them while the game is closed. `?cash=1000000` starts a tower to try things out, which is not saved.

- Plan floors (up, or down as basements), stairs, elevators and rooms; builders carry out the queue. Every floor
  needs stairs down to the street before anyone comes, and people walk at most four floors without an elevator
- Hotel guests pay when they leave, offices by the day for each desk in use, cafés, shops and restaurants by the visit.
  Housekeeping makes the beds for less than outside cleaners
- Midnight takes wages, upkeep and loan payments. Click the money (or `E`) for graphs of the last days and months, the
  statement, and loans with daily interest; the credit limit grows with the building
- Three midnights in a row below zero is bankruptcy
- Drag or `WASD` to look around, wheel to zoom, `Space` to pause, `1` `2` `3` for speed, `F` for a new floor, `Esc` to cancel, or for
  the menu

## Underpurr

A 2D pixel-art survival sandbox where you play a cat.

- New world opens a "choose your cat" screen: six coats (ginger, grey tabby, black, white, tuxedo, Siamese)
  and a name; coats are defined in `js/palette.js` and the sprites are redrawn in the chosen coat
- Endless world (left/right) built in chunks from a seed: hills, ponds, caves, coal / copper / iron ore, trees.
  Wide biomes (`BIOMES` in `js/tuning.js`): forest; meadows of rolling fields full of tall grass and flowers; snowy
  hills with pines, falling snow and cold (the cat gets hungry faster out in the snow, a snowflake by the hearts:
  shelter underground or by a torch); marshes of shallow ponds edged with reeds. New worlds start in a forest or meadow
- Cat movement: walk → trot, run with `Shift`, a pounce onto the block under the cursor (hold `Space` to wind up, a tap
  is a small hop; a dotted path shows the leap and turns red until there is enough power), a little automatic
  hop onto 1-block ledges, `W` climbs: dirt/plank walls (limited stamina, pull-up at the top) and tree trunks;
  wall jumps, paddling in water with its head and back above the surface, or treading water when still (no jumping out:
  swim to the shore); a leap into water glides a short way and dives a little
  before floating up, with splashes and ripples (`js/particles.js`). Wet fur looks soaked, drips, and makes the cat slower
  and hungrier until it dries (a drop icon by the hearts); standing still the cat shakes it off, a torch dries it fast
- Left click is a paw swipe that catches mice, fish and birds up close; held on a block it digs.
  Right click places blocks or eats. Satchel and crafting (`E`):
  scratching post, kiln, claw gear (twig → stone → copper → iron) that digs harder blocks, torches, cat bed (respawn point)
- `Q` interacts: scratch a scratching post (claws dig 30% faster for a minute), sleep in your bed
  (heals faster, sets your respawn point, and at night time flies until morning). `G` drops an item
- Touch screens (`js/touch.js`), upright or sideways: a stick walks (past its ring: runs), climbs and dives; hold
  **Pounce** to wind up, drag to aim, let go to leap; **Paw** swipes, or digs where the stick points. Touch a block to dig
  it, or an open spot to place the selected block. Eat, Scratch, Sleep and Nuzzle buttons appear when they do something; a long
  press splits a stack in the satchel. The controls follow whatever was used last, touch or mouse
- Survival: 9 hearts, hunger, fall damage only above 10 blocks; hunt mice in caves and on the grass (crouching keeps
  them from noticing you), fish in ponds (pounce in from the shore, or swipe up close) and birds: sparrows (robins
  in the snow) peck on the ground, perch on tree tops and fly over, and take off as soon as they spot a cat in the
  open. Tall grass, flowers and reeds hide the cat: prey only notices it up close, so creep through them and pounce.
  A mouse or bird caught with a pounce earns a happy roll; eating (`F` or right click) is a short meal on the ground, head down, chomping
- Four parallax background layers (snowy mountains, two rows of hills, a forest line) in the same pixel-art style as the
  world: painted once per 128 px segment by `js/background.js` and cached, tinted for dusk and night
- Day/night cycle (3 minutes a day for now): dusk and dawn colours, stars and moon, dark nights where
  torches and the cat's own night sight light things up. `N` (or the pause menu) skips to night/day
- Shadows from the sun and the moon (`js/shadows.js`): long and slanted in the morning and evening,
  short at noon; trees, hills and overhangs shade what lies behind them, leaves let some light
  through, and torches light up the shade
- Saved in the browser (IndexedDB): only the blocks you changed, plus the cat and its satchel. Saves from before
  v2 (the biomes) are reset, since the land changed under them
- **Play with friends**: on the title screen or in the pause menu. *Host my world* gives a room code (`PURR-7K2Q`,
  with a Copy button and a badge at the top of the screen); friends choose *Join a friend* and paste it, picking a cat
  first if they don't have one. Up to 8 cats.
  The host's browser runs the world: block changes, time of day, mice, fish and birds, and items on the ground; each player
  moves their own cat and keeps their own satchel, hunger and hearts. Nights fly by only when every cat sleeps.
  The host's save remembers each friend's cat (satchel, position, bed) for next time; a guest's own world is never
  touched. `Q` next to a friend's cat nuzzles it (hearts, and +½ heart each). In multiplayer the world doesn't pause behind the menu. The game ends when the host closes it.
  No anti-cheat: it's for friends. Code: `js/net.js` (connection), `js/multiplayer.js` (sync), `server/relay.js`
- The whole look comes from one palette in `js/palette.js`; all sprites are drawn by `js/art.js` at start-up.
  Movement and survival numbers are all in `js/tuning.js`; `F3` shows a debug view

