// The cat: a small state machine (move, charge, cling, trunk) on top of box-vs-tile physics.
// Every number comes from tuning.js (CAT).
import { CAT as T, TS } from './tuning.js';
import { BLOCKS, B } from './blocks.js';
import { moveX, moveY, grounded, boxFree, inWater } from './physics.js';

const approach = (v, t, d) => (v < t ? Math.min(v + d, t) : Math.max(v - d, t));
// Speed up toward target with `up`, slow down toward it with `down`.
const steer = (v, t, up, down) =>
  Math.sign(t) === Math.sign(v) && Math.abs(t) < Math.abs(v) ? approach(v, t, down) : approach(v, t, up);

export class Cat {
  constructor(x, y) { this.reset(x, y); }

  reset(x, y) {
    Object.assign(this, {
      x, y, w: T.w, h: T.h, vx: 0, vy: 0, face: 1,
      state: 'move', onGround: false, coyote: 0, jumpBuf: 0,
      holdDir: 0, holdT: 0, charge: 0, stamina: T.stamina, peakY: y,
      pouncing: false, pounceGrace: 0, swipeT: 0, rollT: 0, wallDir: 0, lockT: 0, stepOff: 0, hopT: 0, hopFrom: 0, climbPhase: 0, skidT: 0, landT: 0,
      anim: 'stand', animT: 0, idleT: 0, water: false, digging: false, wet: 0, stillT: 0,
      activity: null, events: [],
    });
  }

