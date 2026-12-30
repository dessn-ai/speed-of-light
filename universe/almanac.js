// Where the Sun, the Moon and the stars are, at 44° north, on the day we deployed.
import { norm, cross, dot, scale, add } from './gl.js';
const LAT = 44 * Math.PI / 180, DEC = -7 * Math.PI / 180;
// East is behind us, north is right, the sea is west.
const POLE = [Math.cos(LAT), Math.sin(LAT), 0];
const spin = (ha, dec) => { // hour angle west of south, declination
  const south = [-Math.sin(LAT), Math.cos(LAT), 0], west = [0, 0, -1];
  return norm(add(add(scale(south, Math.cos(ha) * Math.cos(dec)), scale(west, Math.sin(ha) * Math.cos(dec))), scale(POLE, Math.sin(dec))));
};
export const sunAt = (hour) => spin((hour - 12) * Math.PI / 12, DEC);
export const moonAt = (hour) => spin((hour - 12) * Math.PI / 12 * 0.966 - 1.12, 0.10);
export const poleStar = POLE;
// Turns catalogue directions (x to 0h, z to the pole) into directions from the overlook.
export function sphereAt(hour) {
  const lst = (hour - 12) * Math.PI / 12 - 0.28; // the Sun's right ascension in early March, more or less
  const x = spin(lst, 0), z = POLE, y = cross(z, x);
  return new Float32Array([...x, ...y, ...z]);
}
