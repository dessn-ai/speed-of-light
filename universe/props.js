// Things people left at the overlook, and which universe they still work in.
import { place, mul } from './gl.js';
import { LIGHTHOUSE, height } from './land.js';
import { TURN, LAMP, glowing } from './beam.js';
import { ARRIVED, angles } from './clock.js';

const [LX, , LZ] = LIGHTHOUSE, ROCK = height(LX, LZ) - 0.3;
export const WALL = [-4.62, 60, -3.3], TOP = 60.746;
export const CAR = { at: [4.7, 60, -8.4], turn: 0.42 };
export const POLES = [[-0.35, 59.98, -6.4], [1.75, 59.98, -6.4]]; // one for each side of the seam
export const SPOTS = { radio: [-2.62, TOP, -3.36], thermometer: [-2.02, TOP, -3.38], clock: [-1.76, TOP, -3.33], butterfly: [-1.5, TOP, -3.23], bubbles: [-1.06, TOP, -3.36], ring: [-0.74, TOP, -3.24], mug: [-0.36, TOP, -3.32], phone: [-0.373, TOP, -3.2438] };
export const BENCH = { towel: [0.495, 60.4448, -8.3], sunglasses: [0.47, 60.4642, -8.205], suncream: [0.573, 60.4637, -8.19] };
export const AIR = 20; // °C, and it is not going to change

const turned = ([x, y, z], turn, s = 1, rx = 0, rz = 0) => place([x, y, z], turn, s, rx, rz);
// Rotates a part about its own hinge, then puts it where its parent is.
const hinged = (parent, [x, y, z], rx, rz) => mul(parent, mul(place([x, y, z], 0, 1, rx, rz), place([-x, -y, -z])));

// Static prop transforms, computed once instead of every frame.
const M = {
  wall: place(WALL),
  car: turned(CAR.at, CAR.turn),
  rock: turned([LX, ROCK, LZ], 0.4),
  cottage: turned([LX - 4, height(LX - 4, LZ + 37) - 0.25, LZ + 37], 0.5),
  ring: turned(SPOTS.ring, 0.45),
  glass: turned(SPOTS.thermometer, 0.22),
  fly: turned(SPOTS.butterfly, 0.55),
  radio: turned(SPOTS.radio, 0.2),
  mug: turned(SPOTS.mug, 0.5),
  phone: turned(SPOTS.phone, 0.2, 1, -0.349), // leaning back 20°, on the mug
  clock: turned(SPOTS.clock, 0.05, 1, -0.131), // leaning back 7.5°, on its feet
  bubbles: turned(SPOTS.bubbles, 0.3),
  bench: turned([0.55, 60, -8.3], 0.06),
  towel: turned(BENCH.towel, 0.05, 1, 0.031), sunglasses: turned(BENCH.sunglasses, 0.13, 1, 0.031), suncream: turned(BENCH.suncream, -0.16, 0.86, 0.031), // one plank is higher than the other
};
let hoodOpen = null, mercuryModel = null;

// Where the boat is, and where it was when the light you are seeing left it. They only agree if light is quick.
const boatAt = (t) => [72 + 20 * Math.sin(t * 0.0175), Math.sin(t * 0.7) * 0.12, -760];
export function boatSeen(eye, c, now) { let t = now; for (let i = 0; i < 6; i++) t = now - Math.hypot(...boatAt(t).map((v, n) => v - eye[n])) / c; return t; }

