// Health (9 hearts = nine lives, counted in halves) and hunger (10 fish, counted in halves).
import { SURVIVAL as S, CAT } from './tuning.js';

export class Survival {
  constructor() { this.hp = S.maxHp; this.hunger = S.maxHunger; this.starveT = 0; this.regenT = 0; this.hurtT = 0; }

  update(dt, activity, digging, asleep = false, wet = 0, cold = 0) {
    let mul = 1;
    if (activity && S.activeMul[activity]) mul = S.activeMul[activity];
    if (digging) mul = Math.max(mul, S.activeMul.dig);
    mul *= 1 + (S.wetMul - 1) * wet;
    mul *= 1 + (S.coldMul - 1) * cold;
    this.hunger = Math.max(0, this.hunger - S.hungerPerSec * mul * dt);
    this.hurtT = Math.max(0, this.hurtT - dt);
    if (this.hunger <= 0) {
      this.starveT += dt;
      if (this.starveT >= S.starveEvery) { this.starveT = 0; this.damage(1, 'hunger'); }
    } else this.starveT = 0;
    if ((this.hunger >= S.regenAt || (asleep && this.hunger > 2)) && this.hp < S.maxHp) {
      this.regenT += dt;
      if (this.regenT >= (asleep ? S.sleepRegenEvery : S.regenEvery)) { this.regenT = 0; this.hp++; this.hunger = Math.max(0, this.hunger - S.regenCost); }
    } else this.regenT = 0;
  }

  // Damage from a fall of `tiles` tiles (cats land on their feet: short falls are free).
  fallDamage(tiles) {
    const over = tiles - CAT.safeFall;
    return over > 0 ? Math.ceil(over * CAT.fallDamagePerTile) : 0;
  }

  damage(n, cause) { if (n <= 0) return; this.hp = Math.max(0, this.hp - n); this.hurtT = 0.4; this.lastCause = cause; }
  eat(food) { this.hunger = Math.min(S.maxHunger, this.hunger + food); }
  get dead() { return this.hp <= 0; }
  get full() { return this.hunger >= S.maxHunger - 0.5; }

  respawn() { this.hp = S.maxHp; this.hunger = Math.max(this.hunger, S.respawnHunger); this.starveT = 0; }

  serialize() { return { hp: this.hp, hunger: this.hunger }; }
  load(d) { if (d) { this.hp = d.hp; this.hunger = d.hunger; } }
}
