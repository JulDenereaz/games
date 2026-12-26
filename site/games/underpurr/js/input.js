// Keyboard and mouse state (touch.js presses the same actions). "pressed" edges stay set until the next fixed step reads them.
const KEYMAP = {
  KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down',
  Space: 'jump', ShiftLeft: 'run', ShiftRight: 'run',
  KeyE: 'inventory', Tab: 'inventory', KeyF: 'eat', KeyQ: 'interact', KeyG: 'drop', Escape: 'pause', F3: 'debug', KeyN: 'daynight',
  Digit1: 'slot1', Digit2: 'slot2', Digit3: 'slot3', Digit4: 'slot4', Digit5: 'slot5',
  Digit6: 'slot6', Digit7: 'slot7', Digit8: 'slot8', Digit9: 'slot9',
};

export class Input {
  constructor(canvas) {
    this.down = new Set();
    this.edges = new Set();
    this.mouse = { x: 0, y: 0, left: false, right: false, leftPressed: false, rightPressed: false, moved: false };
    this.wheel = 0;
    this.enabled = true;     // false while a menu has the keyboard

    addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT') return;   // typing a name
      const a = KEYMAP[e.code];
      if (!a) return;
      if (e.code === 'Tab' || e.code === 'Space' || e.code === 'F3' || e.code.startsWith('Arrow')) e.preventDefault();
      this.press(a);
    });
    addEventListener('keyup', (e) => { const a = KEYMAP[e.code]; if (a) this.release(a); });
    addEventListener('blur', () => { this.down.clear(); this.mouse.left = this.mouse.right = false; });

    canvas.addEventListener('mousemove', (e) => { this.mouse.x = e.offsetX; this.mouse.y = e.offsetY; this.mouse.moved = true; });
    canvas.addEventListener('mousedown', (e) => {
      window.focus();
      this.mouse.x = e.offsetX; this.mouse.y = e.offsetY;
      if (e.button === 0) { this.mouse.left = true; this.mouse.leftPressed = true; }
      if (e.button === 2) { this.mouse.right = true; this.mouse.rightPressed = true; }
    });
    addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouse.left = false;
      if (e.button === 2) this.mouse.right = false;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); this.wheel += Math.sign(e.deltaY); }, { passive: false });
  }
  press(a) { if (!this.down.has(a)) this.edges.add(a); this.down.add(a); }
  release(a) { this.down.delete(a); }
  tap(a) { this.edges.add(a); }
  held(a) { return this.enabled && this.down.has(a); }
  pressed(a) { return this.enabled && this.edges.has(a); }
  // Menu keys work even while gameplay input is disabled.
  pressedAny(a) { return this.edges.has(a); }
  consume(a) { const had = this.edges.has(a); this.edges.delete(a); return had; }
  endStep() { this.edges.clear(); this.mouse.leftPressed = this.mouse.rightPressed = false; this.wheel = 0; }
}
