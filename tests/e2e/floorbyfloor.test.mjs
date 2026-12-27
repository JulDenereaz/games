import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, launch, until } from './helpers.mjs';

let server, browser;
before(async () => { server = await startServer('floorbyfloor'); browser = await launch(); });
after(async () => { await browser?.close(); server?.stop(); });

async function open(query = '') {
  const page = await (await browser.newContext({ viewport: { width: 1200, height: 760 } })).newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  await page.goto(server.url + query);
  await page.waitForFunction(() => window.floorbyfloor?.renderer.cam);
  return page;
}
// Where a cell of a level is on the screen now.
const spot = (p, cell, level) => p.evaluate(([c, l]) => floorbyfloor.renderer.toScreen((c + 0.5) * 16, -(l + 0.5) * 40), [cell, level]);
const settled = (p) => until(p, () => floorbyfloor.renderer.targetY === null);
async function drag(p, a, b) {
  await settled(p);
  await p.waitForTimeout(50);
  const s = await spot(p, ...a), e = await spot(p, ...b);
  await p.mouse.move(s.x, s.y); await p.mouse.down();
  await p.mouse.move(e.x, e.y, { steps: 4 }); await p.mouse.up();
}

test('stack floors with clicks, fill them, and watch the builders finish', async () => {
  const p = await open('?cash=200000');
  await p.keyboard.press('Space');                       // plan while paused
  await p.click('[data-tool=floor]');
  await drag(p, [20, 1], [20, 1]);                       // a click: the full width
  await drag(p, [14, 2], [23, 2]);                       // a drag: its own width
  await p.evaluate(() => { floorbyfloor.renderer.y = -20; });
  await drag(p, [20, -1], [20, -1]);
  await p.click('[data-tool=elevator]');
  await drag(p, [15, -1], [15, 2]);
  await p.click('[data-tool=stairs]');
  await drag(p, [18, 1], [18, 1]);
  const plan = await p.evaluate(() => ({ sections: floorbyfloor.sim.tower.sections.map((s) => [s.level, s.x0, s.x1]), items: floorbyfloor.sim.tower.items.map((i) => [i.type, i.level]) }));
  assert.deepEqual(plan.sections, [[0, 12, 28], [1, 12, 28], [2, 14, 24], [-1, 12, 28]]);
  assert.deepEqual(plan.items, [['entrance', 0], ['elevator', -1], ['elevator', 0], ['elevator', 1], ['elevator', 2], ['stairs', 1]]);
  await until(p, () => document.querySelectorAll('#jobs li').length === 8);

  await p.click('#jobs li:last-child button[title=Cancel]');
  await until(p, () => document.querySelectorAll('#jobs li').length === 7);
  await p.click('#speeds [data-speed="4"]');
  await until(p, () => floorbyfloor.sim.tower.sections[1].built, null, 20000);
  await p.evaluate(() => { for (let i = 0; i < 30 * 200; i++) floorbyfloor.sim.step(1 / 30); });
  await until(p, () => document.querySelector('#queue').hidden);
  assert.deepEqual(p.errors, []);
});

test('people come in, ride the elevator to their room, and a second car can be added', async () => {
  const p = await open('?cash=200000');
  await p.evaluate(() => {
    const t = floorbyfloor.sim.tower, item = (type, level, x) => t.add({ kind: 'item', type, level, x }, true);
    for (let l = 1; l <= 6; l++) t.add({ kind: 'section', level: l, x0: 12, x1: 28 }, true);
    for (let l = 0; l <= 6; l++) { item('elevator', l, 15); if (l < 6) item('stairs', l, 12); if (l) item('officeL', l, 18); }
  });
  await p.click('#speeds [data-speed="4"]');
  await until(p, () => floorbyfloor.sim.state.people.some((q) => q.state === 'ride'), null, 15000);
  await p.click('[data-tool=car]');
  await drag(p, [15, 1], [15, 1]);
  assert.equal(await p.evaluate(() => floorbyfloor.sim.state.cars.length), 2);
  await until(p, () => floorbyfloor.sim.state.people.some((q) => q.state === 'inside'), null, 15000);
  assert.ok(+(await p.textContent('#people')) > 0);
  assert.deepEqual(p.errors, []);
});

