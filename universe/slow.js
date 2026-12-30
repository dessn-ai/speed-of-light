// Below 0.4×, where light is something you wait for. The slider, a crane, a bicycle and a light switch.
import { clamp, mix, smooth } from './gl.js';
import { farLand, ground as turf, height } from './land.js';
import { fbm, random } from './noise.js';
import { LAMP } from './beam.js';
import { aberrate, boost } from './relativity.js';

const C = 299792458, DEG = Math.PI / 180;

// ---- the slider ----
// Logarithmic, in three stretches. The interesting physics is near c and the interesting pictures are eight zeros
// away, and nobody needs to spend long in between.
const STOPS = [[0, 3 / C], [320, 90000 / C], [420, 0.4], [1000, 6]];
export const MOCKED = 0.4;
export function toSlider(k) {
  let i = 0; while (i < STOPS.length - 2 && k > STOPS[i + 1][1]) i++;
  const [a, ka] = STOPS[i], [b, kb] = STOPS[i + 1]; return mix(a, b, Math.log(k / ka) / Math.log(kb / ka));
}
export function fromSlider(s) {
  let i = 0; while (i < STOPS.length - 2 && s > STOPS[i + 1][0]) i++;
  const [a, ka] = STOPS[i], [b, kb] = STOPS[i + 1]; return ka * (kb / ka) ** ((s - a) / (b - a));
}
// Speeds people have been at.
export const TICKS = [['Bike', 6], ['Car', 31], ['Sound', 343], ['Orbit', 7660]].map(([name, v]) => [name, v / C]);
export const speed = (k) => k * C < 1000 ? `${Number((k * C).toPrecision(3))} m/s` : `${Math.round(Number((k * C).toPrecision(4))).toLocaleString('en-US')} m/s`;

// ---- the crane ----
// Looking down from the overlook a beam is a line, whatever shape it is. So go up.
const UP = [62, 480, 420];
export const CRANE = { x: UP[0], y: UP[1], z: UP[2], yaw: Math.atan2(LAMP[0] - UP[0], UP[2] - LAMP[2]) / DEG, pitch: -26, fov: 58, near: 4 };
export const LATE = 3 / C, DUSK = 18.75, OUTING = 16.4;
export const rise = (k) => smooth(410, 250, toSlider(k));
// Phones look further down, because the bottom half of a phone is controls.
export const between = (home, k, upright) => { const t = rise(k), o = {}, to = { ...CRANE, pitch: CRANE.pitch - (upright ? 8 : 0) }; for (const key in home) o[key] = mix(home[key], to[key], t); return o; };

// ---- the bicycle ----
// Along the cliff to the lighthouse, 250 metres. There is no fence. The lighthouse is always eight degrees to the left of
// where you're going, because then the one that's there and the one you can see don't get in each other's way.
const POINTS = [[-12, -5], [-26, -9], [-40, -15], [-51, -26], [-57, -42], [-57.5, -62], [-58.3, -82], [-59.9, -110], [-61.8, -135], [-64.6, -161.7], [-68.2, -187], [-72.5, -211], [-77.5, -233], [-82.5, -249]];
const curve = (p, q, r, s, t) => 0.5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - s) * t * t + (3 * q - p - 3 * r + s) * t ** 3);
let road = null;
export function path() {
  if (road) return road; const at = [];
  for (let i = 0; i < POINTS.length - 1; i++) for (let j = 0; j < 24; j++) {
    const [p, q, r, s] = [-1, 0, 1, 2].map((d) => POINTS[clamp(i + d, 0, POINTS.length - 1)]); at.push([0, 1].map((n) => curve(p[n], q[n], r[n], s[n], j / 24)));
  }
  const ground = at.map(([x, z]) => height(x, z));
  const level = at.map((_, i) => { let sum = 0, n = 0; for (let j = -14; j <= 14; j++) if (ground[i + j] !== undefined) { const w = 15 - Math.abs(j); sum += ground[i + j] * w; n += w; } return Math.max(sum / n, ground[i] - 0.25); });
  // Distance along the road, hills included. Measured on a flat map, the bicycle was doing 1.13 c downhill.
  let along = 0; road = at.map(([x, z], i) => { if (i) along += Math.hypot(x - at[i - 1][0], level[i] - level[i - 1], z - at[i - 1][1]); return { along, x, z, y: level[i] }; });
  return road;
}
export const LENGTH = () => path().at(-1).along;
function where(s) {
  const r = path(); let i = 1; while (i < r.length - 1 && r[i].along < s) i++;
  const a = r[i - 1], b = r[i], t = clamp((s - a.along) / (b.along - a.along)); return { x: mix(a.x, b.x, t), y: mix(a.y, b.y, t) + 1.55, z: mix(a.z, b.z, t) };
}
// Which way you are going, exactly, for the physics. And roughly, for your neck.
function direction(s) { const r = path(); let i = 1; while (i < r.length - 1 && r[i].along < s) i++; const a = r[i - 1], b = r[i], n = b.along - a.along; return [(b.x - a.x) / n, (b.y - a.y) / n, (b.z - a.z) / n]; }
export function heading(s) { const a = where(clamp(s - 5, 0, LENGTH())), b = where(clamp(s + 5, 0, LENGTH())), n = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z); return [(b.x - a.x) / n, (b.y - a.y) / n, (b.z - a.z) / n]; }

