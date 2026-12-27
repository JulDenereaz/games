// Browser test helpers: the relay (which also serves the site) on a free port, and players.
// Locally Playwright needs a Chromium: `npx playwright install chromium` (or set PW_CHROMIUM
// to an existing chrome binary).
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

export async function startServer(game = 'underpurr') {
  const port = 20000 + Math.floor(Math.random() * 20000);
  const proc = spawn(process.execPath, ['server/relay.js'], { cwd: ROOT, env: { ...process.env, PORT: String(port), STATIC_DIR: 'site' }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((resolve, reject) => {
    proc.stdout.on('data', (d) => { if (String(d).includes('relay listening')) resolve(); });
    proc.on('exit', (c) => reject(new Error('relay exited with ' + c)));
  });
  return { url: `http://127.0.0.1:${port}/games/${game}/index.html`, stop: () => proc.kill() };
}

export const launch = () => chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined });
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// A player in their own browser context (own save, own player id). Page errors are collected.
export async function player(browser, url) {
  const ctx = await browser.newContext({ viewport: { width: 960, height: 600 } });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  await page.goto(url);
  await page.waitForFunction(() => window.underpurr?.world);
  return page;
}

// The same on a phone (touch screen, no mouse). game: false for a page that is not the game itself.
export async function phone(browser, url, viewport = { width: 844, height: 340 }, game = true) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 3, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  page.touch = true;
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  await page.goto(url);
  if (game) await page.waitForFunction(() => window.underpurr?.world);
  return page;
}

// From the title screen: pick a coat (1-6) and a name in the creator, then Start.
export async function chooseCat(page, name, coat = 1) {
  await page.waitForSelector('#creator:not([hidden])');
  await page.fill('#cat-name', name);
  const press = (sel) => (page.touch ? page.tap(sel) : page.click(sel));      // (a mouse click turns the touch controls off)
  await press(`#coats .coat:nth-child(${coat})`);
  await press('#btn-start');
}

// Worlds are random: a slope, a wall or a cave where the cat starts would get in the way of a test.
// Lays a flat dirt path around it (thick enough that nothing falls into a cave), with open air above.
export const flatGround = (page, left = 2, right = 10) => page.evaluate(([left, right]) => {
  const g = underpurr, tx = Math.floor(g.cat.cx / 16), ty = Math.floor((g.cat.y + g.cat.h) / 16);
  for (let x = tx - left; x <= tx + right; x++) {
    for (let y = ty - 6; y < ty; y++) g.world.set(x, y, 0);
    for (let y = ty; y < ty + 3; y++) g.world.set(x, y, 2);
  }
}, [left, right]);

export async function hostGame(page, name = 'Hosty') {
  await page.click('#btn-friends');
  await page.click('#mp-host');
  await chooseCat(page, name, 2);
  await page.waitForSelector('#mp-copy');
  const code = await page.textContent('.mp .code');
  await page.click('#dialog-buttons button:last-child');      // Close
  return code;
}

export async function joinGame(page, code, name = 'Guesty') {
  await page.click('#btn-friends');
  await page.fill('#mp-code', code);
  await page.click('#mp-join');
  await chooseCat(page, name, 3);
  await page.waitForFunction(() => window.underpurr.mp.isGuest, null, { timeout: 10000 });
}

// Wait until fn() (run in the page) returns something truthy.
export const until = (page, fn, arg, timeout = 5000) => page.waitForFunction(fn, arg, { timeout, polling: 50 });