test('the money window: graphs, statement, borrowing and paying back', async () => {
  const p = await open();
  await p.keyboard.press('Space');
  await p.evaluate(() => { floorbyfloor.sim.tower.add({ kind: 'item', type: 'cafe', level: 0, x: 23 }, true); for (let i = 0; i < 30 * 240 * 3; i++) floorbyfloor.sim.step(1 / 30); });
  await p.click('#btn-money');
  await until(p, () => document.querySelectorAll('#chart-result path').length >= 6);
  assert.match(await p.textContent('#statement'), /Shops and food\$/);
  await p.hover('#chart-cash');
  assert.match(await p.textContent('#chart-cash .chart-tip'), /Day \d.*\$/);
  await p.click('#ranges button:nth-child(3)');
  await until(p, () => document.querySelector('#chart-cash').textContent.includes('M1'));

  await p.click('[data-tab=loans]');
  assert.ok(await p.isDisabled('[data-loan=large]'));
  await p.click('[data-loan=small]');
  await until(p, () => document.querySelector('#owed').textContent === '$20,000');
  await p.click('#my-loans button');
  await until(p, () => document.querySelector('#owed').textContent === '$0' && !document.querySelector('#my-loans li'));
  await p.keyboard.press('Escape');
  assert.ok(await p.isHidden('#money'));
  assert.deepEqual(p.errors, []);
});

test('bankruptcy ends the game, and a new tower can be started', async () => {
  const p = await open('?cash=1');
  await p.evaluate(() => { for (let i = 0; i < 30 * 240 * 3; i++) floorbyfloor.sim.step(1 / 30); });
  await p.waitForSelector('#over:not([hidden])');
  await p.click('#btn-again');
  await p.waitForFunction(() => window.floorbyfloor?.sim.day === 1 && document.querySelector('#over').hidden);
  assert.deepEqual(p.errors, []);
});

test('the tower is there again after a reload, until a new one is started', async () => {
  const p = await open();
  await p.evaluate(() => { const g = floorbyfloor; g.sim.place({ kind: 'section', level: 1, x0: 12, x1: 28 }); g.sim.economy.borrow('small'); for (let i = 0; i < 30 * 240; i++) g.sim.step(1 / 30); });
  const seed = await p.evaluate(() => floorbyfloor.sim.state.seed);
  const reload = async (act) => { await act(); await p.waitForFunction(() => window.floorbyfloor?.renderer.cam); };
  await reload(() => p.reload());
  assert.deepEqual(await p.evaluate(() => { const s = floorbyfloor.sim; return [s.state.seed, s.day, s.tower.top(true), s.state.money.loans.length]; }), [seed, 2, 1, 1]);

  // a trial with ?cash neither shows nor touches the saved tower
  await p.goto(server.url + '?cash=500');
  await p.waitForFunction(() => window.floorbyfloor?.renderer.cam);
  assert.equal(await p.evaluate(() => floorbyfloor.sim.tower.top()), 0);
  await p.goto(server.url);
  await p.waitForFunction(() => window.floorbyfloor?.renderer.cam);
  assert.equal(await p.evaluate(() => floorbyfloor.sim.state.seed), seed);

  await p.click('#btn-new');
  await p.click('#btn-keep');
  assert.ok(await p.isHidden('#fresh'));
  await p.click('#btn-new');
  await Promise.all([p.waitForEvent('load'), p.click('#btn-fresh')]);
  await p.waitForFunction(() => window.floorbyfloor?.renderer.cam);
  assert.deepEqual(await p.evaluate(() => [floorbyfloor.sim.day, floorbyfloor.sim.tower.top()]), [1, 0]);
  assert.deepEqual(p.errors, []);
});

test('leaving for the game list saves too', async () => {
  const page = await (await browser.newContext({ viewport: { width: 1200, height: 800 } })).newPage();
  const list = server.url.replace(/games\/floorbyfloor.*/, '');
  const game = async () => {
    await page.waitForFunction(() => document.querySelector('iframe')?.contentWindow.floorbyfloor?.renderer.cam);
    return page.frames().find((f) => f.parentFrame());
  };
  await page.goto(`${list}#/floorbyfloor`);
  await (await game()).evaluate(() => floorbyfloor.sim.place({ kind: 'section', level: 1, x0: 12, x1: 28 }));
  await page.evaluate(() => { location.hash = '#/'; });
  await page.waitForFunction(() => !document.querySelector('iframe'));
  await page.evaluate(() => { location.hash = '#/floorbyfloor'; });
  assert.equal(await (await game()).evaluate(() => floorbyfloor.sim.tower.top()), 1);
});