// Grass either side of it, in the same form as land.js grows it, and which way the ground slopes. In order of appearance, so only the part near you is ever drawn.
export function verges(count) {
  const p = [...path()], end = p.at(-1), left = Math.hypot(LAMP[0] - end.x, LAMP[2] - end.z), LONG = end.along + left + 14; // the road stops, the grass doesn't
  for (let d = 2; d <= left + 16; d += 2) p.push({ along: end.along + d, x: end.x + (LAMP[0] - end.x) * d / left, z: end.z + (LAMP[2] - end.z) * d / left });
  const r = random(8), size = 10, out = new Float32Array(count * size), metres = []; let n = 0, i = 1;
  for (let tries = 0; n < count && tries < count * 1.6; tries++) {
    const along = tries / (count * 1.6) * LONG; while (i < p.length - 1 && p[i].along < along) i++; while (metres.length <= along) metres.push(n);
    const a = p[i], b = p[i - 1], l = Math.hypot(a.x - b.x, a.z - b.z) || 1, near = r() < 0.8;
    const off = (r() < 0.5 ? -1 : 1) * (near ? 5.5 * r() ** 1.15 : 5 + 13 * r()), x = a.x - (a.z - b.z) / l * off + (r() - 0.5) * 1.6, z = a.z + (a.x - b.x) / l * off + (r() - 0.5) * 1.6;
    const tuft = fbm(x / 1.7 + 40, z / 1.7, 3); if (r() > 0.75 + tuft * 1.4) continue;
    if (Math.hypot(x - LAMP[0], z - LAMP[2]) < 5.6) continue; const y = turf(x, z), e = (turf(x + 0.6, z) - y) / 0.6, s = (turf(x, z + 0.6) - y) / 0.6; if (y < 24 || Math.hypot(e, s) > 1.1) continue;
    out.set([x, y - 0.03, z, r() * 6.283, (0.08 + 0.17 * r() ** 1.8) * (1 + tuft * 1.3) * (near ? 1 : 1.3), clamp(0.42 + fbm(x / 60, z / 60, 3) * 0.9 + fbm(x / 9, z / 9, 4) * 0.7 + (r() - 0.5) * 0.5), r(), near ? 1.5 : 2.6, e, s], n++ * size);
  }
  return { blades: out.slice(0, n * size), size, metres: [...metres, n] };
}
export const stretch = (metres) => (from, to) => { const at = (s) => s < 0 ? 0 : metres[Math.floor(s)] ?? metres.at(-1); return [at(from), at(to) - at(from)]; };
export const roadside = () => ({ mesh: farLand(1.12, 3.0, 170), ...verges(41000) });

