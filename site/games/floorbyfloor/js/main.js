// Glue: the loop, the chosen tool and what it would build, and the player's actions.
import { applyCssVars } from './palette.js';
import { CELL, FLOOR_H, START, LIFT, SAVE_EVERY } from './tuning.js';
import { ITEMS } from './rooms.js';
import { Sim, aimSection } from './sim.js';
import { buildArt } from './art.js';
import { Renderer } from './render.js';
import { Effects } from './effects.js';
import { UI, $, money } from './ui.js';
import { loadSave, writeSave, clearSave } from './save.js';
import { Finance } from './finance.js';
import { Input } from './input.js';

applyCssVars();
buildArt();

// ?cash=1000000 to try things out: always a new tower, and the saved one is left alone
const trial = +new URLSearchParams(location.search).get('cash') || 0;
const saved = trial ? null : loadSave();
const game = {
  sim: new Sim({ seed: Math.floor(Math.random() * 1e9), cash: trial || START.cash, saved }),
  saves: !trial,
  tool: null, speed: 1, lastSpeed: 1, hoverJob: null, plans: [], removing: null, shaft: null, moaned: 0,

  setTool(id) { this.tool = id; ui.showTool(id); },
  setSpeed(v) { if (v) this.lastSpeed = v; this.speed = v; ui.showSpeed(v); },
  togglePause() { this.setSpeed(this.speed ? 0 : this.lastSpeed); },
  cancel(id) {
    const back = this.sim.cancel(id);
    if (back) ui.toast(`${money(back)} back`);
  },

  save() {
    if (!this.saves || this.sim.over) return;
    if (writeSave(this.sim.state)) { this.saveFailed = false; return; }
    if (!this.saveFailed) ui.toast('This browser does not let the game save');
    this.saveFailed = true;
  },
  // Forget this tower and start again.
  startOver() {
    if (this.saves) clearSave();
    this.saves = false;                  // (leaving the page would save it once more)
    location.reload();
  },

  // Work out what the tool would do at the pointer (every frame, as the camera moves too).
  aim() {
    this.plans = []; this.removing = null; this.shaft = null;
    const at = input.at(), d = input.drag, t = this.sim.tower;
    if (!this.tool || !at || d?.mode === 'pan') return;
    const from = d?.mode === 'place' ? d : null;
    if (this.tool === 'remove') { this.removing = this.removable(at); return; }
    if (this.tool === 'car') {
      const s = this.sim.routes.shaftAt(at.level, at.cell);
      this.shaft = { ...s, at, problem: this.sim.carProblem(at.level, at.cell) };
      return;
    }
    let plans;
    if (this.tool === 'floor' && !from && t.covers(at.level, at.cell, at.cell + 1)) return;      // over a floor that is there
    if (this.tool === 'floor') plans = [aimSection(t, from ? from.level : at.level, at.cell, from ? from.cell : null)];
    else {
      const def = ITEMS[this.tool], x = Math.round((from ? from.px : at.px) / CELL - def.w / 2);
      const levels = [from ? from.level : at.level];
      if (def.column && from) {
        const dir = Math.sign(at.level - from.level);
        while (dir && levels[levels.length - 1] !== at.level && levels.length < 80) levels.push(levels[levels.length - 1] + dir);
      }
      plans = levels.map((level) => ({ kind: 'item', type: this.tool, level, x }));
    }
    let cash = this.sim.state.cash;
    this.plans = plans.map((plan) => {
      const cost = t.cost(plan), problem = t.problem(plan) || (cost > cash ? 'Not enough money' : null);
      if (!problem) cash -= cost;
      return { plan, cost, problem };
    });
  },
  removable(at) {
    const i = this.sim.tower.itemAt(at.level, at.cell);
    if (i) return ITEMS[i.type].fixed ? null : i;
    const s = this.sim.tower.sections.find((q) => !q.built && q.level === at.level && at.cell >= q.x0 && at.cell < q.x1);
    return s ? { id: s.id, level: s.level, x: s.x0, w: s.x1 - s.x0, built: false } : null;
  },

  place() {
    this.aim();
    const d = input.drag, t = this.sim.tower;
    if (this.tool === 'floor' && t.covers(d.level, d.cell, d.cell + 1)) return;
    if (this.removing) { if (this.removing.built) this.sim.demolish(this.removing.id); else this.cancel(this.removing.id); return; }
    if (this.shaft) { if (!this.sim.addCar(this.shaft.at.level, this.shaft.at.cell)) ui.toast(this.shaft.problem); return; }
    const ok = this.plans.filter((p) => !p.problem);
    if (!ok.length && this.plans.length) ui.toast(this.plans[0].problem);
    const top = this.sim.tower.top(), bottom = this.sim.tower.bottom();
    for (const { plan } of ok) this.sim.place(plan);
    // keep the next floor in view, so floors can be stacked click after click
    const y = renderer.targetY ?? renderer.y;
    if (this.sim.tower.top() > top) renderer.glideTo(Math.min(y, -(this.sim.tower.top() + 2) * FLOOR_H + renderer.h * 0.3));
    if (this.sim.tower.bottom() < bottom) renderer.glideTo(Math.max(y, (2 - this.sim.tower.bottom()) * FLOOR_H - renderer.h * 0.2));
  },

  tip() {
    const p = input.pointer;
    if (p && this.removing) return ui.tip(this.removing.built ? 'Remove' : 'Cancel', p.x, p.y, true);
    if (p && this.shaft) return ui.tip(this.shaft.problem || `Extra car, ${money(LIFT.carCost)}`, p.x, p.y, !!this.shaft.problem);
    if (!p || !this.plans.length) return ui.tip(null);
    const ok = this.plans.filter((q) => !q.problem);
    if (!ok.length) return ui.tip(this.plans[0].problem, p.x, p.y, true);
    const { plan } = ok[0], size = plan.kind === 'section' ? `, ${plan.x1 - plan.x0} wide` : ok.length > 1 ? `, ${ok.length} floors` : '';
    return ui.tip(money(ok.reduce((s, q) => s + q.cost, 0)) + size, p.x, p.y);
  },

  react(e) {
    fx.on(e);
    if (e.type === 'gaveUp' && this.moaned !== this.sim.day) {      // once a day is enough
      this.moaned = this.sim.day;
      ui.toast('Someone gave up waiting for the elevator. An extra car or a second shaft would help');
    }
    if (e.type === 'dayClosed') {
      const n = e.nightsLeft;
      ui.toast(n ? `Below zero! ${n === 1 ? 'One more midnight' : `${n} more midnights`} like this and you are bankrupt`
        : `Day ${e.day}: ${e.profit < 0 ? `a loss of ${money(-e.profit)}` : `a profit of ${money(e.profit)}`}`);
    }
    if (e.type === 'bankrupt') { if (this.saves) clearSave(); finance.gameOver(); }
    if (e.type === 'milestone') {
      const b = this.sim.tower.extent(e.level);
      fx.confetti(((b.x0 + b.x1) / 2) * CELL, -(e.level + 1) * FLOOR_H);
      ui.toast(`Floor ${e.level}! The city pays a ${money(e.bonus)} bonus`);
    }
  },
};