  // still able to pin a critter: mid-pounce or just landed from one
  get pouncingNow() { return this.pouncing || this.pounceGrace > 0; }

  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }

  // Is there a wall the cat can cling to right beside it, on side d (−1 / +1)?
  wallBeside(world, d, reach = 1.5) {
    const px = d > 0 ? this.x + this.w + reach : this.x - reach;
    const tx = Math.floor(px / TS), ty = Math.floor((this.y + this.h * 0.5) / TS);
    return BLOCKS[world.get(tx, ty)].climb === 'wall' ? tx : null;
  }
  // Trees: the cat climbs inside the trunk and up through the leaves.
  overLog(world) {
    const id = world.get(Math.floor(this.cx / TS), Math.floor(this.cy / TS));
    return id === B.LOG || id === B.LEAVES;
  }

  step(dt, inp, world, aim) {
    this.activity = null;
    this.events.length = 0;
    const dir = this.lockT > 0 ? 0 : (inp.held('right') ? 1 : 0) - (inp.held('left') ? 1 : 0);
    this.lockT = Math.max(0, this.lockT - dt);
    const log = this.overLog(world);
    const jumpPress = inp.pressed('jump');
    this.jumpBuf = jumpPress ? T.jumpBuffer : Math.max(0, this.jumpBuf - dt);
    const wasWater = this.water;
    this.water = inWater(world, this.cx, this.cy);
    if (this.water !== wasWater && this.state !== 'trunk') this.events.push({ type: this.water ? 'splash' : 'unsplash', vx: this.vx, vy: this.vy });
    if (this.water && !wasWater) this.vx *= T.waterEntryKeep;   // the splash takes some of the speed
    if (this.water) this.wet = 1;
    else this.wet = Math.max(0, this.wet - dt / T.dryTime);

    if (this.state === 'scratch' || this.state === 'sleep' || this.state === 'eat' || this.state === 'nuzzle' || this.state === 'shake') this.stepBusy(dt, inp, world, dir);
    else if (this.state === 'charge') this.stepCharge(dt, inp, world, aim);
    else if (this.state === 'cling') this.stepCling(dt, inp, world, dir);
    else if (this.state === 'trunk') this.stepTrunk(dt, inp, world, dir);
    else if (this.state === 'hop') this.stepLedgeHop(dt, dir);
    else this.stepMove(dt, inp, world, dir, log);

    this.hopT = Math.max(0, this.hopT - dt);
    if (this.hopT > 0) {
      // the hop: the drawn cat eases from where it was up onto the new floor
      const p = 1 - this.hopT / T.stepHop, e = p * p * (3 - 2 * p);
      this.stepOff = this.hopFrom * (1 - e);
    } else this.stepOff = approach(this.stepOff, 0, (TS / 0.12) * dt);
    this.skidT = Math.max(0, this.skidT - dt);
    this.landT = Math.max(0, this.landT - dt);
    this.pounceGrace = Math.max(0, this.pounceGrace - dt);
    this.swipeT = Math.max(0, this.swipeT - dt);
    this.rollT = Math.max(0, this.rollT - dt);
    this.pickAnim(dt, dir);
  }

  stepMove(dt, inp, world, dir, log) {
    const drop = inp.held('down');
    // a cat that was just launched upward (jump, pounce) is not held back by the ground this step
    const wasGround = this.vy >= 0 && grounded(world, this, drop);
    this.onGround = wasGround;
    if (wasGround) { this.coyote = T.coyote; this.stamina = T.stamina; } else this.coyote -= dt;

    // W climbs: a tree trunk the cat is in front of…
    if (inp.held('up') && log && !this.water) {
      this.state = 'trunk'; this.vx = 0; this.vy = 0; this.pouncing = false; this.jumpBuf = 0;
      return;
    }
    // …or a climbable wall right beside it (straight from the ground)
    if (inp.held('up') && wasGround && !this.water) {
      const d = dir || this.face;
      const tx = this.wallBeside(world, d, 6);
      if (tx !== null) {
        this.x = d > 0 ? tx * TS - this.w : (tx + 1) * TS;
        this.state = 'cling'; this.wallDir = d; this.face = d;
        this.vx = 0; this.vy = 0; this.pouncing = false; this.peakY = this.y;
        this.y -= 1;                                   // off the floor, so the climb starts at once
        this.events.push({ type: 'cling' });
        return;
      }
    }

    // horizontal
    if (dir && dir === this.holdDir) this.holdT += dt; else { this.holdDir = dir; this.holdT = 0; }
    const trot = this.holdT > T.trotAfter;
    const run = inp.held('run') && !this.water;
    const target = dir * (run ? T.run : trot ? T.trot : T.walk) * (this.water ? 0.55 : 1 - T.wetSlow * this.wet);
    if (this.water) {
      // paddling: a leap into the water is braked by it, gliding on a little way (no sudden stop),
      // then the cat paddles at its own pace or floats still
      const paddle = Math.abs(target);
      const goal = dir === Math.sign(this.vx) ? Math.sign(this.vx) * paddle : 0;
      if (Math.abs(this.vx) > paddle || !dir) {
        this.vx -= (this.vx - goal) * Math.min(1, T.waterDragX * dt);
        this.vx = approach(this.vx, goal, (dir ? T.swimAccel : T.swimAccel * 0.6) * dt * (dir && dir !== Math.sign(this.vx) ? 1 : 0.2));
      } else this.vx = approach(this.vx, target, T.swimAccel * dt);
    } else if (wasGround) {
      if (dir && Math.sign(this.vx) === -dir && Math.abs(this.vx) > 40) { this.vx = approach(this.vx, 0, T.turn * dt); this.skidT = 0.12; }
      else if (this.rollT > 0) this.vx = approach(this.vx, 0, T.decel * 0.25 * dt);   // the roll carries on a bit
      else this.vx = dir ? steer(this.vx, target, (run ? T.runAccel : T.accel) * dt, T.decel * dt) : approach(this.vx, 0, T.decel * dt);
      if (dir && (run || trot)) this.activity = run ? 'run' : 'trot';
    } else if (this.pouncing) {
      if (dir && dir !== Math.sign(this.vx)) this.vx = approach(this.vx, dir * T.walk, T.airAccel * T.pounceAirControl * dt);
    } else if (this.lockT <= 0) {
      const airTarget = dir * Math.max(Math.abs(target), T.walk);
      this.vx = dir ? steer(this.vx, airTarget, T.airAccel * dt, T.airDrag * dt) : approach(this.vx, 0, T.airDrag * dt);
    }
    if (dir && this.lockT <= 0) this.face = dir;

    // Space held on the ground (or still held when landing): wind up a pounce.
    // There is no plain jump: every leap is a pounce. No leaping out of water either.
    if (inp.held('jump') && wasGround && !this.water && this.vy >= 0) {
      this.state = 'charge'; this.charge = 0; this.animT = 0;
      return;
    }

    // vertical forces
    const jumpHeld = inp.held('jump');
    if (this.water) {
      // float with the head above the surface; S dives, Space swims up faster
      const head = !inWater(world, this.cx, this.cy - 6);
      // ease toward floating height (head just above the surface) instead of bobbing around it
      let surface = Math.floor(this.cy / TS);
      while (surface > 0 && inWater(world, this.cx, (surface - 1) * TS)) surface--;
      const rest = surface * TS + T.floatDepth - this.cy;
      let target = Math.max(-T.swimUp * 0.7, Math.min(T.floatSink, rest * T.floatSpring));
      if (inp.held('down')) target = T.swimMax;
      else if (jumpHeld && !head) target = -T.swimUp;
      // falling in keeps some of its speed: a short dive, then the cat floats back up
      if (this.vy > target + 40) this.vy += (target - this.vy) * Math.min(1, T.waterDragY * dt);
      else this.vy = approach(this.vy, target, 520 * dt);
      this.activity = 'swim';
      this.pouncing = false;
    } else if (!this.onGround) {
      let g = T.gravity;
      if (this.vy > 0) g *= T.fallGravity;
      else if (!jumpHeld && !this.pouncing) g *= T.jumpCutGravity;
      this.vy = Math.min(this.vy + g * dt, T.maxFall);
    } else if (this.vy > 0) this.vy = 0;

    // a 1-block step coming up: hop onto it before bumping into it
    if (wasGround && !this.water && !this.pouncing && dir && Math.sign(this.vx) === dir && this.vy >= 0 &&
        this.startLedgeHop(world, dir, this.hopLookahead())) return;

    // move horizontally, stepping up 1-tile ledges while walking
    const dx = this.vx * dt;
    if (moveX(world, this, dx)) {
      const s = Math.sign(dx);
      // walking into a 1-block step: stop, hop up onto it, carry on (paddling just climbs out)
      if (this.onGround && !this.water && dir === s && this.startLedgeHop(world, s)) return;
      if (!(this.water && dir === s && this.tryStepUp(world, s))) this.vx = 0;
    }

    // move vertically
    const res = moveY(world, this, this.vy * dt, drop);
    if (res === 'ceil') this.vy = Math.max(this.vy, 0);
    const nowGround = res === 'floor' || grounded(world, this, drop);
    if (res === 'floor') this.vy = 0;

    if (!wasGround && nowGround && this.vy >= 0) this.land();
    this.onGround = nowGround;
    // soaked and standing still on dry ground: shake the water off
    if (nowGround && !this.water && !dir && Math.abs(this.vx) < 5 && this.wet > 0.5) {
      this.stillT += dt;
      if (this.stillT > T.shakeAfter) { this.stillT = 0; this.startBusy('shake', this.cx, this.face, T.shakeTime); this.events.push({ type: 'shake' }); return; }
    } else this.stillT = 0;
    if (nowGround || this.water) this.peakY = this.y; else this.peakY = Math.min(this.peakY, this.y);

    // grab a wall: in the air, pushing into a climbable wall (or pouncing into it)
    if (!nowGround && (!this.water || !inWater(world, this.cx, this.cy - 6))) {
      const wd = dir || (this.pouncing ? Math.sign(this.vx) : 0);
      let tx = wd ? this.wallBeside(world, wd) : null;
      // paddling into a low bank: climb out instead of grabbing it
      if (tx !== null && this.water && this.tryStepUp(world, wd)) tx = null;
      if (tx !== null) {
        this.x = wd > 0 ? tx * TS - this.w : (tx + 1) * TS;
        this.state = 'cling'; this.wallDir = wd; this.face = wd;
        this.vy = this.vy < 0 ? this.vy * 0.35 : this.vy * 0.2;
        this.vx = 0; this.pouncing = false; this.peakY = this.y;
        this.events.push({ type: 'cling' });
      }
    }
  }

  tryStepUp(world, s) {
    const row = Math.floor((this.y + this.h - 0.001) / TS);
    const ny = row * TS - this.h;
    if (ny < this.y - TS - 0.01) return false;
    if (!boxFree(world, this.x + s, ny, this.w, this.h)) return false;
    this.startHop(this.y - ny);
    this.y = ny;
    this.x += s;
    this.vx *= T.stepSlow;            // a hop costs a bit of speed, so it has time to play
    return true;
  }

  land() {
    const fall = (this.y - this.peakY) / TS;
    this.events.push({ type: 'land', fall, pounce: this.pouncing });
    if (fall > 1.5 || this.pouncing) this.landT = T.landSquash;
    if (this.pouncing) { this.vx *= T.pounceLandKeep; this.pounceGrace = T.pounceGrace; }
    this.pouncing = false;
  }

  stepCharge(dt, inp, world, aim) {
    this.vx = approach(this.vx, 0, T.decel * 2 * dt);
    moveX(world, this, this.vx * dt);
    this.vy = Math.min(this.vy + T.gravity * dt, T.maxFall);
    if (moveY(world, this, this.vy * dt) === 'floor') this.vy = 0;
    this.charge = Math.min(this.charge + dt, T.chargeMax);
    const fx = Math.sign(aim.x - this.cx);
    if (fx) this.face = fx;
    this.stamina = T.stamina;

    if (!grounded(world, this)) { this.state = 'move'; return; }
    if (!inp.held('jump')) {
      const p = this.planPounce(world, aim);
      const k = this.charge / T.chargeMax;
      this.vx = p.vx; this.vy = p.vy;
      this.face = Math.sign(p.vx) || this.face;
      this.pouncing = true; this.state = 'move'; this.onGround = false; this.coyote = 0;
      this.peakY = this.y;
      this.events.push({ type: 'pounce', k });
    }
  }

  // The pounce lands on the block under the cursor: work out the arc that gets there.
  // With too little wind-up the cat leaps the same way with what power it has, and falls short.
  planPounce(world, aim) {
    const k = this.charge / T.chargeMax;
    const power = T.pounceMin + (T.pounceMax - T.pounceMin) * Math.pow(k, 0.8);
    const stand = (x, y) => { const b = BLOCKS[world.get(x, y)]; return b.solid || b.platform; };
    let tx = Math.floor(aim.x / TS), ty = Math.floor(aim.y / TS), block = null, landY = aim.y;
    if (stand(tx, ty)) {
      for (let n = 0; n < 3 && stand(tx, ty - 1); n++) ty--;   // inside a wall: land on its top
      block = { tx, ty };
    } else {
      for (let n = 1; n <= T.pounceSearchDown; n++) if (stand(tx, ty + n)) { block = { tx, ty: ty + n }; break; }
    }
    if (block) landY = block.ty * TS;
    const sx = this.cx, sy = this.y + this.h;                   // from the cat's feet
    const ex = block ? block.tx * TS + TS / 2 : aim.x;
    const dx = ex - sx, rise = sy - landY;
    const gUp = T.gravity, gDown = T.gravity * T.fallGravity;
    const H = Math.max(rise, 0) + T.pounceArc + Math.abs(dx) * T.pounceArcPerPx;   // apex above the start
    const vy = -Math.sqrt(2 * gUp * H), t1 = Math.sqrt((2 * H) / gUp);
    const D = H - rise;                                          // drop from apex to landing
    const vEnd = Math.sqrt(2 * gDown * D);
    const t2 = vEnd <= T.maxFall ? vEnd / gDown : T.maxFall / gDown + (D - (T.maxFall * T.maxFall) / (2 * gDown)) / T.maxFall;
    const vx = dx / (t1 + t2);
    const need = Math.hypot(vx, vy);
    const s = need > power ? power / need : 1;
    const needK = Math.min(1.5, Math.pow(Math.max(0, (need - T.pounceMin) / (T.pounceMax - T.pounceMin)), 1 / 0.8));
    return { vx: vx * s, vy: vy * s, reach: need <= power, block, landY, k, needK };
  }

  // A real little jump onto a 1-block ledge: crouch, spring up, come down on top, land.
  // A 1-block step ahead, within `ahead` px of the cat's front? Then take off now, on a flat arc
  // that keeps moving forward: the faster the cat goes, the earlier and longer the leap.
  startLedgeHop(world, s, ahead = 0.5) {
    const floorRow = Math.round((this.y + this.h) / TS);           // the row the cat stands on
    const front = s > 0 ? this.x + this.w : this.x;
    const tx = Math.floor((front + s * ahead) / TS);
    const sb = (x, y) => BLOCKS[world.get(x, y)].solid;
    if (!sb(tx, floorRow - 1) || sb(tx, floorRow - 2)) return false;  // exactly one block up
    const wallX = s > 0 ? tx * TS : (tx + 1) * TS;
    const contact = s > 0 ? wallX - this.w : wallX;                    // where the cat would bump it
    const dist = (contact - this.x) * s;
    if (dist < -0.5 || dist > ahead + 0.5) return false;
    const y1 = (floorRow - 1) * TS - this.h;
    const x1 = contact + s * T.hopForward;
    const top = y1 - T.hopApex;
    if (!boxFree(world, x1, y1, this.w, this.h) || !boxFree(world, Math.min(this.x, x1), top, Math.abs(x1 - this.x) + this.w, this.h)) return false;
    const speed = Math.abs(this.vx);
    const span = Math.abs(x1 - this.x);
    const air = Math.max(T.hopAirMin, Math.min(T.hopAir, (span * 2.5) / Math.max(speed, T.walk)));
    this.hop = { x0: this.x, xc: contact, y0: this.y, x1, y1, t: 0, speed, air, crouch: speed > T.walk + 1 ? 0 : T.hopCrouch };
    this.state = 'hop'; this.face = s; this.vx = 0; this.vy = 0; this.animT = 0;
    this.stepOff = 0; this.hopT = 0;
    return true;
  }

  // how far ahead to look for a step: about where the cat gets to in one hop at its speed
  hopLookahead() {
    const v = Math.abs(this.vx);
    return Math.max(4, Math.min(T.hopAheadMax, v * T.hopAir - T.hopForward));
  }

  stepLedgeHop(dt, dir) {
    const h = this.hop, air = h.air;
    h.t += dt;
    const p = Math.max(0, Math.min(1, (h.t - h.crouch) / air));
    const R = T.hopReach;
    if (p < R) {
      // rear up at the edge: front paws onto the ledge, the body barely lifts
      const q = p / R, e = q * q * (3 - 2 * q);
      this.y = h.y0 - T.hopReachRise * e;
      this.x = h.x0 + (h.xc - h.x0) * Math.min(1, q * 1.6);
    } else {
      // pull the back legs up: rise first, then walk forward onto the ledge
      const q = (p - R) / (1 - R);
      const ya = h.y0 - T.hopReachRise, top = h.y1 - T.hopApex;
      this.y = q < 0.85 ? ya + (top - ya) * (1 - (1 - q / 0.85) ** 2) : top + (h.y1 - top) * ((q - 0.85) / 0.15);
      this.x = h.xc + (h.x1 - h.xc) * q * q;
    }
    this.onGround = false;
    if (h.t >= h.crouch + air + T.hopLand) {
      this.state = 'move'; this.onGround = true; this.y = h.y1; this.x = h.x1;
      // and straight on at the speed it had (at least the speed it lands with)
      const landV = Math.abs(h.x1 - h.xc) / (air * (1 - T.hopReach) * 0.5);
      this.vx = dir === this.face ? this.face * Math.max(T.walk, Math.min(landV, T.run), h.speed * T.hopKeep) : 0;
    }
  }

  // A little hop up by `rise` px: drawn from where the cat was, never more than a block behind
  // (when running up stairs the hops chain).
  startHop(rise) {
    this.hopFrom = Math.min(TS, this.stepOff + rise);
    this.stepOff = this.hopFrom;
    this.hopT = T.stepHop;
  }

  // Draw offset for the little hop onto a ledge: the eased rise plus a small arc over the edge.
  get offY() {
    const p = 1 - this.hopT / T.stepHop;
    return this.stepOff - (this.hopT > 0 ? Math.sin(Math.PI * p) * T.stepArc : 0);
  }

  stepCling(dt, inp, world, dir) {
    const d = this.wallDir;
    this.face = d;
    if (this.jumpBuf > 0) {
      this.vx = -d * T.wallJumpX; this.vy = -T.wallJumpY;
      this.face = -d; this.lockT = T.wallJumpLock; this.jumpBuf = 0;
      this.stamina = Math.max(0, this.stamina - 0.15);
      this.state = 'move';
      this.events.push({ type: 'walljump' });
      return;
    }
    // pushing away lets go, but not while W is held (climbing has priority)
    if (dir === -d && !inp.held('up')) { this.state = 'move'; this.vx = -d * 50; return; }

    const up = inp.held('up'), down = inp.held('down');
    if (down) this.vy = approach(this.vy, T.slideFast, 1200 * dt);
    else if (up && this.stamina > 0) { this.vy = -T.climbSpeed; this.stamina -= dt; this.activity = 'climb'; }
    else this.vy = approach(this.vy, this.stamina > 0 ? T.slide : T.slideTired, 600 * dt);

    const res = moveY(world, this, this.vy * dt);
    if (res === 'ceil') this.vy = 0;
    this.peakY = this.y;
    if (res === 'floor' || grounded(world, this)) { this.state = 'move'; this.vy = 0; return; }

    if (this.wallBeside(world, d) === null) {
      // the wall ends: at its top edge, pull up onto it (a little scramble)
      const wx = Math.floor((d > 0 ? this.x + this.w + 1.5 : this.x - 1.5) / TS);
      const row = Math.floor((this.y + this.h + 2) / TS);
      const ny = row * TS - this.h;
      const nx = d > 0 ? wx * TS - this.w + 9 : (wx + 1) * TS - 9;
      if (this.vy <= 0 && BLOCKS[world.get(wx, row)].solid && ny >= this.y - TS && boxFree(world, nx, ny, this.w, this.h)) {
        this.startHop(this.y - ny);
        this.y = ny; this.x = nx; this.vy = 0; this.vx = d * 40;
        this.events.push({ type: 'mantle' });
      }
      this.state = 'move';
    }
  }

  stepTrunk(dt, inp, world, dir) {
    const tx = Math.floor(this.cx / TS);
    const targetX = tx * TS + TS / 2 - this.w / 2;
    moveX(world, this, approach(this.x, targetX, 140 * dt) - this.x);
    this.stamina = T.stamina;
    this.peakY = this.y;
    if (this.jumpBuf > 0) {
      this.vy = -T.jumpV * 0.9; this.vx = (dir || this.face) * 150; this.face = dir || this.face;
      this.jumpBuf = 0; this.state = 'move';
      this.events.push({ type: 'jump' });
      return;
    }
    // stepping off sideways, but not while W is held (climbing has priority)
    if (dir && !inp.held('up')) { this.state = 'move'; this.vx = dir * 60; this.face = dir; return; }
    const up = inp.held('up'), down = inp.held('down');
    this.vy = up ? -T.trunkSpeed : down ? T.trunkSpeed : 0;
    if (this.vy) this.activity = 'climb';
    const res = moveY(world, this, this.vy * dt, true);
    if (!this.overLog(world)) {
      this.state = 'move';
      if (this.vy < 0) {
        // out of the top of the crown: settle on the leaves just below
        const row = Math.floor(this.cy / TS) + 1;
        const below = world.get(Math.floor(this.cx / TS), row);
        if (below === B.LEAVES || below === B.LOG) {
          const ny = row * TS - this.h;
          this.stepOff += this.y - ny;
          this.y = ny; this.vy = 0; this.landT = T.landSquash;
        } else this.vy = -200;
      }
    } else if (res === 'floor' && down) this.state = 'move';
  }

  pickAnim(dt, dir) {
    this.animT += dt;
    const t = this.animT;
    let a;
    if (this.state === 'hop') {
      const { t: ht, crouch: c, air } = this.hop;
      a = ht < c ? 'crouch0' : ht < c + air * T.hopReach ? 'stepup0' : ht < c + air * 0.92 ? 'stepup1' : 'stand';
    } else if (this.state === 'scratch') a = 'scratch' + (Math.floor(t * 9) % 2);
    else if (this.state === 'eat') a = 'eat' + (Math.floor(t * 6) % 2);
    else if (this.state === 'nuzzle') a = 'nuzzle' + (Math.floor(t * 3.5) % 2);
    else if (this.state === 'shake') a = 'shake' + (Math.floor(t * 16) % 2);
    else if (this.state === 'sleep') a = 'sleep' + (Math.floor(t * 0.8) % 2);
    else if (this.rollT > 0) {
      a = 'roll' + (Math.floor((1 - this.rollT / T.rollTime) * 6) % 4);
    } else if (this.state === 'charge') {
      const rate = 6 + 14 * (this.charge / T.chargeMax);
      a = 'crouch' + (Math.floor(t * rate) % 2);
    } else if (this.state === 'trunk') {
      // a 4-step climb, paced by how fast the cat moves; holds still on the trunk
      if (this.vy) this.climbPhase = (this.climbPhase || 0) + Math.abs(this.vy) * (1 / 60) / 7;
      a = 'climb' + (this.vy ? Math.floor(this.climbPhase) % 4 : 1);
    } else if (this.state === 'cling') {
      a = 'cling' + (this.vy < -1 ? Math.floor(t * 7) % 2 : 0);
    } else if (!this.onGround && !this.water) {
      a = this.pouncing || this.vy < -60 ? 'leap' : 'fall';
    } else if (this.hopT > 0) {
      const p = 1 - this.hopT / T.stepHop;      // crouch, spring, stretch over, land
      a = p < 0.2 ? 'crouch0' : p < 0.7 ? 'leap' : 'land';
    }
    else if (this.landT > 0 || this.skidT > 0) a = 'land';
    else if (this.swipeT > 0) a = this.swipeT > T.swipeShow / 2 ? 'paw' : 'paw2';
    else if (this.digging) a = Math.floor(t * 7) % 2 ? 'paw' : 'paw2';
    else if (this.water) {
      // paddling along, or treading water to stay afloat (never sitting down in it)
      const moving = Math.abs(this.vx) > 6 || dir;
      a = moving ? 'swim' + (Math.floor(t * (4 + Math.abs(this.vx) / 25)) % 4) : 'tread' + (Math.floor(t * 2.5) % 4);
    }
    else if (Math.abs(this.vx) > 100) a = 'trot' + (Math.floor(t * (8 + Math.abs(this.vx) / 25)) % 6);
    else if (Math.abs(this.vx) > 6) a = 'walk' + (Math.floor(t * (5 + Math.abs(this.vx) / 14)) % 4);
    else {
      this.idleT += dt;
      if (this.idleT > 5) a = Math.floor(this.idleT * 0.5) % 6 === 5 ? 'sit2' : 'sit';
      else { const c = Math.floor(this.idleT * 2.2) % 8; a = c === 7 ? 'blink' : c % 4 === 1 ? 'idle1' : c % 4 === 3 ? 'idle2' : 'stand'; }
    }
    if (!a.startsWith('sit') && !['stand', 'idle1', 'idle2', 'blink'].includes(a)) this.idleT = 0;
    this.anim = a;
  }

  // Q on a scratching post or a bed. `x` = where the cat's centre should settle.
  startBusy(type, x, face, time = 0) {
    this.state = type; this.busyX = x; this.busyT = time; this.face = face;
    this.vx = 0; this.pouncing = false; this.animT = 0;
  }

  // Scratching or sleeping: stay put; a movement key (or Q again) stops it.
  stepBusy(dt, inp, world, dir) {
    moveX(world, this, approach(this.cx, this.busyX, 60 * dt) - this.cx);
    this.vy = Math.min(this.vy + T.gravity * dt, T.maxFall);
    if (moveY(world, this, this.vy * dt) === 'floor') this.vy = 0;
    this.onGround = grounded(world, this);
    this.peakY = this.y;
    const stop = dir || inp.pressed('left') || inp.pressed('right') || inp.pressed('up');
    if (this.state === 'scratch' || this.state === 'eat' || this.state === 'nuzzle' || this.state === 'shake') {
      const done = { scratch: 'scratched', eat: 'ate', nuzzle: 'nuzzled', shake: 'shook' }[this.state];
      if (this.state === 'shake') this.wet = Math.max(T.shakeKeep, this.wet - dt * (1 - T.shakeKeep) / T.shakeTime);
      this.busyT -= dt;
      if (this.busyT <= 0) { this.state = 'move'; this.events.push({ type: done }); }
      else if (stop) { this.state = 'move'; if (done === 'ate') this.events.push({ type: 'eatStop' }); }
    } else if (stop) { this.state = 'move'; this.events.push({ type: 'wake' }); }
  }

  // Tumble into a little roll (after catching a mouse with a pounce).
  startRoll() {
    this.rollT = T.rollTime;
    this.lockT = T.rollTime;                 // steering waits until the roll is done
    this.vx = this.face * Math.max(110, Math.abs(this.vx));
  }

  // Paw swipe toward a point: returns the hit circle centre.
  swipe(aim) {
    let nx = aim.x - this.cx, ny = aim.y - this.cy;
    const len = Math.hypot(nx, ny) || 1;
    nx /= len; ny /= len;
    if (Math.sign(nx) && this.state === 'move') this.face = Math.sign(nx);
    this.swipeT = T.swipeShow;
    return { x: this.cx + nx * T.swipeReach, y: this.cy + ny * T.swipeReach, nx, ny };
  }

  sprite() { return `cat_${this.anim}${this.face > 0 ? 'R' : 'L'}`; }

  serialize() { return { x: this.x, y: this.y, face: this.face }; }
}
