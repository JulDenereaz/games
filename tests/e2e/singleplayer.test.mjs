import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, launch, player, chooseCat, sleep, until } from './helpers.mjs';

let server, browser;
before(async () => { server = await startServer(); browser = await launch(); });
after(async () => { await browser?.close(); server?.stop(); });

test('a new world: choose a cat, walk, dig, and find it again after a reload', async () => {
  const p = await player(browser, server.url);
  await p.click('#btn-new');
  await chooseCat(p, 'Biscuit', 4);
  await until(p, () => !window.underpurr.paused);
  assert.equal(await p.evaluate(() => underpurr.catName), 'Biscuit');
  assert.equal(await p.evaluate(() => underpurr.coat), 'white');

  // walk right for a moment (on a flat path cleared for it, thick enough that the dug dirt can't fall into a cave)
  await p.evaluate(() => {
    const g = underpurr, tx = Math.floor(g.cat.cx / 16), ty = Math.floor((g.cat.y + g.cat.h) / 16);
    for (let x = tx - 1; x <= tx + 8; x++) { for (let y = ty - 3; y < ty; y++) g.world.set(x, y, 0); for (let y = ty; y < ty + 3; y++) g.world.set(x, y, 2); }
  });
  const x0 = await p.evaluate(() => underpurr.cat.x);
  await p.focus('#game');
  await p.keyboard.down('KeyD'); await sleep(800); await p.keyboard.up('KeyD');
  assert.ok((await p.evaluate(() => underpurr.cat.x)) > x0 + 20, 'the cat moved right');

  // dig the block just in front of the cat's feet by holding the mouse on it (re-aiming while
  // the camera settles after the walk)
  const t = await p.evaluate(() => {
    const g = underpurr, tx = Math.floor(g.cat.cx / 16) + 1, ty = Math.floor((g.cat.y + g.cat.h) / 16);
    g.world.set(tx, ty, 2);                                   // make sure it is plain dirt
    return { tx, ty };
  });
  const screen = () => p.evaluate(({ tx, ty }) => { const r = underpurrRenderer; return { x: ((tx * 16 + 8 - r.cam.x) * r.scale) / r.dpr, y: ((ty * 16 + 8 - r.cam.y) * r.scale) / r.dpr }; }, t);
  let s = await screen();
  await p.mouse.move(s.x, s.y);
  await p.mouse.down();
  for (let i = 0; i < 40 && (await p.evaluate(({ tx, ty }) => underpurr.world.get(tx, ty), t)) !== 0; i++) {
    await sleep(150);
    s = await screen();
    await p.mouse.move(s.x, s.y);
  }
  await p.mouse.up();
  assert.equal(await p.evaluate(({ tx, ty }) => underpurr.world.get(tx, ty), t), 0, 'the block was dug');
  await until(p, () => underpurr.inv.count(2) > 0);          // the dirt flew into the satchel

  // save (pause menu), reload: Continue brings the same world back
  const seed = await p.evaluate(() => underpurr.seed);
  await p.keyboard.press('Escape');
  await sleep(300);
  await p.reload();
  await p.waitForFunction(() => window.underpurr?.world);
  assert.equal(await p.isVisible('#btn-continue'), true);
  assert.equal(await p.evaluate(() => underpurr.seed), seed);
  assert.equal(await p.evaluate(({ tx, ty }) => underpurr.world.get(tx, ty), t), 0, 'the dug block is still gone');
  assert.deepEqual(p.errors, []);
});

test('the backdrop is drawn (mountains, hills and forest above the sky)', async () => {
  const p = await player(browser, server.url);
  await p.click('#btn-new');
  await chooseCat(p, 'Miso', 1);
  await sleep(300);
  const filled = await p.evaluate(() => {
    const c = underpurrRenderer.bgC, d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++;
    return n / (c.width * c.height);
  });
  assert.ok(filled > 0.3, `backdrop covers ${(filled * 100).toFixed(0)} % of the screen`);
  assert.deepEqual(p.errors, []);
});