const canvas = $('game');
const renderer = (game.renderer = new Renderer(canvas, game.sim.state.seed));
const fx = (game.fx = new Effects());
const ui = (game.ui = new UI(game));
const finance = (game.finance = new Finance(game));
const input = new Input(canvas, game);
window.floorbyfloor = game;           // handy in the browser console, and for the browser tests

// Start with the street and room for a first basement above the build menu, whatever the window size.
renderer.y = -renderer.h * 0.5 + ($('build').offsetHeight * renderer.dpr) / renderer.scale + FLOOR_H * 1.6;

$('btn-again').onclick = () => game.startOver();
$('btn-new').onclick = () => { $('fresh').hidden = false; };
$('btn-keep').onclick = () => { $('fresh').hidden = true; };
$('btn-fresh').onclick = () => game.startOver();
addEventListener('visibilitychange', () => { if (document.hidden) game.save(); });
addEventListener('pagehide', () => game.save());
if (saved) {
  fx.shown = game.sim.state.best + 1;
  ui.toast(`Welcome back to day ${game.sim.day}`);
}

let last = performance.now(), uiT = 0, saveT = SAVE_EVERY;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  game.sim.advance(dt * game.speed);
  for (const e of game.sim.events.splice(0)) game.react(e);
  fx.step(dt, game.sim.state.best + 1);        // floors above ground, with the ground floor
  input.step(dt);
  renderer.step(dt, game.sim.tower);
  game.aim();
  renderer.draw(game.sim, fx, { plans: game.plans, remove: game.removing, shaft: game.shaft && game.shaft.x !== undefined ? game.shaft : null, hoverJob: game.hoverJob });
  game.tip();
  uiT -= dt;
  if (uiT <= 0) { uiT = 0.1; ui.update(game.sim, fx); finance.update(); }
  saveT -= dt;
  if (saveT <= 0) { saveT = SAVE_EVERY; game.save(); }
  requestAnimationFrame(frame);
}
game.setSpeed(1);
game.setTool(null);
requestAnimationFrame(frame);
