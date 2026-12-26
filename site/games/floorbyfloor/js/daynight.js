// The light at an hour of the day (0-24).
import { P, mix } from './palette.js';

const ramp = (x, a, b) => Math.max(0, Math.min(1, (x - a) / (b - a)));

// 0 = full day, 1 = full night
export const nightAmount = (h) => (h < 12 ? 1 - ramp(h, 5, 7.5) : ramp(h, 18.5, 21));
// warm sunrise and sunset colours
export const duskAmount = (h) => Math.max(0, 1 - Math.abs(h - 6.3) / 1.5, 1 - Math.abs(h - 19.3) / 1.7);

export function skyColors(h) {
  const n = nightAmount(h), d = duskAmount(h);
  const day = [P.sky0, P.sky1, P.sky2], dusk = [P.dusk0, P.dusk1, P.dusk2], night = [P.night0, P.night1, P.night2];
  return day.map((c, i) => mix(mix(c, night[i], n), dusk[i], d * 0.85));
}
