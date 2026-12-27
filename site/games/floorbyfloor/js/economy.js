// The money: what rooms earn, what the building costs to run, loans, and the books of every day.
// All money goes through book(), so the books always add up to the cash.
//   state.money: { today, days, loans, nextLoan, red, cleaned, over }
//   day:  { day, sums: { kind: signed dollars }, cash }   (cash: at the end of that day)
//   loan: { id, type, amount, left, days }                (days: payments still to come)
import { WAGE, HOTEL, UPKEEP, LOANS, CREDIT, BANKRUPT_NIGHTS, HISTORY_DAYS, LIFT } from './tuning.js';
import { ITEMS } from './rooms.js';

// Every kind of entry in the books, in the order of the statement.
export const KINDS = {
  hotel: { name: 'Hotel', group: 'income' },
  office: { name: 'Offices', group: 'income' },
  retail: { name: 'Shops and food', group: 'income' },
  bonus: { name: 'City bonuses', group: 'income' },
  wages: { name: 'Builders', group: 'costs' },
  upkeep: { name: 'Upkeep', group: 'costs' },
  cleaning: { name: 'Outside cleaners', group: 'costs' },
  interest: { name: 'Interest and fees', group: 'costs' },
  build: { name: 'Construction', group: 'other' },
  loan: { name: 'Money borrowed', group: 'other' },
  repay: { name: 'Loans paid back', group: 'other' },
};

const sumOf = (sums, group) => Object.entries(sums).reduce((n, [k, v]) => (KINDS[k].group === group ? n + v : n), 0);
// income and costs of running the tower (both positive), the profit they leave, and the change in cash
export function totals(sums) {
  const income = sumOf(sums, 'income'), costs = -sumOf(sums, 'costs');
  return { income, costs, profit: income - costs, change: income - costs + sumOf(sums, 'other') };
}
export function addUp(days) {
  const sums = {};
  for (const d of days) for (const [k, v] of Object.entries(d.sums)) sums[k] = (sums[k] || 0) + v;
  return sums;
}
// The same days put together in groups of `size` (months), the last one still running.
export function grouped(days, size) {
  const out = [];
  for (const d of days) {
    const n = Math.floor((d.day - 1) / size);
    if (out.at(-1)?.n !== n) out.push({ n, list: [] });
    out.at(-1).list.push(d);
  }
  return out.map(({ n, list }) => ({ day: n + 1, sums: addUp(list), cash: list.at(-1).cash }));
}

// The same payment every day until a loan is paid off.
export function payment({ amount, rate, days }) { return Math.ceil((amount * rate) / (1 - (1 + rate) ** -days)); }

export class Economy {
  constructor(sim) { this.sim = sim; }
  static start() { return { today: { day: 1, sums: {} }, days: [], loans: [], nextLoan: 1, red: 0, cleaned: 0, over: false }; }
  get m() { return this.sim.state.money; }

  book(kind, amount) {
    if (!amount) return;
    const { sums } = this.m.today;
    this.sim.state.cash += amount;
    sums[kind] = (sums[kind] || 0) + amount;
  }
  // Every day so far, today included.
  history() { return [...this.m.days, { ...this.m.today, cash: this.sim.state.cash }]; }

  // ---- rooms ----

  // Someone reached their room ('in') or is done there ('out'): rooms are paid at one of the two.
  visit(room, when, person) {
    const def = ITEMS[room.type];
    if (def.payAt !== when) return;
    this.book(def.path, def.pay);
    this.sim.emit('income', { x: person.x, level: room.level, amount: def.pay });
    if (def.path === 'hotel') this.clean();
  }
  // A guest left. Housekeeping makes the bed when it still has time today, else a paid service does.
  clean() {
    const { tower, routes } = this.sim;
    const own = tower.items.filter((i) => i.built && i.type === 'housekeeping' && !routes.problem(i.level)).length;
    if (this.m.cleaned < own * HOTEL.bedsPerHousekeeping) this.m.cleaned++;
    else this.book('cleaning', -HOTEL.outsideCleaning);
  }

  // ---- what a day costs ----

  wages() { return this.sim.state.builders.length * WAGE; }
  upkeep() {
    const { tower, state } = this.sim;
    let n = state.cars.length * UPKEEP.car;
    for (const s of tower.sections) if (s.built) n += (s.x1 - s.x0) * UPKEEP.cell;
    for (const i of tower.items) if (i.built) n += ITEMS[i.type].cost * UPKEEP.item;
    return Math.round(n);
  }
  // What the next midnight will take.
  due() { return this.wages() + this.upkeep() + this.m.loans.reduce((n, l) => n + this.nextPayment(l).total, 0); }

  // ---- loans ----

  // What the finished building is worth to the bank.
  value() {
    const { tower, state, routes } = this.sim;
    routes.refresh();
    let n = Math.max(0, state.cars.length - routes.shafts.length) * LIFT.carCost;
    for (const s of tower.sections) if (s.built) n += tower.cost({ kind: 'section', ...s });
    for (const i of tower.items) if (i.built) n += ITEMS[i.type].cost;
    return n;
  }
  limit() { return Math.round((CREDIT.base + this.value() * CREDIT.share) / 1000) * 1000; }
  owed() { return this.m.loans.reduce((n, l) => n + l.left, 0); }
  fee(type) { return Math.round(LOANS[type].amount * CREDIT.fee); }
  loanProblem(type) {
    return this.owed() + LOANS[type].amount > this.limit() ? 'Over your credit limit' : null;
  }
  borrow(type) {
    if (this.m.over || this.loanProblem(type)) return false;
    const { amount, days } = LOANS[type];
    this.m.loans.push({ id: this.m.nextLoan++, type, amount, left: amount, days });
    this.book('loan', amount);
    this.book('interest', -this.fee(type));
    return true;
  }
  nextPayment(loan) {
    const o = LOANS[loan.type], interest = Math.round(loan.left * o.rate);
    const total = loan.days <= 1 ? loan.left + interest : Math.min(payment(o), loan.left + interest);
    return { total, interest };
  }
  // Pay the rest of a loan at once.
  repay(id) {
    const i = this.m.loans.findIndex((l) => l.id === id), loan = this.m.loans[i];
    if (!loan || this.m.over || this.sim.state.cash < loan.left) return false;
    this.book('repay', -loan.left);
    this.m.loans.splice(i, 1);
    return true;
  }

  // ---- midnight ----

  step() { if (this.sim.day !== this.m.today.day) this.closeDay(); }
  closeDay() {
    const { m, sim } = this;
    this.book('wages', -this.wages());
    this.book('upkeep', -this.upkeep());
    for (const l of m.loans) {
      const { total, interest } = this.nextPayment(l);
      this.book('interest', -interest);
      this.book('repay', interest - total);
      l.left -= total - interest; l.days--;
    }
    m.loans = m.loans.filter((l) => l.left > 0);
    const closed = { ...m.today, cash: sim.state.cash };
    m.days.push(closed);
    if (m.days.length > HISTORY_DAYS) m.days.shift();
    m.today = { day: sim.day, sums: {} };
    m.cleaned = 0;
    m.red = sim.state.cash < 0 ? m.red + 1 : 0;
    m.over = m.red >= BANKRUPT_NIGHTS;
    sim.emit(m.over ? 'bankrupt' : 'dayClosed', { day: closed.day, profit: totals(closed.sums).profit, nightsLeft: m.red ? BANKRUPT_NIGHTS - m.red : null });
  }
}
