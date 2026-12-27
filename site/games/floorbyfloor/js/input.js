// Mouse and keyboard on the picture: look around, zoom, aim and place.
import { CELL, FLOOR_H, VIEW } from './tuning.js';

const PAN_KEYS = { KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0], KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1] };

export class Input {
  constructor(canvas, game) {
    this.game = game;
    this.down = new Set();
    this.pointer = null;        // { x, y } in CSS px while over the picture
    this.drag = null;           // { mode: 'pan' | 'place', x, y, cell, level }
    this.wheel = 0;

    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      this.pointer = { x: e.clientX, y: e.clientY };
      if (this.drag) { if (e.button === 2) this.drag = null; return; }
      this.drag = { mode: game.tool && e.button === 0 ? 'place' : 'pan', button: e.button, moved: 0, x: e.clientX, y: e.clientY, ...this.at() };
    });
    canvas.addEventListener('pointermove', (e) => {
      const d = this.drag;
      if (d?.mode === 'pan') {
        const k = game.renderer.dpr / game.renderer.scale, dx = e.clientX - this.pointer.x, dy = e.clientY - this.pointer.y;
        d.moved += Math.abs(dx) + Math.abs(dy);
        game.renderer.pan(-dx * k, -dy * k);
      }
      this.pointer = { x: e.clientX, y: e.clientY };
    });
    canvas.addEventListener('pointerup', (e) => {
      const d = this.drag;
      if (!d || (d.button !== e.button)) return;
      if (d.mode === 'place') game.place();
      else if (d.button === 2 && d.moved < 5) game.setTool(null);
      this.drag = null;
    });
    canvas.addEventListener('pointercancel', () => { this.drag = null; });
    canvas.addEventListener('pointerleave', () => { if (!this.drag) this.pointer = null; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.wheel += e.deltaMode ? e.deltaY * 30 : e.deltaY;
      if (Math.abs(this.wheel) >= 50) { game.renderer.zoom(this.wheel < 0 ? 1 : -1, e.clientX, e.clientY); this.wheel = 0; }
    }, { passive: false });

    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (game.menu.open) { if (e.code === 'Escape' && !e.repeat) game.menu.back(); return; }
      if (PAN_KEYS[e.code]) { this.down.add(e.code); e.preventDefault(); }
      if (e.repeat) return;
      if (e.code === 'Space') { e.preventDefault(); game.togglePause(); }
      else if (/^(Digit|Numpad)[123]$/.test(e.code)) game.setSpeed([0, 1, 2, 4][+e.code.slice(-1)]);
      else if (e.code === 'Escape') { if (this.drag) this.drag = null; else if (game.finance.open) game.finance.toggle(false); else if (game.tool) game.setTool(null); else game.openMenu(); }
      else if (e.code === 'KeyE') game.finance.toggle();
      else if (e.code === 'KeyF') game.setTool('floor');
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => { this.down.clear(); this.drag = null; });
  }

  // The cell and level under the pointer.
  at() {
    if (!this.pointer) return null;
    const p = this.game.renderer.toWorld(this.pointer.x, this.pointer.y);
    return { px: p.x, cell: Math.floor(p.x / CELL), level: Math.floor(-p.y / FLOOR_H) };
  }
  step(dt) {
    let dx = 0, dy = 0;
    for (const k of this.down) { dx += PAN_KEYS[k][0]; dy += PAN_KEYS[k][1]; }
    if (dx || dy) this.game.renderer.pan(dx * VIEW.panSpeed * dt, dy * VIEW.panSpeed * dt);
  }
}
