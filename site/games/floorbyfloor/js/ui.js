// The panels around the picture: money and time, the build menu, the queue, messages.
import { ITEMS, PATHS } from './rooms.js';
import { BUILD, METRES, LIFT, WAGE } from './tuning.js';
import { iconURL } from './art.js';
import { entityName } from './sim.js';

export const $ = (id) => document.getElementById(id);
export const money = (n) => (n < 0 ? '-$' : '$') + Math.abs(Math.round(n)).toLocaleString('en-US');
export const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
export const set = (e, text) => { if (e.textContent !== text) e.textContent = text; };

const TOOLS = {
  floor: { name: 'Floor', path: 'structure', price: 'from $220 a cell', text: 'Click above the tower for a full floor, or drag its width. Below ground digs a basement; beside a floor widens it. Right-drag to look around.' },
  remove: { name: 'Remove', path: 'structure', price: 'free', text: 'Clears a finished room, or cancels a blueprint.' },
};
TOOLS.car = { name: 'Extra car', path: 'structure', price: money(LIFT.carCost), text: `Click a finished elevator to add a car, up to ${LIFT.maxCars} in a shaft. More cars, shorter queues.` };
// What a room earns, for its description.
const PAYS = { hotel: 'a night for each guest', office: 'a day for each desk in use', retail: 'a visit' };
const toolInfo = (id) => {
  if (TOOLS[id]) return TOOLS[id];
  const d = ITEMS[id];
  return { ...d, price: money(d.cost), text: d.pay ? `${d.text} Earns ${money(d.pay)} ${PAYS[d.path]}.` : d.text };
};

export class UI {
  constructor(game) {
    this.game = game;
    this.rows = new Map();
    this.buildMenu();
    $('btn-hire').title = `Hire a builder (${money(BUILD.hire)}, then ${money(WAGE)} a day)`;
    $('btn-dismiss').title = `Let a builder go, to save ${money(WAGE)} a day`;
    $('btn-dismiss').onclick = () => { if (!game.sim.dismiss()) this.toast('Someone has to do the work'); };
    $('btn-hire').onclick = () => { if (!game.sim.hire()) this.toast(game.sim.state.cash < BUILD.hire ? 'Not enough money' : 'The crew is complete'); };
    for (const b of $('speeds').children) b.onclick = () => game.setSpeed(+b.dataset.speed);
    // buttons must not keep the focus, or Space would press them again
    document.addEventListener('click', (e) => e.target.closest?.('button')?.blur());
  }

  buildMenu() {
    const tabs = $('tabs'), cards = $('cards');
    const ids = ['floor', ...Object.keys(ITEMS).filter((k) => !ITEMS[k].fixed), 'car', 'remove'];
    const show = (path) => {
      for (const t of tabs.children) t.classList.toggle('sel', t.dataset.path === path);
      for (const c of cards.children) c.hidden = c.dataset.path !== path;
    };
    for (const p of PATHS) {
      const b = el('button', '', p.name);
      b.dataset.path = p.id; b.onclick = () => show(p.id);
      tabs.append(b);
    }
    for (const id of ids) {
      const info = toolInfo(id), b = el('button', 'card'), img = el('img');
      b.dataset.path = info.path; b.dataset.tool = id; b.title = info.text;
      img.src = iconURL(id); img.alt = '';
      b.append(img, el('span', 'name', info.name), el('span', 'dim', info.price));
      b.onclick = () => this.game.setTool(this.game.tool === id ? null : id);
      cards.append(b);
    }
    show('structure');
  }

  showTool(id) {
    for (const c of $('cards').children) c.classList.toggle('sel', c.dataset.tool === id);
    $('hint').textContent = id ? toolInfo(id).text : 'Pick something to build. Drag to look around, scroll to zoom.';
  }
  showSpeed(speed) { for (const b of $('speeds').children) b.classList.toggle('sel', +b.dataset.speed === speed); }

  update(sim, fx) {
    const s = sim.state, h = Math.floor(sim.hour), m = Math.floor(((sim.hour % 1) * 60) / 10) * 10;
    set($('cash'), money(s.cash));
    $('cash').classList.toggle('neg', s.cash < 0);
    set($('clock'), `Day ${sim.day}, ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
    set($('height'), `${Math.round(fx.shown * METRES)} m`);
    set($('people'), String(s.people.length));
    set($('builders'), `${s.builders.length}`);
    this.updateQueue(sim);
  }

  // Another tower: forget the rows of the last one.
  reset() { this.rows.clear(); $('jobs').replaceChildren(); }

  // One row per job, kept between updates so that buttons can be clicked.
  updateQueue(sim) {
    const { jobs } = sim.state, list = $('jobs');
    $('queue').hidden = !jobs.length;
    set($('queue-count'), String(jobs.length));
    const live = new Set(jobs.map((j) => j.id));
    for (const [id, row] of this.rows) if (!live.has(id)) {
      row.e.remove(); this.rows.delete(id);
      if (this.game.hoverJob === id) this.game.hoverJob = null;
    }
    jobs.forEach((job, i) => {
      let row = this.rows.get(job.id);
      if (!row) this.rows.set(job.id, (row = this.jobRow(sim, job)));
      if (list.children[i] !== row.e) list.insertBefore(row.e, list.children[i] || null);
      set(row.status, sim.site.status(job));
      row.bar.style.width = `${Math.round(sim.site.progress(job) * 100)}%`;
    });
  }
  jobRow(sim, job) {
    const e = el('li'), status = el('span', 'dim'), bar = el('i'), track = el('div', 'bar'), text = el('div', 'text');
    text.append(el('b', '', entityName(sim.tower.find(job.id))), status, track);
    track.append(bar);
    const btn = (label, title, fn) => { const b = el('button', '', label); b.title = title; b.setAttribute('aria-label', title); b.onclick = fn; return b; };
    const at = () => sim.state.jobs.findIndex((j) => j.id === job.id);
    e.append(text,
      btn('⤒', 'Do this first', () => sim.site.move(job.id, 0)),
      btn('▲', 'Earlier', () => sim.site.move(job.id, at() - 1)),
      btn('▼', 'Later', () => sim.site.move(job.id, at() + 1)),
      btn('✕', 'Cancel', () => this.game.cancel(job.id)));
    e.onpointerenter = () => { this.game.hoverJob = job.id; };
    e.onpointerleave = () => { this.game.hoverJob = null; };
    return { e, status, bar };
  }

  // The label next to the pointer: a price, or why not.
  tip(text, x, y, bad) {
    const t = $('tip');
    t.hidden = !text;
    if (!text) return;
    set(t, text);
    t.classList.toggle('bad', !!bad);
    t.style.transform = `translate(${Math.min(x + 16, innerWidth - t.offsetWidth - 6)}px, ${Math.max(6, y - 34)}px)`;
  }
  toast(text) {
    const t = $('toast');
    t.textContent = text; t.classList.add('on');
    clearTimeout(this.toastT);
    this.toastT = setTimeout(() => t.classList.remove('on'), 2600);
  }
}
