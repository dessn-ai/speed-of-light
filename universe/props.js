// Things people left at the overlook, and which universe they still work in.
import { place, mul } from './gl.js';
import { LIGHTHOUSE, height } from './land.js';

const [LX, , LZ] = LIGHTHOUSE, ROCK = height(LX, LZ) - 0.3;
export const WALL = [-4.75, 59.96, -2.75], TOP = 60.75;
export const CAR = { at: [4.7, 60, -8.4], turn: 0.42 };
export const SPOTS = { ring: [-0.95, TOP, -2.72], butterfly: [-1.75, TOP, -2.68], thermometer: [-2.6, TOP, -2.8], bubbles: [-0.45, TOP, -2.8], radio: [-3.4, TOP, -2.8], mug: [-0.62, TOP, -2.6] };

const turned = ([x, y, z], turn, s = 1, rx = 0, rz = 0) => place([x, y, z], turn, s, rx, rz);
// Rotates a part about its own hinge, then puts it where its parent is.
const hinged = (parent, [x, y, z], rx, rz) => mul(parent, mul(place([x, y, z], 0, 1, rx, rz), place([-x, -y, -z])));

export function props(universes, { time, hour, parts }) {
  const out = [], add = (part, model, extra) => { if (parts[part]) out.push({ part, model, ...extra }); };
  const car = turned(CAR.at, CAR.turn), dark = hour > 18.2 || hour < 6.4, key = [1.0, 0.86, 0.62];
  add('wall', place(WALL));
  for (const p of ['car_body', 'car_wheels', 'car_tail', 'car_bay']) add(p, car);
  add('car_glass', car, { glass: true, noShadow: true });
  add('car_lamps', car, { lit: 1 });
  // It starts or it does not. If it does not, someone has already had a look under the bonnet.
  const hood = parts.car_hood ?? {};
  universes.forEach((u, only) => {
    add('car_hood', u.carStarts ? car : hinged(car, hood.pivot, 0, hood.openDeg * Math.PI / 180), { only, twin: 'car_hood' });
    if (!u.carStarts) add('car_prop', car, { only });
  });
  const rock = turned([LX, ROCK, LZ], 0.4);
  for (const p of ['lighthouse_tower', 'lighthouse_lens', 'lighthouse_roof']) add(p, rock);
  add('lighthouse_lantern', rock, { glass: true, noShadow: true });
  add('cottage', turned([LX + 16, height(LX + 16, LZ + 13) - 0.4, LZ + 13], 0.9));
  add('boat', turned([74 + time * 0.35 % 40, Math.sin(time * 0.7) * 0.12, -430], 2.4, 1, Math.sin(time * 0.6) * 0.02, 0.07 + Math.sin(time * 0.8) * 0.02), { bothSides: true });
  add('ring', turned(SPOTS.ring, 0.5));
  add('thermometer', turned(SPOTS.thermometer, 0.25)); add('thermometer_mercury', turned(SPOTS.thermometer, 0.25));
  const wing = 0.35 + 0.28 * Math.sin(time * 1.1) + 0.12 * Math.sin(time * 2.9), fly = turned(SPOTS.butterfly, -0.7);
  add('butterfly_body', fly);
  for (const [p, way] of [['butterfly_left', 1], ['butterfly_right', -1]]) add(p, hinged(fly, parts[p]?.pivot ?? [0, 0, 0], 0, 0, way * wing), { bothSides: true });
  for (const p of ['radio', 'mug']) add(p, turned(SPOTS[p], p === 'mug' ? 0.8 : -0.3));
  add('bubble_wand', turned(SPOTS.bubbles, 0.3)); add('pot', turned(SPOTS.bubbles, 0.3));
  add('bench', turned([-0.2, 60, -7.6], 0.12));
  return out;
}
