# Games: notes for Claude (and anyone working here)

Browser games behind one game picker, served as static files by nginx, plus a small Node WebSocket
relay for Underpurr's multiplayer, all in one Docker image. See README.md for what each game does.

## Layout

- `site/`: everything nginx serves. `index.html` is the picker, `games.json` lists the games, and each game
  is plain static files in `site/games/<name>/` (no build step, ES modules).
- `site/games/underpurr/js/`: the cat survival sandbox. All numbers are in `tuning.js` and all colours
  in `palette.js`; sprites are drawn in code (`art.js`), the backdrop in `background.js`; multiplayer is
  `net.js` (connection) + `multiplayer.js` (sync); `touch.js` is the touch controls; `main.js` glues it together.
- `site/games/floorbyfloor/js/`: the skyscraper builder. `sim.js` owns the state and, with everything it imports
  (`tower.js`, `build.js`, `people.js`, `economy.js`, …), never touches the page, so it runs in Node for the tests;
  `render.js`, `ui.js` and `finance.js` only read it. Numbers are in `tuning.js` and `rooms.js`, colours in `palette.js`.
  Everything the game must remember is plain data in `sim.state`: `save.js` stores it as it is. When a change
  breaks older saves, bump its `SAVE_VERSION` and mark the commit as breaking.
  Money only moves through `economy.book()`, so the statement always adds up.
- `server/relay.js`: the multiplayer relay (rooms with a code; no game logic). `STATIC_DIR` makes it
  serve the site too, for local development.
- `tests/unit/`: Node tests of the game logic (`node --test`, no browser). `tests/e2e/`: browser tests
  with Playwright, the relay started on a free port. `server/test-relay.mjs`: relay tests.
- `scripts/`: the commit message check and the release script. `.github/workflows/`: CI, release, Docker.

## Commands

```sh
npm install                        # dev tools; also turns on the commit-msg hook (.githooks/)
npm install --prefix server        # the relay's one dependency (ws)
npm run dev                        # site + relay at http://localhost:3012
npm test                           # unit + relay tests (fast, run them before every commit)
npx playwright install chromium    # once, for the browser tests
npm run test:e2e                   # browser tests (single player, multiplayer)
```

Run `npm test` after any change; run `npm run test:e2e` too after changes to menus, multiplayer,
saving or anything the browser tests touch. Add or update tests with the change.

## Commits

Small commits, one change each: a feature, a fix, a refactor, tests for something, docs. Don't mix
a fix with an unrelated feature, and split big work into steps that each still work. The
`commit-msg` hook and CI check the format:

```
[type] scope: summary

Optional body: what changed and why, wrapped at ~80 columns.
```

- **type** (decides the next version):
  - `feat`: a new feature → minor version
  - `fix`: a bug fix → patch version
  - `perf`: faster or lighter → patch version
  - `refactor`, `style`, `docs`, `test`, `build` (Docker, dependencies), `ci` (workflows, scripts),
    `chore`, `revert`: no release of their own
  - `release`: only the release commit made by CI
  - `[feat!]` / `[fix!]`, or a `BREAKING CHANGE:` line in the body: a breaking change → major version
    (for example, old saves no longer load)
- **scope** (optional, lowercase): `underpurr`, `floorbyfloor`, `solitaire`, `minesweeper`, `home` (the picker),
  `relay`, `docker`, `ci`, `release`, …
- **summary**: lowercase start, imperative, no full stop, first line ≤ 80 characters. It goes into the
  changelog as written, so make it read well for players: "nuzzle a friend's cat with Q",
  "keep momentum when leaping into water".

Examples:

```
[feat] underpurr: nuzzle a friend's cat with Q
[fix] relay: drop sockets that stopped answering
[perf] underpurr: cache backdrop segments
[test] underpurr: cover the ledge step
[docs] explain the release flow
[ci] run the browser tests on pull requests
```

Pull requests can be merged any way. When one is squashed, the check and the release script read the
commit messages GitHub puts in the body, unless the title itself follows the format.

End commits made by Claude with the `Co-Authored-By:` line it is given.

## Releases

Versions are `vMAJOR.MINOR.PATCH`, worked out from the commit messages by `scripts/release.mjs`:

1. Work on a branch in small commits, then open one pull request to `main`. CI checks it.
2. Merging it releases it. On `main`, CI (`ci.yml`) runs the tests again and then, if there are
   `feat`/`fix`/`perf` commits since the last tag, commits `VERSION` and the new `CHANGELOG.md` section
   to `main` as `[release] vX.Y.Z`, tags it, creates the GitHub release and pushes the Docker image as
   `ghcr.io/juldenereaz/games:vX.Y.Z` (and `:X.Y`, `latest`). Without such commits only `latest` is pushed.

`main` gets that extra commit after each merge, so start the next branch from a fresh `git pull` of it.

Don't edit `VERSION` or tag by hand. `npm run release:plan` shows what the next release would be.

## Underpurr conventions

- Movement must feel like a cat. Tuning numbers live in `js/tuning.js`, never inline.
- Every colour comes from `js/palette.js`; sprites are drawn in code, no image files.
- Multiplayer: the host's browser runs the world (blocks, clock, critters, items); each player moves
  their own cat. New shared state needs a message in `multiplayer.js` (listed at the top of the file).
  A guest must never write its own IndexedDB save while connected.
- A save is the seed plus the player's edits, so a change to the world generator (`worldgen.js`,
  `BIOMES`) moves the land under old saves: bump `SAVE_VERSION` in `main.js` (older saves are then
  reset) and mark the commit as breaking (`[feat!]` with a `BREAKING CHANGE:` line).
- Keep `README.md` (features and controls) and the in-game Controls texts in `main.js` (`CONTROLS` and
  `TOUCH_CONTROLS`) in step with gameplay changes. Every action needs a way to do it by touch, and tips
  that name keys need a touch version (`hint`).