export function props(universes, { time, dark, parts, clocks = [time, time], eye = [0, 61.62, 0], flicks = [], hour = 12, official = ARRIVED }) {
  // Seen now, by the light of whenever. One copy will do if both universes agree on when that was.
  const ago = (at, i) => clocks[i] - Math.hypot(...at.map((x, n) => x - eye[n])) / universes[i].c;
  const each = (at, draw) => Math.abs(ago(at, 0) - ago(at, 1)) < 1e-3 ? draw(ago(at, 0)) : [0, 1].forEach((only) => draw(ago(at, only), only));
  const out = [], add = (part, model, extra) => { if (parts[part]) out.push({ part, model, ...extra }); };
  add('wall', M.wall);
  for (const p of ['car_body', 'car_wheels', 'car_tail', 'car_bay']) add(p, M.car);
  add('car_glass', M.car, { glass: true, noShadow: true });
  for (const only of [0, 1]) add('car_lamps', M.car, { only, lit: dark ? glowing(flicks, only, ago(CAR.at, only)) : 0, key: [4e6, 3.3e6, 2.2e6] }); // candela per square metre
  // It starts or it does not. If it does not, someone has already had a look under the bonnet.
  const hood = parts.car_hood ?? {};
  if (hood.pivot && !hoodOpen) hoodOpen = hinged(M.car, hood.pivot, 0, hood.openDeg * Math.PI / 180);
  universes.forEach((u, only) => {
    add('car_hood', u.carStarts ? M.car : hoodOpen, { only, twin: 'car_hood' });
    if (!u.carStarts) add('car_prop', M.car, { only });
  });
  for (const p of ['lighthouse_tower', 'lighthouse_roof']) add(p, M.rock);
  each([LX, ROCK + 20, LZ], (t, only) => add('lighthouse_lens', turned([LX, ROCK, LZ], -TURN * t), { only }));
  add('lighthouse_lantern', M.rock, { glass: true, noShadow: true });
  add('cottage', M.cottage);
  each(boatAt(time), (t0, only) => { const t = boatSeen(eye, universes[only ?? 0].c, clocks[only ?? 0]); add('boat', turned(boatAt(t), 2.4, 1, Math.sin(t * 0.6) * 0.02, 0.07 + Math.sin(t * 0.8) * 0.02), { only, bothSides: true }); });
  add('ring', M.ring);
  // The mercury reads the temperature, unless it is below its own melting point, when it reads whatever it last read.
  const m = parts.thermometer_mercury;
  add('thermometer', M.glass); add('thermometer_glass', M.glass, { glass: true, noShadow: true });
  if (m) {
    if (!mercuryModel) {
      const { scale: k, pivot: [px, py, pz], length } = m, reach = k.yMin + (AIR - k.tMin) / (k.tMax - k.tMin) * (k.yMax - k.yMin) - py;
      const stretch = new Float32Array([1, 0, 0, 0, 0, reach / length, 0, 0, 0, 0, 1, 0, 0, py * (1 - reach / length), 0, 1]);
      mercuryModel = mul(M.glass, stretch);
    }
    add('thermometer_mercury', mercuryModel);
  }
  const wing = 0.42 + 0.34 * Math.sin(time * 0.9) * Math.sin(time * 0.37);
  add('butterfly_body', M.fly);
  for (const [p, way] of [['butterfly_left', -1], ['butterfly_right', 1]]) add(p, hinged(M.fly, parts[p]?.pivot ?? [0, 0, 0], 0, way * wing), { bothSides: true });
  // One metre long, by definition. Which one is a matter of when you ask.
  if (parts.wall) universes.forEach((u, only) => POLES.forEach((at) => add('pole', place(at, 0, [1, Math.max(u.metre, 1e-4), 1]), { only, twin: 'pole' })));
  add('radio', M.radio); add('mug', M.mug); add('phone', M.phone); add('phone_screen', M.phone, { noShadow: true });
  add('bubble_pot', M.bubbles); add('bubble_wand', M.bubbles);
  // Two sets of hands, one for each side, showing what they showed when the light left them.
  const hands = universes.map((u, i) => angles(hour, official[i] - Math.hypot(...SPOTS.clock.map((x, n) => x - eye[n])) / u.c / u.second, u.second));
  add('clock', M.clock); add('clock_face', M.clock, { noShadow: true, hands: hands.flat() });
  ['clock_hour', 'clock_minute', 'clock_second'].forEach((p, n) => { for (const only of [0, 1]) add(p, hinged(M.clock, parts[p]?.pivot ?? [0, 0, 0], 0, -hands[only][n]), { only, noShadow: true }); });
  add('bench', M.bench, { under: true }); add('towel', M.towel, { under: true }); add('suncream', M.suncream); add('sunglasses', M.sunglasses); add('sunglasses_lenses', M.sunglasses, { glass: true, tinted: true, noShadow: true, bothSides: true });
  return out;
}

