import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, launch, player, hostGame, joinGame, sleep, until, flatGround } from './helpers.mjs';

let server, browser;
before(async () => { server = await startServer(); browser = await launch(); });
after(async () => { await browser?.close(); server?.stop(); });

const remotes = (p) => p.evaluate(() => [...underpurr.mp.remotes.values()].map((r) => ({ name: r.name, coat: r.coat, x: r.x, state: r.state })));

test('host a world, join it with the code, and play together', async () => {
  const host = await player(browser, server.url);
  const code = await hostGame(host);
  assert.match(code, /^PURR-[A-Z2-9]{4}$/);
  await flatGround(host, 8, 16);

  const guest = await player(browser, server.url);
  await joinGame(guest, code.slice(5).toLowerCase());       // lower case, no prefix: still works
  assert.equal(await guest.evaluate(() => underpurr.seed), await host.evaluate(() => underpurr.seed), 'same world');
  await until(host, () => underpurr.mp.players.size === 2);
  await until(guest, () => [...underpurr.mp.remotes.values()].some((r) => r.seen));
  assert.deepEqual((await remotes(guest)).map((r) => [r.name, r.coat]), [['Hosty', 'grey']]);

  // the guest walks: the host sees it move
  const before = (await remotes(host))[0].x;
  await guest.focus('#game');
  await guest.keyboard.down('KeyD'); await sleep(700); await guest.keyboard.up('KeyD');
  await until(host, (x0) => [...underpurr.mp.remotes.values()][0].x > x0 + 20, before);

  // blocks: a change on one side shows up on the other
  const dug = await guest.evaluate(() => { const tx = Math.floor(underpurr.cat.cx / 16) + 2, ty = Math.floor(underpurr.cat.cy / 16) + 1; underpurr.world.set(tx, ty, 0); return [tx, ty]; });
  await until(host, ([x, y]) => underpurr.world.get(x, y) === 0, dug);
  const placed = await host.evaluate(() => { const tx = Math.floor(underpurr.cat.cx / 16) - 2, ty = Math.floor(underpurr.cat.cy / 16) - 3; underpurr.world.set(tx, ty, 8); return [tx, ty]; });
  await until(guest, ([x, y]) => underpurr.world.get(x, y) === 8, placed);

  // the clock and the critters come from the host
  await sleep(500);
  const [hc, gc] = [await host.evaluate(() => underpurr.clock), await guest.evaluate(() => underpurr.clock)];
  assert.ok(Math.abs(hc - gc) < 0.002, `clocks agree (${hc} / ${gc})`);

  // nuzzle: the guest walks up to the host and presses Q; both cats nuzzle
  await until(host, () => underpurr.cat.onGround && underpurr.cat.state === 'move');
  const hp = await host.evaluate(() => ({ x: underpurr.cat.x, y: underpurr.cat.y }));
  await guest.evaluate((hp) => { const c = underpurr.cat; c.x = hp.x + 22; c.y = hp.y; c.vx = c.vy = 0; }, hp);
  await until(guest, () => document.getElementById('prompt').textContent === 'Q · Nuzzle');
  await guest.keyboard.press('KeyQ');
  await until(guest, () => underpurr.cat.state === 'nuzzle');
  await until(host, () => underpurr.cat.state === 'nuzzle');

  // an item dropped by the guest lands in the host's world, and the guest can pick it up again
  await host.evaluate(() => { underpurr.cat.x -= 400; });   // host out of the way
  await guest.evaluate(() => { underpurr.inv.add('fish', 1); underpurr.inv.sel = underpurr.inv.slots.findIndex((s) => s?.id === 'fish'); underpurr.drops.spawn('fish', 1, underpurr.cat.cx, underpurr.cat.y, Math.random, { vx: 0 }); underpurr.inv.remove('fish', 1); });
  await until(host, () => underpurr.drops.list.some((d) => d.id === 'fish'));
  await until(guest, () => underpurr.inv.count('fish') === 1, null, 8000);

  // the guest's cat is kept in the host's world: leave, come back, same satchel
  await guest.evaluate(() => { underpurr.inv.add('stick', 5); underpurr.mp.leave(); });
  await until(host, () => underpurr.mp.players.size === 1);
  assert.equal(await host.evaluate(() => Object.values(underpurr.guestSaves)[0].name), 'Guesty');
  await guest.reload();
  await guest.waitForFunction(() => window.underpurr?.world);
  await joinGame(guest, code);
  assert.equal(await guest.evaluate(() => underpurr.inv.count('stick')), 5, 'satchel restored');

  // the host closes: the guest is told, and goes back to their own world
  await host.close();
  await until(guest, () => !document.getElementById('dialog').hidden);
  assert.equal(await guest.textContent('#dialog-title'), 'The game is over');
  assert.deepEqual(host.errors, []);
  assert.deepEqual(guest.errors, []);
});

test('a wrong code is refused with a message', async () => {
  const p = await player(browser, server.url);
  await p.click('#btn-friends');
  await p.fill('#mp-code', 'PURR-ZZZZ');
  await p.click('#mp-join');
  await p.click('#btn-start');                                // pick a cat first (no save yet)
  await until(p, () => document.getElementById('dialog-title').textContent === 'Could not join' && !document.getElementById('dialog').hidden);
  assert.match(await p.textContent('#dialog-body'), /No game with that code/);
});
