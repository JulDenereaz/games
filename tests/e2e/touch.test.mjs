// Underpurr on an emulated phone, with real (multi-)touch events.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, launch, phone, chooseCat, sleep, until } from './helpers.mjs';

let server, browser;
before(async () => { server = await startServer(); browser = await launch(); });
after(async () => { await browser?.close(); server?.stop(); });

// Fingers by name: down / move / up, any number at once.
async function fingers(page) {
  const cdp = await page.context().newCDPSession(page);
  const at = new Map(), ids = new Map();
  const send = (type) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...at].map(([n, p]) => ({ ...p, id: ids.get(n) })) });
  return {
    async down(n, x, y) { ids.set(n, ids.size + 1); at.set(n, { x, y }); await send('touchStart'); },
    async move(n, x, y) { at.set(n, { x, y }); await send('touchMove'); },
    async up(n) { at.delete(n); await send('touchEnd'); },
  };
}
const middle = async (page, sel) => { const b = await page.locator(sel).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
const POUNCE = '[data-do=pounce]', PAW = '[data-do=paw]';

async function start(size) {
  const p = await phone(browser, server.url, size);
  await p.tap('#btn-new');
  await chooseCat(p, 'Biscuit', 4);
  await until(p, () => !document.querySelector('#touch').hidden);
  // a flat dirt path with nothing in the way, and nothing to catch
  await p.evaluate(() => {
    const g = underpurr, tx = Math.floor(g.cat.cx / 16), ty = Math.floor((g.cat.y + g.cat.h) / 16);
    for (let x = tx - 14; x <= tx + 14; x++) { for (let y = ty - 8; y < ty; y++) g.world.set(x, y, 0); for (let y = ty; y < ty + 3; y++) g.world.set(x, y, 2); }
    g.critters.list = []; g.critters.update = () => [];
  });
  await sleep(600);
  return p;
}
const cat = (p) => p.evaluate(() => ({ x: underpurr.cat.x, y: underpurr.cat.y, face: underpurr.cat.face, state: underpurr.cat.state }));
// screen position of the middle of a tile, given from the tile the cat stands in
const tile = (p, dx, dy) => p.evaluate(([dx, dy]) => {
  const g = underpurr, r = underpurrRenderer, tx = Math.floor(g.cat.cx / 16) + dx, ty = Math.floor(g.cat.cy / 16) + dy;
  return { tx, ty, x: ((tx * 16 + 8 - r.cam.x) * r.scale) / r.dpr, y: ((ty * 16 + 8 - r.cam.y) * r.scale) / r.dpr };
}, [dx, dy]);
const block = (p, t) => p.evaluate(({ tx, ty }) => underpurr.world.get(tx, ty), t);

test('walk and run with the stick, pounce with the other thumb', async () => {
  const p = await start(), f = await fingers(p);
  const [sx, sy] = await middle(p, '#stick');
  const a = await cat(p);
  await f.down('stick', sx + 35, sy);
  await sleep(500);
  assert.ok((await cat(p)).x > a.x + 15, 'walked right');
  await f.move('stick', sx - 75, sy);
  await until(p, () => underpurr.cat.face === -1 && underpurr.cat.vx < -140);        // faster than a trot: a run
  await f.up('stick');
  await until(p, () => Math.abs(underpurr.cat.vx) < 1);

  // hold Pounce, drag to the right (behind the cat), let go
  const b = await cat(p), [px, py] = await middle(p, POUNCE);
  await f.down('pounce', px, py);
  await until(p, () => underpurr.cat.state === 'charge');
  await f.move('pounce', px + 30, py - 40);
  await f.move('pounce', px + 35, py - 5);
  await sleep(600);
  await f.up('pounce');
  await until(p, () => underpurr.cat.pouncing);
  await until(p, () => underpurr.cat.onGround);
  assert.ok((await cat(p)).x > b.x + 8, 'leapt to where it was dragged');
  assert.deepEqual(p.errors, []);
});

test('dig with a finger or the paw, place a block with a tap', async () => {
  const p = await start(), f = await fingers(p);
  const t = await tile(p, 1, 1);
  await f.down('dig', t.x, t.y);
  await until(p, ({ tx, ty }) => underpurr.world.get(tx, ty) === 0, t);
  await f.up('dig');
  await until(p, () => underpurr.inv.count(2) > 0);                                  // picked up the dirt

  // tapping the hole puts it back (the dirt is in the first, selected slot)
  const hole = await tile(p, 1, 1);
  await f.down('place', hole.x, hole.y);
  await sleep(120);
  await f.up('place');
  await until(p, ({ tx, ty }) => underpurr.world.get(tx, ty) === 2, t);
  await sleep(300);
  assert.equal(await block(p, t), 2, 'the same touch does not dig it up again');

  // stick down + Paw: dig straight down
  const below = await tile(p, 0, 1);
  const [sx, sy] = await middle(p, '#stick'), [px, py] = await middle(p, PAW);
  await f.down('stick', sx, sy + 40);
  await f.down('paw', px, py);
  await until(p, ({ tx, ty }) => underpurr.world.get(tx, ty) === 0, below);
  await f.up('paw'); await f.up('stick');
  assert.deepEqual(p.errors, []);
});

test('the hotbar, eating, the satchel and the pause menu by touch', async () => {
  const p = await start(), f = await fingers(p);
  await p.evaluate(() => { const g = underpurr; g.inv.slots[2] = { id: 'mouse', n: 3 }; g.inv.slots[4] = { id: 6, n: 8 }; g.survival.hunger = 8; });
  const slot = await p.evaluate(() => {
    const r = underpurrRenderer, k = r.scale / r.dpr;
    return { x: (Math.floor((r.w - 180) / 2) + 2.5 * 20) * k, y: (r.h - 14) * k, size: 20 * k };
  });
  assert.ok(slot.size >= 26, `hotbar slots are ${slot.size.toFixed(0)} px`);
  await f.down('slot', slot.x, slot.y); await sleep(60); await f.up('slot');
  await until(p, () => underpurr.inv.sel === 2);
  await p.tap('#touch-eat');
  await until(p, () => underpurr.survival.hunger > 10);

  // satchel: tap to pick up and put down, long press to split, craft
  await p.tap('[data-do=inventory]');
  await sleep(200);
  assert.equal(await p.isVisible('#panel'), true, 'stays open');
  assert.equal(await p.isVisible('#touch'), false);
  await p.tap('#inv-hot .slot:nth-child(5)');
  await p.tap('#inv-main .slot:nth-child(1)');
  assert.deepEqual(await p.evaluate(() => [underpurr.inv.slots[4], underpurr.inv.slots[9]]), [null, { id: 6, n: 8 }]);
  const [x, y] = await middle(p, '#inv-main .slot:nth-child(1)');
  await f.down('split', x, y); await sleep(550); await f.up('split');
  assert.equal(await p.evaluate(() => underpurr.inv.slots[9].n), 4, 'split in half');
  await p.tap('#inv-main .slot:nth-child(2)');
  await p.tap('.recipe:not(.off)');
  assert.ok((await p.evaluate(() => underpurr.inv.count(6))) < 8, 'crafted from the logs');
  await p.tap('#btn-close');
  assert.equal(await p.isVisible('#panel'), false);

  await p.tap('[data-do=pause]');
  await p.waitForSelector('#menu:not([hidden])');
  await p.tap('[data-act=resume]');
  await until(p, () => !underpurr.paused && !document.querySelector('#touch').hidden);
  assert.deepEqual(p.errors, []);
});

test('a Scratch button appears next to a scratching post', async () => {
  const p = await start({ width: 390, height: 760 });
  assert.equal(await p.isVisible('#touch-use'), false);
  const t = await tile(p, 1, 0);
  await p.evaluate(({ tx, ty }) => underpurr.world.set(tx, ty, 13), t);
  await p.waitForSelector('#touch-use', { state: 'visible', timeout: 3000 });
  assert.equal(await p.textContent('#touch-use'), 'Scratch');
  await p.tap('#touch-use');
  await until(p, () => underpurr.cat.state === 'scratch');
  assert.deepEqual(p.errors, []);
});

test('everything fits on phones, upright and sideways', async () => {
  for (const [width, height] of [[390, 760], [360, 640], [844, 340], [667, 330]]) {
    const at = `${width}×${height}`;
    const p = await start({ width, height });
    const boxes = await p.evaluate(() => {
      const r = underpurrRenderer, k = r.scale / r.dpr, x = Math.floor((r.w - 180) / 2) * k;
      const box = (el) => { const b = el.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; };
      return { hotbar: [x, (r.h - 24) * k, x + 180 * k, (r.h - 4) * k], ring: box(document.querySelector('#ring')),
        ...Object.fromEntries([...document.querySelectorAll('#touch button:not([hidden])')].map((b) => [b.dataset.do, box(b)])) };
    });
    const list = Object.entries(boxes);
    for (const [n, [l, t, r, b]] of list) assert.ok(l >= 0 && t >= 0 && r <= width && b <= height, `${at}: ${n} is on the screen`);
    list.forEach(([n, a], i) => list.slice(i + 1).forEach(([m, b]) =>
      assert.ok(a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1], `${at}: ${n} and ${m} do not overlap`)));
    await p.tap('[data-do=inventory]');
    await p.waitForSelector('#inv-hot .slot', { state: 'visible' });      // it opens on the next frame
    const panel = await p.evaluate(() => { const b = document.querySelector('.panel-box'), i = document.querySelector('.inv'); return [b.scrollWidth - b.clientWidth, i.scrollWidth - i.clientWidth]; });
    assert.ok(panel.every((o) => o <= 0), `${at}: the satchel fits across (${panel})`);
    await p.context().close();
  }
});

test('from the game list a phone gets the game on the whole screen, with a way back', async () => {
  const p = await phone(browser, new URL('../../index.html#/underpurr', server.url).href, undefined, false);
  const frame = p.frameLocator('#frame iframe');
  await frame.locator('#btn-exit').waitFor();
  const { width, height } = p.viewportSize();
  assert.deepEqual(await p.locator('#frame').boundingBox(), { x: 0, y: 0, width, height });
  await frame.locator('#btn-exit').tap();
  await p.locator('#games .game').first().waitFor({ state: 'visible' });
  assert.deepEqual(p.errors, []);
});
