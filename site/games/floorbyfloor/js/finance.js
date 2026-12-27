// The money window: graphs and the statement, loans, and the end when the money is gone.
import { KINDS, totals, addUp, grouped, payment } from './economy.js';
import { LOANS, CREDIT, MONTH, BANKRUPT_NIGHTS } from './tuning.js';
import { P } from './palette.js';
import { $, money, el, set } from './ui.js';

const RANGES = [
  { name: '7 days', days: 7 },
  { name: '30 days', days: MONTH },
  { name: '12 months', days: MONTH * 12, by: MONTH },
];
const short = (n) => (Math.abs(n) >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : Math.abs(n) >= 1000 ? `${+(n / 1000).toFixed(1)}k` : String(n));
const svg = (tag, attrs, text) => {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text !== undefined) e.textContent = text;
  return e;
};
// Round numbers for the axis, from below the lowest value to above the highest.
function ticks(lo, hi) {
  const raw = Math.max(hi - lo, 100) / 3, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].find((k) => k * p >= raw) * p;
  const out = [];
  for (let v = Math.floor(lo / step) * step; ; v += step) { out.push(v); if (v >= hi) return out; }
}

// A graph over time that keeps its hovered column while it is drawn again.
//   rows: [{ label, values: [n, …] }] · series: [{ name, color }] · kind: 'bars' or 'line'
class Chart {
  constructor(host, kind, series) {
    Object.assign(this, { host, kind, series, rows: [], hover: null });
    this.tip = el('div', 'chart-tip');
    host.addEventListener('pointermove', (e) => { this.hover = e.clientX - host.getBoundingClientRect().left; this.draw(); });
    host.addEventListener('pointerleave', () => { this.hover = null; this.draw(); });
  }
  show(rows) { this.rows = rows; this.draw(); }
  draw() {
    const { host, rows, series } = this, W = host.clientWidth, H = host.clientHeight;
    if (!W || !rows.length) return;
    const L = 44, R = 10, T = 8, B = 20, all = rows.flatMap((r) => r.values), marks = ticks(Math.min(0, ...all), Math.max(0, ...all));
    const lo = marks[0], hi = marks.at(-1), slot = (W - L - R) / rows.length;
    const X = (i) => L + (i + 0.5) * slot, Y = (v) => T + ((hi - v) / (hi - lo)) * (H - T - B);
    const g = svg('svg', { width: W, height: H, role: 'img', 'aria-label': host.dataset.label });
    for (const v of marks) {
      g.append(svg('line', { x1: L, x2: W - R, y1: Y(v), y2: Y(v), stroke: v === 0 ? P.ui3 : P.ui2 }));
      g.append(svg('text', { x: L - 6, y: Y(v) + 4, 'text-anchor': 'end' }, short(v)));
    }
    const every = Math.ceil(rows.length / Math.max(1, Math.floor((W - L - R) / 56)));
    rows.forEach((r, i) => { if ((rows.length - 1 - i) % every === 0) g.append(svg('text', { x: X(i), y: H - 5, 'text-anchor': 'middle' }, r.label)); });

    const at = this.hover === null || this.hover < L ? -1 : Math.min(rows.length - 1, Math.floor((this.hover - L) / slot));
    if (at >= 0) g.append(svg('rect', { x: X(at) - slot / 2, y: T, width: slot, height: H - T - B, fill: P.ui2, opacity: 0.6 }));
    if (this.kind === 'bars') {
      const w = Math.min(24, Math.max(2, (slot * 0.76 - 2) / series.length));
      rows.forEach((r, i) => r.values.forEach((v, k) => {
        const h = Y(0) - Y(v), q = Math.min(4, w / 2, h), x = X(i) + (k - series.length / 2) * (w + 2) + 1;
        if (h > 0) g.append(svg('path', { fill: series[k].color, d: `M${x} ${Y(0)}v${q - h}q0 ${-q} ${q} ${-q}h${w - 2 * q}q${q} 0 ${q} ${q}v${h - q}z` }));
      }));
    } else {
      const { color } = series[0], line = rows.map((r, i) => `${X(i)} ${Y(r.values[0])}`).join('L'), end = at >= 0 ? at : rows.length - 1;
      g.append(svg('path', { d: `M${X(0)} ${Y(0)}L${line}L${X(rows.length - 1)} ${Y(0)}z`, fill: color, opacity: 0.1 }));
      g.append(svg('path', { d: `M${line}`, fill: 'none', stroke: color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
      g.append(svg('circle', { cx: X(end), cy: Y(rows[end].values[0]), r: 4, fill: color, stroke: P.ui0, 'stroke-width': 2 }));
    }
    host.replaceChildren(g, this.tip);
    this.tip.hidden = at < 0;
    if (at < 0) return;
    this.tip.replaceChildren(el('span', 'dim', rows[at].title), ...rows[at].values.map((v, k) => {
      const row = el('div'), key = el('i');
      key.style.background = series[k].color;
      row.append(key, el('b', '', money(v)), el('span', 'dim', series[k].name));
      return row;
    }));
    this.tip.style.left = `${X(at) > W / 2 ? X(at) - slot / 2 - this.tip.offsetWidth - 4 : X(at) + slot / 2 + 4}px`;
  }
}

export class Finance {
  constructor(game) {
    this.game = game;
    this.range = RANGES[0];
    this.bars = new Chart($('chart-result'), 'bars', [{ name: 'Income', color: P.chartIn }, { name: 'Running costs', color: P.chartOut }]);
    this.line = new Chart($('chart-cash'), 'line', [{ name: 'Cash', color: P.chartIn }]);
    $('btn-money').onclick = () => this.toggle();
    $('money-close').onclick = () => this.toggle(false);
    for (const b of $('money-tabs').children) b.onclick = () => this.show(b.dataset.tab);
    for (const r of RANGES) {
      const b = el('button', '', r.name);
      b.onclick = () => { this.range = r; this.update(true); };
      $('ranges').append(b);
    }
    for (const [type, o] of Object.entries(LOANS)) this.offer(type, o);
    addEventListener('resize', () => this.update(true));
    this.show('overview');
  }
  reset() { this.loansKey = null; this.toggle(false); $('over').hidden = true; }
  get open() { return !$('money').hidden; }
  toggle(on = !this.open) { $('money').hidden = !on; this.update(true); }
  show(tab) {
    for (const b of $('money-tabs').children) b.classList.toggle('sel', b.dataset.tab === tab);
    for (const t of ['overview', 'loans']) $(`tab-${t}`).hidden = t !== tab;
    this.update(true);
  }

  // Called often: the numbers follow the running day, twice a second.
  update(now = false) {
    const t = performance.now();
    if (!this.open || (!now && t < this.nextAt)) return;
    this.nextAt = t + 500;
    if ($('tab-loans').hidden) this.overview(); else this.loans();
  }

  overview() {
    const eco = this.game.sim.economy, { range } = this, days = eco.history(), span = days.slice(-range.days);
    [...$('ranges').children].forEach((b, i) => b.classList.toggle('sel', RANGES[i] === range));
    const list = range.by ? grouped(days, range.by) : span, unit = range.by ? 'Month' : 'Day';
    const rows = (values) => list.map((d) => ({ label: `${unit[0]}${d.day}`, title: `${unit} ${d.day}${d === list.at(-1) ? ', so far' : ''}`, values: values(d) }));
    this.bars.show(rows((d) => { const s = totals(d.sums); return [s.income, s.costs]; }));
    this.line.show(rows((d) => [d.cash]));
    set($('due'), money(eco.due()));

    const cols = [days.at(-1).sums, days.at(-2)?.sums, addUp(span)], table = $('statement');
    const row = (name, values, cls) => {
      const tr = el('tr', cls);
      tr.append(el('th', '', name), ...values.map((v) => el('td', v < 0 ? 'neg' : '', v === undefined ? '–' : money(v))));
      return tr;
    };
    const group = (g) => Object.entries(KINDS).filter(([k, d]) => d.group === g && cols[2][k]).map(([k, d]) => row(d.name, cols.map((s) => s && (s[k] || 0))));
    const total = (name, key) => row(name, cols.map((s) => s && totals(s)[key]), 'total');
    const head = el('tr');
    head.append(el('th'), ...['Today', 'Yesterday', `Last ${range.name}`].map((s) => el('th', '', s)));
    table.replaceChildren(head, ...group('income'), ...group('costs'), total('Profit', 'profit'), ...group('other'), total('Change in cash', 'change'));
  }

  offer(type, o) {
    const e = el('li'), text = el('div', 'text'), btn = el('button', '', 'Borrow');
    const pay = payment(o);
    text.append(el('b', '', `${o.name}: ${money(o.amount)}`),
      el('span', 'dim', `${+(o.rate * 100).toFixed(1)}% interest a day. ${o.days} payments of ${money(pay)}, ${money(o.amount * CREDIT.fee)} fee`));
    btn.dataset.loan = type;
    btn.onclick = () => { if (this.game.sim.economy.borrow(type)) this.game.ui.toast(`${money(o.amount)} borrowed`); this.update(true); };
    e.append(text, btn);
    $('offers').append(e);
  }
  loans() {
    const { sim } = this.game, eco = sim.economy, { loans } = sim.state.money;
    set($('owed'), money(eco.owed())); set($('limit'), money(eco.limit()));
    for (const b of $('offers').querySelectorAll('button')) {
      const problem = eco.loanProblem(b.dataset.loan);
      b.disabled = !!problem; b.title = problem || '';
      set(b, problem ? 'Over your limit' : 'Borrow');
    }
    $('no-loans').hidden = loans.length > 0;
    // rows are only made again when something changed, so that their buttons can be clicked
    const key = JSON.stringify(loans.map((l) => [l.id, l.left, sim.state.cash >= l.left]));
    if (key === this.loansKey) return;
    this.loansKey = key;
    $('my-loans').replaceChildren(...loans.map((l) => {
      const e = el('li'), text = el('div', 'text'), bar = el('div', 'bar'), done = el('i'), btn = el('button', '', 'Pay it all back');
      const { total, interest } = eco.nextPayment(l);
      text.append(el('b', '', `${LOANS[l.type].name}: ${money(l.left)} left`),
        el('span', 'dim', `Next payment ${money(total)}, of which ${money(interest)} interest. ${l.days} to go`), bar);
      done.style.width = `${Math.round((1 - l.left / l.amount) * 100)}%`;
      bar.append(done);
      btn.disabled = sim.state.cash < l.left;
      btn.title = btn.disabled ? 'Not enough money' : '';
      btn.onclick = () => { eco.repay(l.id); this.update(true); };
      e.append(text, btn);
      return e;
    }));
  }

  gameOver() {
    const { sim } = this.game, top = sim.tower.top(true);
    this.toggle(false);
    $('over-text').textContent = `${BANKRUPT_NIGHTS} midnights in a row without money, and the bank takes the building. You kept it going for ${sim.day - 1} days and built ${top === 1 ? '1 floor' : `${top} floors`} above the ground.`;
    $('over').hidden = false;
  }
}
