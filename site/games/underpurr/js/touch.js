// Touch controls: a stick and buttons over the canvas, and fingers on the world itself.
// They press the same actions as the keyboard (see input.js), so the game mostly can't tell.
//   stick          walk; past the ring: run; up climbs, down crouches off leaves / dives
//   Pounce         hold to wind up, drag to aim, let go to leap
//   Paw            swipe, or dig the next block the stick points at (or the cat faces)
//   on the world   dig or swipe there; with a block selected, an open spot gets the block
import { TOUCH } from './tuning.js';

// Which actions a stick pushed (dx, dy) px from its centre holds down, with a ring of radius r.
export function stickActions(dx, dy, r) {
  const out = new Set(), len = Math.hypot(dx, dy);
  if (len < r * TOUCH.dead) return out;
  if (Math.abs(dx) > len * TOUCH.sideways) out.add(dx > 0 ? 'right' : 'left');
  if (Math.abs(dy) > len * TOUCH.upright) out.add(dy > 0 ? 'down' : 'up');
  if (len > r * TOUCH.runAt && Math.abs(dx) > len * TOUCH.sideways) out.add('run');
  return out;
}

// The way the Paw button reaches, in tiles from the cat: where the stick points, or ahead.
export function pawDir(down, face) {
  const x = (down.has('right') ? 1 : 0) - (down.has('left') ? 1 : 0);
  const y = (down.has('down') ? 1 : 0) - (down.has('up') ? 1 : 0);
  return x || y ? { x, y } : { x: face, y: 0 };
}

const STICK = ['left', 'right', 'up', 'down', 'run'];
const HELD = { pounce: 'jump', paw: 'paw' };       // buttons that work while held; the others are taps

export class TouchControls {
  // placesAt(x, y): would a touch there place the selected block? changed(on): touch mode switched
  constructor(input, canvas, { placesAt, changed }) {
    this.input = input;
    this.canvas = canvas;
    this.placesAt = placesAt;
    this.changed = changed;
    this.root = document.getElementById('touch');
    this.stick = document.getElementById('stick');
    this.knob = document.getElementById('knob');
    this.on = false;
    this.visible = false;
    this.fingers = new Map();            // pointer id → { kind, … }
    this.leap = { x: 0, y: 0 };          // how far the thumb was dragged off the Pounce button (px)

    // no emulated mouse events, scrolling, zooming or long-press menus out of these
    for (const el of [canvas, this.root]) el.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    this.root.addEventListener('contextmenu', (e) => e.preventDefault());

    // whichever was used last decides, so a laptop with a touch screen gets both
    addEventListener('pointerdown', (e) => this.setOn(e.pointerType !== 'mouse'), true);
    canvas.addEventListener('pointerdown', (e) => this.startWorld(e));
    this.stick.addEventListener('pointerdown', (e) => this.startStick(e));
    this.root.querySelectorAll('[data-do]').forEach((b) => b.addEventListener('pointerdown', (e) => this.startButton(e, b)));
    addEventListener('pointermove', (e) => this.move(e));
    addEventListener('pointerup', (e) => this.end(e, true));
    addEventListener('pointercancel', (e) => this.end(e, false));
    addEventListener('blur', () => this.reset());
    this.setOn(matchMedia('(pointer: coarse)').matches);
  }

  setOn(on) {
    if (on === this.on) return;
    this.on = on;
    document.body.classList.toggle('touch', on);
    if (!on) this.reset();
    this.changed(on);
  }

  // Called every frame: the controls are there only while playing.
  show(playing) {
    const v = this.on && playing;
    if (v === this.visible) return;
    this.visible = v;
    this.root.hidden = !v;
    if (!v) this.reset();
  }

  has(kind) { for (const f of this.fingers.values()) if (f.kind === kind) return true; return false; }

  startStick(e) {
    if (this.has('stick')) return;
    this.fingers.set(e.pointerId, { kind: 'stick' });
    this.moveStick(e);
  }

  moveStick(e) {
    const b = this.stick.getBoundingClientRect(), r = TOUCH.stickR;
    const dx = e.clientX - (b.left + b.width / 2), dy = e.clientY - (b.top + b.height / 2);
    const held = stickActions(dx, dy, r);
    for (const a of STICK) if (held.has(a)) this.input.press(a); else this.input.release(a);
    const k = Math.min(1, r / (Math.hypot(dx, dy) || 1));
    this.knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
    this.stick.classList.toggle('run', held.has('run'));
  }

  endStick() {
    for (const a of STICK) this.input.release(a);
    this.knob.style.transform = '';
    this.stick.classList.remove('run');
  }

  startButton(e, el) {
    const kind = el.dataset.do;
    if (this.has(kind)) return;
    this.fingers.set(e.pointerId, { kind, el, x: e.clientX, y: e.clientY });
    el.classList.add('down');
    if (kind === 'pounce') this.leap = { x: 0, y: 0 };
    if (HELD[kind]) this.input.press(HELD[kind]);
  }

  startWorld(e) {
    if (e.pointerType === 'mouse' || !this.visible || this.has('world')) return;
    const m = this.input.mouse;
    this.fingers.set(e.pointerId, { kind: 'world' });
    m.x = e.offsetX; m.y = e.offsetY;
    if (this.placesAt(m.x, m.y)) m.right = m.rightPressed = true;
    else m.left = m.leftPressed = true;
  }

  move(e) {
    const f = this.fingers.get(e.pointerId);
    if (!f) return;
    if (f.kind === 'stick') this.moveStick(e);
    else if (f.kind === 'pounce') this.leap = { x: e.clientX - f.x, y: e.clientY - f.y };
    else if (f.kind === 'world') {
      const b = this.canvas.getBoundingClientRect();
      this.input.mouse.x = e.clientX - b.left; this.input.mouse.y = e.clientY - b.top;
    }
  }

  end(e, lifted) {
    const f = this.fingers.get(e.pointerId);
    if (!f) return;
    this.fingers.delete(e.pointerId);
    if (f.kind === 'stick') return this.endStick();
    if (f.kind === 'world') { this.input.mouse.left = this.input.mouse.right = false; return; }
    f.el.classList.remove('down');
    if (HELD[f.kind]) return this.input.release(HELD[f.kind]);
    // a tap counts if the finger is still on the button
    const b = f.el.getBoundingClientRect();
    if (lifted && e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom) this.input.tap(f.kind);
  }

  // Let go of everything (a menu opened, the page lost focus).
  reset() {
    for (const f of this.fingers.values()) {
      if (f.el) f.el.classList.remove('down');
      if (HELD[f.kind]) this.input.release(HELD[f.kind]);
      if (f.kind === 'world') this.input.mouse.left = this.input.mouse.right = false;
      if (f.kind === 'stick') this.endStick();
    }
    this.fingers.clear();
  }
}