// You pedal the way you always do, and it always feels like eight metres a second: by your own watch, that is the
// road you cover, in either universe. By anyone else's you are only ever approaching c, and your watch is slow.
export const RIDE = 46; // degrees
const EFFORT = 8, SETOFF = 62; // from the first place you can see where you're going
export function bicycle() {
  const b = { on: false, pedalling: false, dusk: false, s: 0, effort: 0, mine: 0, theirs: 0, arrived: false, rest: 0 };
  return Object.assign(b, {
    start(from = SETOFF, dusk = false, rolling = from > SETOFF) { if (!b.on || b.arrived) Object.assign(b, { s: from, dusk, effort: rolling ? EFFORT : 0, mine: 0, theirs: 0, arrived: false }); b.on = b.pedalling = true; },
    stop() { b.pedalling = false; },
    off() { Object.assign(b, { on: false, pedalling: false, effort: 0 }); },
    // Returns how much each universe's clock moved while yours moved by dt.
    ride(dt, light, k, still) {
      if (!b.on) return [dt, dt];
      const left = LENGTH() - b.s, want = b.pedalling ? Math.min(EFFORT, Math.sqrt(Math.max(0, left - 0.3) * 2.2) + 0.12) : 0;
      b.effort += (want - b.effort) * (still ? 1 : 1 - Math.exp(-dt / (b.pedalling ? 1.6 : 1.1))); if (b.effort < 0.3 && !b.pedalling) b.effort = 0; // there are brakes
      const v = light.cycling(b.effort, light.c * k), g = 1 / Math.sqrt(1 - v * v);
      if (!still) { b.s = Math.min(LENGTH(), b.s + b.effort * dt); if (!b.arrived) { b.mine += dt; b.theirs += dt * g; } }
      if (left < 0.3) { b.arrived = true; b.pedalling = false; b.effort = 0; } b.rest = b.arrived ? b.rest + dt : 0;
      return [dt, dt * g];
    },
    // Where the lighthouse is, where it looks, and how many times further away it looks.
    pair(light, k) {
      const p = where(b.s), to = [LAMP[0] - p.x, 0, LAMP[2] - p.z], far = Math.hypot(...to), n = to.map((x) => x / far), h = heading(b.s), v = light.cycling(b.effort, light.c * k), go = h.map((x) => x * v), seen = aberrate(n, go);
      const up = [LAMP[0] - p.x, LAMP[1] - p.y, LAMP[2] - p.z], way = Math.hypot(...up), at = (d) => [p.x + d[0] * way, p.y + d[1] * way, p.z + d[2] * way], top = up.map((x) => x / way); // and where to point at it
      return { v, far, n, seen, tops: [at(top), at(aberrate(top, direction(b.s).map((x) => x * v)))], times: (1 + n[0] * go[0] + n[2] * go[2]) / Math.sqrt(1 - v * v) };
    },
    // The seam goes between the two of them. When you stop, that's down the middle of it. While you're pedalling it keeps off the real one,
    // because half a lighthouse is a poor thing to aim for.
    camera(look, light, k, seam) {
      const p = where(b.s), h = heading(b.s), { v, far, n, seen, times } = b.pair(light, k), [a, z] = [n, seen].map((d) => Math.atan2(d[0], -d[2]) / DEG), half = Math.atan(3 / far) / DEG, middle = (a + half + z - half / times) / 2, off = Math.max(0, a + half * 1.7 - middle) * (b.pedalling ? 1 : smooth(0.1, 0.5, v));
      return { ...p, yaw: (b.dusk ? z : middle + off) - seam + look[0], // after dark it's the small one you came to see
        pitch: clamp(Math.asin(h[1]) / DEG * 0.35 - 3.5 + look[1], -60, 60), fov: RIDE, near: 0.25 };
    },
    velocity(light, k) { const v = light.cycling(b.effort, light.c * k); return v > 1e-3 ? direction(b.s).map((x) => x * v) : null; },
  });
}
// Your eyes adapt to going that fast, though not all the way.
export const squint = (go, forward) => { if (!go) return 1; const v = Math.hypot(...go), cos = (go[0] * forward[0] + go[1] * forward[1] + go[2] * forward[2]) / v, was = (cos - v) / (1 - v * cos); return Math.max(boost(v, was), 0.25) ** -0.72; };

const seconds = (t) => t < 90 ? `${Math.round(t)} seconds` : `${Math.floor(t / 60)}m ${String(Math.round(t % 60)).padStart(2, '0')}s`;
export const reading = (b) => [seconds(b.mine), seconds(b.theirs)];
export function rideCaption(b, light, k, soon = k) {
  const v = light.cycling(b.effort, light.c * k), g = 1 / Math.sqrt(1 - v * v);
  if (b.arrived) return b.theirs - b.mine > 1 ? `That took you ${seconds(b.mine)}. The clocks along the road say ${seconds(b.theirs)}.` : `That took ${seconds(b.mine)}, and everybody agrees.`;
  if (!b.pedalling && !b.effort && b.mine > 4 && light.c * k < 40) return 'You’ve stopped. The lighthouse was never that far away.';
  if (v < 1e-3) return b.pedalling && b.effort < 7 ? `Light does ${speed(soon)} here. You usually do eight.` : 'You are not doing a noticeable fraction of the speed of light.';
  const { far, times } = b.pair(light, k), metres = Math.round(far / 5) * 5, t = b.mine, says = v > 0.6 && b.pedalling && (b.dusk ? t > 6.5 && t < 14 && 'Those are the lamp’s last few turns. They haven’t got very far.' : t > 6 && t < 11.5 ? 'Cycle into rain and it comes at you from in front. So does light. The whole view bunches up ahead of you, so it all looks smaller.' : t > 11.5 && t < 16 ? 'That isn’t snow. It’s grass, in infrared.' : null);
  return says || `You’re doing ${(v * 100).toFixed(v > 0.9 ? 1 : 0)}% of the speed of light. ${times < 1.03 || far < 40 ? `Your watch is running ${g < 1.095 ? `${((1 - 1 / g) * 100).toFixed(1)}%` : `${g.toFixed(1)}×`} slow.` : `The lighthouse is ${metres} metres away and looks like ${Math.max(metres, Math.round(metres * times / 10) * 10)}.`}`;
}
// Standing back a little, so the car is on the right and its lights have somewhere to go.
export const LAMPLIGHT = { x: 0.9, y: 62.5, z: 1.4, yaw: -13, pitch: -11, fov: 58, near: 0.25 };
