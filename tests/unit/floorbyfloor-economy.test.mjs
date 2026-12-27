import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Sim } from '../../site/games/floorbyfloor/js/sim.js';
import { totals, addUp, grouped, payment } from '../../site/games/floorbyfloor/js/economy.js';
import { WAGE, HOTEL, LOANS, CREDIT, BANKRUPT_NIGHTS, DAY_LENGTH, START } from '../../site/games/floorbyfloor/js/tuning.js';

const floor = (level, x0 = 12, x1 = 28) => ({ kind: 'section', level, x0, x1 });
const item = (type, level, x) => ({ kind: 'item', type, level, x });
// A finished tower of `top` floors with stairs, an elevator and these rooms.
function tower(top, items, cash = START.cash) {
  const s = new Sim({ cash });
  for (let l = 1; l <= top; l++) s.tower.add(floor(l), true);
  for (let l = 0; l <= top; l++) { if (l < top) s.tower.add(item('stairs', l, 12), true); s.tower.add(item('elevator', l, 15), true); }
  for (const i of items) s.tower.add(item(...i), true);
  return s;
}
const days = (s, n) => { for (let i = 0; i < n * DAY_LENGTH * 30 && !s.over; i++) { s.step(1 / 30); s.events.length = 0; } };
const midnight = (s) => { const d = s.day; while (s.day === d) s.step(1 / 30); };
const balanced = (s, start) => assert.equal(Math.round(s.state.cash), start + s.economy.history().reduce((n, d) => n + totals(d.sums).change, 0));

test('each kind of room earns its own way', () => {
  const s = tower(3, [['officeL', 1, 18], ['double', 2, 18], ['cafe', 0, 23]]);
  days(s, 2);
  const sums = addUp(s.economy.history());
  assert.ok(sums.hotel > 0 && sums.office > 0 && sums.retail > 0, JSON.stringify(sums));
  assert.ok(sums.cleaning < 0);
  balanced(s, START.cash);
});

test('housekeeping makes the beds, until it has no time left', () => {
  const s = tower(1, [['housekeeping', 1, 18]]);
  for (let i = 0; i < HOTEL.bedsPerHousekeeping; i++) s.economy.clean();
  assert.equal(s.state.cash, START.cash);
  s.economy.clean();
  assert.equal(s.state.cash, START.cash - HOTEL.outsideCleaning);
});

test('midnight takes wages and upkeep, and starts a new day in the books', () => {
  const s = new Sim(), due = s.economy.due();
  assert.equal(s.economy.wages(), 2 * WAGE);
  midnight(s);
  assert.equal(s.state.cash, START.cash - due);
  assert.deepEqual(s.state.money.days.map((d) => [d.day, d.cash]), [[1, START.cash - due]]);
  assert.deepEqual(s.state.money.today, { day: 2, sums: {} });
  assert.ok(s.dismiss());
  assert.equal(s.economy.wages(), WAGE);
  assert.equal(s.dismiss(), false, 'one always stays');
});

test('building and cancelling are in the books, but not in the profit', () => {
  const s = new Sim(), f = s.place(floor(1));
  s.place(item('cafe', 0, 23)); s.cancel(f.id);
  const t = totals(s.state.money.today.sums);
  assert.deepEqual([t.profit, t.change], [0, -6500]);
  balanced(s, START.cash);
});

test('a loan is paid off in equal parts with interest, and then gone', () => {
  const s = new Sim({ cash: 1e6 }), o = LOANS.small;
  assert.ok(s.economy.borrow('small'));
  assert.equal(s.state.cash, 1e6 + o.amount * (1 - CREDIT.fee));
  assert.equal(s.economy.due(), s.economy.wages() + s.economy.upkeep() + payment(o));
  for (let i = 0; i < o.days; i++) { assert.equal(s.state.money.loans.length, 1); midnight(s); }
  assert.equal(s.economy.owed(), 0);
  const sums = addUp(s.economy.history());
  assert.equal(sums.repay, -o.amount);
  assert.ok(-sums.interest > o.amount * CREDIT.fee + o.amount * o.rate);
  balanced(s, 1e6);
});

test('a loan can be paid back early, with the money at hand', () => {
  const s = new Sim({ cash: 0 });
  s.economy.borrow('small');
  const [loan] = s.state.money.loans;
  assert.equal(s.economy.repay(loan.id), false, 'the fee is missing');
  s.economy.book('bonus', 1000);
  assert.ok(s.economy.repay(loan.id));
  assert.equal(s.state.cash, 1000 - s.economy.fee('small'));
});

test('the bank lends more to a bigger building, up to a limit', () => {
  const s = new Sim();
  assert.match(s.economy.loanProblem('large'), /limit/);
  while (s.economy.borrow('small'));
  assert.ok(s.economy.owed() <= s.economy.limit());
  assert.equal(tower(30, []).economy.loanProblem('large'), null);
});

test('three midnights in a row below zero is bankruptcy, and everything stops', () => {
  const s = new Sim({ cash: 0 });
  midnight(s);
  assert.equal(s.state.money.red, 1);
  s.economy.book('bonus', 5000);
  midnight(s);
  assert.equal(s.state.money.red, 0, 'back above zero: the count starts again');
  s.economy.book('bonus', -5000);
  for (let i = 0; i < BANKRUPT_NIGHTS; i++) midnight(s);
  assert.ok(s.over && s.events.some((e) => e.type === 'bankrupt'));
  const { time } = s.state;
  s.advance(5);
  assert.equal(s.state.time, time);
});

test('days add up to months', () => {
  const list = Array.from({ length: 65 }, (_, i) => ({ day: i + 1, sums: { office: 10, wages: -4 }, cash: i }));
  assert.deepEqual(grouped(list, 30).map((m) => [m.day, m.sums.office, m.cash]), [[1, 300, 29], [2, 300, 59], [3, 50, 64]]);
});

test('balance: a sensible tower pays for itself in days, an idle one slowly loses', () => {
  const s = new Sim();
  for (const l of [1, 2, 3]) s.place(floor(l));
  for (const l of [0, 1, 2]) s.place(item('stairs', l, 12));
  s.place(item('cafe', 0, 23));
  s.place(item('officeS', 1, 18)); s.place(item('officeS', 2, 18)); s.place(item('double', 3, 18));
  const spent = START.cash - s.state.cash;
  days(s, 7);
  const week = totals(addUp(s.economy.history())).profit;
  assert.ok(week > spent * 0.5 && week < spent * 2, `${week} from ${spent}`);
  const idle = new Sim();
  days(idle, 3);
  assert.ok(idle.state.cash < START.cash && idle.state.cash > START.cash * 0.9);
});