// Somebody left the lid off. One bubble is still on the wand. It has been there for some time.
export const WAND = [SPOTS.bubbles[0] + 0.012, TOP + 0.1385, SPOTS.bubbles[2] - 0.012];
export function bubbles(time) {
  const out = [[...WAND, 0.034]];
  for (let i = 0; i < 8; i++) {
    const life = 17 + i * 1.7, age = (time + i * 5.3) % life, t = age / life, drift = 0.6 + (i * 0.37) % 0.5, big = Math.min(1, age * 2) * (t > 0.985 ? 0 : 1);
    out.push([WAND[0] + drift * age * 0.21 + Math.sin(age * 0.9 + i) * 0.07, WAND[1] + 0.03 + age * 0.052 + Math.sin(age * 0.6 + i * 2) * 0.05, WAND[2] + age * (0.055 + 0.045 * Math.sin(i * 2.4)) , (0.017 + 0.021 * ((i * 0.618) % 1)) * big]);
  }
  return out;
}

// Ten bands to the metre, on both sides. Same layout as everything in world.bin.
export function pole() {
  const SIDES = 14, BANDS = 10, R = 0.02, data = new DataView(new ArrayBuffer((BANDS * 2 * (SIDES + 1) + SIDES + 2) * 24)), index = []; let n = 0;
  const put = (x, y, z, nx, ny, nz, red) => { const o = n * 24; [x, y, z].forEach((v, i) => data.setFloat32(o + i * 4, v, true)); [nx, ny, nz].forEach((v, i) => data.setInt8(o + 12 + i, Math.round(v * 127))); data.setUint8(o + 15, 255); (red ? [196, 40, 32] : [226, 224, 216]).forEach((v, i) => data.setUint8(o + 16 + i, v)); data.setUint8(o + 19, 12); return n++; };
  const round = (f) => { for (let i = 0; i <= SIDES; i++) { const a = 2 * Math.PI * i / SIDES; f(Math.cos(a), Math.sin(a), i); } };
  for (let b = 0; b < BANDS; b++) { const at = n; for (const y of [b, b + 1]) round((x, z) => put(x * R, y / BANDS, z * R, x, 0, z, b % 2 === 1)); for (let i = 0; i < SIDES; i++) { const p = at + i, q = p + SIDES + 1; index.push(p, q, p + 1, p + 1, q, q + 1); } }
  const top = put(0, 1, 0, 0, 1, 0, true); round((x, z, i) => { put(x * R, 1, z * R, 0, 1, 0, true); if (i) index.push(top, n - 1, n - 2); });
  return { vertices: data.buffer, index: new Uint16Array(index), bounds: { min: [-R, 0, -R], max: [R, 1, R] } };
}

// Things you can point at: which issue they are about, where they are and how big, in metres.
export const POINTS = [
  { id: 'car', at: [4.6, 60.75, -8.3], size: 1.5 }, ...POLES.map(([x, y, z]) => ({ id: 'metre', at: [x, 60.7, z], size: 0.35 })), { id: 'radio', at: [-2.61, 60.81, -3.36], size: 0.11 }, { id: 'mercury', at: [-2.02, 60.86, -3.38], size: 0.11 },
  { id: 'butterfly', at: [-1.5, 60.76, -3.23], size: 0.07 }, { id: 'bubble', at: WAND, size: 0.07 }, { id: 'clock', at: [-1.759, 60.8, -3.309], size: 0.06 }, { id: 'gold', at: [-0.74, 60.78, -3.24], size: 0.05 }, { id: 'phone', at: [-0.375, 60.78, -3.25], size: 0.08 },
  { id: 'suncream', at: [0.52, 60.5, -8.23], size: 0.13 },
  { id: 'lighthouse', at: [LAMP[0], LAMP[1] - 8, LAMP[2]], size: 9 }, { id: 'mountains', at: [12500, 1500, -27000], size: 3200 },
];
