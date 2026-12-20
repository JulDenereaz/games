// Time of day. clock goes 0 → 1 over one day: 0 = sunrise.
//   0.00-0.45 day · 0.45-0.55 dusk · 0.55-0.90 night · 0.90-1.00 dawn
import { P, mix } from './palette.js';

const ramp = (x, a, b) => Math.max(0, Math.min(1, (x - a) / (b - a)));

// 0 = full day, 1 = full night
export function nightAmount(c) {
  if (c < 0.45) return 0;
  if (c < 0.55) return ramp(c, 0.45, 0.55);
  if (c < 0.9) return 1;
  return 1 - ramp(c, 0.9, 1);
}

// warm sunrise / sunset colours, strongest halfway through dusk and dawn
export function duskAmount(c) {
  const d = (x, m) => Math.max(0, 1 - Math.abs(x - m) / 0.06);
  return Math.max(d(c, 0.5), d(c, 0.95), d(c, -0.05), d(c, 1.05));
}

export function skyColors(c) {
  const n = nightAmount(c), d = duskAmount(c);
  const day = [P.sky0, P.sky1, P.sky2], dusk = [P.dusk0, P.dusk1, P.dusk2], night = [P.night0, P.night1, P.night2];
  return day.map((col, i) => mix(mix(col, night[i], n), dusk[i], d * 0.85));
}

export const isNight = (c) => nightAmount(c) > 0.5;
