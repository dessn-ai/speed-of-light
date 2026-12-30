// Where things are. Metres, y up, looking out to sea along -z. The overlook is 60 m up.
import { noise, fbm, ridges, random } from './noise.js';
import { clamp, smooth, mix } from './gl.js';

export const EYE = [0, 61.62, 0];
export const LIGHTHOUSE = [-94, 0, -272];
const EARTH = 6360000;

const segment = (x, z, ax, az, bx, bz) => {
  const px = x - ax, pz = z - az, dx = bx - ax, dz = bz - az, t = clamp((px * dx + pz * dz) / (dx * dx + dz * dz));
  return [Math.hypot(px - dx * t, pz - dz * t), t];
};

// Where the cars go: under about 0.5 is gravel.
const layby = (x, z) => Math.hypot((x - 5.4) / 14, (z + 4.4) / 12.5);

// Height of the headland, in metres above the sea. They levelled the site before they built the lighthouse.
let site = null;
export function height(x, z) {
  const off = Math.hypot(x - LIGHTHOUSE[0], z - LIGHTHOUSE[2]); if (off > 24) return wild(x, z);
  return mix(wild(x, z), site ??= wild(LIGHTHOUSE[0], LIGHTHOUSE[2]), smooth(24, 13, off));
}
function wild(x, z) {
  const wobble = fbm(x / 55, z / 55, 5) * 26 + fbm(x / 11, z / 11, 3) * 3.2;
  // Metres inland from the main cliff edge, and from the edge of the point the lighthouse is on.
  const main = z + 31 + wobble * 0.8 - 0.0016 * Math.max(0, x - 40) ** 2 - 0.0005 * Math.min(0, x + 30) ** 2;
  const [d, t] = segment(x, z, -58, -40, LIGHTHOUSE[0], LIGHTHOUSE[2]);
  const point = mix(34, 25, t) - d + wobble * 0.55;
  const top = 60 - 0.0085 * Math.max(0, -z - 10) ** 2 + (fbm(x / 60 + 3, z / 60, 4) * 6 - 0.8) * smooth(10, 40, Math.hypot(x, z + 4)) + 0.0011 * Math.max(0, x - 19) ** 2 * smooth(-30, 10, z) - 7.5 * smooth(-7, -46, x) * smooth(6, -14, z);
  const pointTop = mix(45, 29, smooth(0, 1, t)) + fbm(x / 30, z / 30 + 9, 4) * 5 * smooth(0, 12, Math.hypot(x - LIGHTHOUSE[0], z - LIGHTHOUSE[2]) - 14);
  const cliff = (inland) => smooth(-1, 15, inland) * 0.86 + smooth(6, 34, inland) * 0.14;
  const a = cliff(main) * top, b = cliff(point) * pointTop, k = 5;
  let h = Math.max(a, b) + Math.max(0, k - Math.abs(a - b)) ** 2 / (4 * k);
  h += (ridges(x / 24, z / 24, 4) - 0.5) * 7 * (1 - Math.abs(2 * clamp(h / Math.max(top, 1)) - 1)); // crags on the way down
  // The lay-by, which the council levelled.
  const flat = smooth(15, 7, Math.hypot((x - 2) * 0.62, z + 3.6));
  h -= 5 * smooth(6, -4, h);
  return mix(h < 3 ? h * 2.2 - 3.6 : h, 60, flat); // it doesn't do beaches
}

// Across the bay, in metres. Hills, then mountains.
export function farHeight(x, z) {
  const X = x / 1000, Z = z / 1000, r = Math.hypot(X, Z), bearing = Math.atan2(X, -Z) * 57.2958;
  const n = fbm(X / 9 + 5.2, Z / 9 + 1.3, 5);
  const inland = smooth(-9, 7, bearing + n * 24 - 34 * smooth(9, 3.2, r) + 8 * smooth(20, 40, r)) * smooth(3.0, 5.2, r + n);
  const rise = smooth(4.5, 30, r + n * 5) * smooth(-9, 12, bearing + n * 12);
  const hills = 30 + ridges(X / 3.1 + 4, Z / 3.1, 6) ** 1.2 * 620 * smooth(3.2, 10, r) * (0.55 + n);
  const peaks = ridges(X / 13 + 2.6, Z / 13 + 7.9, 8) ** 1.35 * 3900 * rise;
  // One island, for the horizon's sake.
  const island = Math.max(0, 1 - Math.hypot((bearing + 17.5) / 3.3, (r - 21) / 1.5) + fbm(X, Z, 5) * 0.55) * 340;
  return Math.max(inland * (hills + peaks) - 30, island - 12);
}

function grid(rows, cols, at, colour, heightAt, seabed) {
  const n = rows * cols, position = new Float32Array(n * 3), normal = new Float32Array(n * 3), paint = new Uint8Array(n * 4), blendOf = new Float32Array(n * 2), flat = new Float32Array(n);
  for (let j = 0, i = 0; j < rows; j++) for (let k = 0; k < cols; k++, i++) {
    const [x, z] = at(j / (rows - 1), k / (cols - 1)), h = heightAt(x, z);
    flat[i] = h; position.set([x, h - (x * x + z * z) / (2 * EARTH), z], i * 3);
  }
  for (let j = 0, i = 0; j < rows; j++) for (let k = 0; k < cols; k++, i++) {
    const l = k ? i - 1 : i, r = k < cols - 1 ? i + 1 : i, u = j ? i - cols : i, d = j < rows - 1 ? i + cols : i, p = position;
    const ax = p[r * 3] - p[l * 3], ay = p[r * 3 + 1] - p[l * 3 + 1], az = p[r * 3 + 2] - p[l * 3 + 2], bx = p[d * 3] - p[u * 3], by = p[d * 3 + 1] - p[u * 3 + 1], bz = p[d * 3 + 2] - p[u * 3 + 2];
    const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, s = 1 / (Math.hypot(nx, ny, nz) || 1);
    normal.set([nx * s, ny * s, nz * s], i * 3); const c = colour(p[i * 3], p[i * 3 + 2], flat[i], ny * s); paint.set(c.slice(0, 4), i * 4); blendOf.set([c[4] ?? 0, c[5] ?? 0], i * 2);
  }
  const index = new Uint32Array((rows - 1) * (cols - 1) * 6), dry = (...at) => at.some((v) => flat[v] > seabed); let i = 0;
  for (let j = 0; j < rows - 1; j++) for (let k = 0; k < cols - 1; k++) { // nobody is ever going to see the bottom of the sea
    const a = j * cols + k, b = a + 1, c = a + cols, d = c + 1;
    if (dry(a, b, c)) { index[i++] = a; index[i++] = b; index[i++] = c; } if (dry(b, d, c)) { index[i++] = b; index[i++] = d; index[i++] = c; }
  }
  return { position, normal, paint, blend: blendOf, index: index.subarray(0, i) };
}
// Colours are stored as sqrt(albedo), like everything else in the scene. Alpha is the material.
const paint = (r, g, b, m) => [Math.sqrt(clamp(r)) * 255, Math.sqrt(clamp(g)) * 255, Math.sqrt(clamp(b)) * 255, m];
const blend = (a, b, t) => a.map((v, i) => mix(v, b[i], t));

const RINGS = 260, SPOKES = 488;
const spot = (j, k) => { const r = j ? 0.6 * (1250 / 0.6) ** (j ** 0.92) : 0, a = (k * 2 - 1) * Math.PI; return [Math.sin(a) * r, -Math.cos(a) * r]; }; // all the way round and right up to your feet, now that they move
// How high the ground is once it has been made of triangles. A long way from the car that isn't the same thing, and grass planted at the right height is mostly underneath.
const corners = new Map();
export function ground(x, z) {
  const j = clamp((Math.log(Math.max(Math.hypot(x, z), 0.61) / 0.6) / Math.log(1250 / 0.6)) ** (1 / 0.92), 0, 0.999) * (RINGS - 1), k = (Math.atan2(x, -z) / Math.PI + 1) / 2 * (SPOKES - 1), J = Math.floor(j), K = Math.min(Math.floor(k), SPOKES - 2);
  const at = (j, k) => { const id = j * SPOKES + k; let p = corners.get(id); if (!p) { const [x, z] = spot(j / (RINGS - 1), k / (SPOKES - 1)); corners.set(id, p = [x, height(x, z), z]); } return p; };
  const b = at(J, K + 1), c = at(J + 1, K), a = j - J + k - K < 1 ? at(J, K) : at(J + 1, K + 1), ux = b[0] - a[0], uz = b[2] - a[2], vx = c[0] - a[0], vz = c[2] - a[2], px = x - a[0], pz = z - a[2], d = ux * vz - uz * vx;
  return a[1] + (b[1] - a[1]) * (px * vz - pz * vx) / d + (c[1] - a[1]) * (ux * pz - uz * px) / d;
}

export function nearLand() {
  const land = grid(RINGS, SPOKES, spot, (x, z, h, up) => {
    const patch = fbm(x / 9, z / 9, 4), broad = fbm(x / 60, z / 60, 3);
    const grass = blend([0.070, 0.098, 0.026], [0.150, 0.138, 0.052], clamp(0.42 + broad * 0.9 + patch * 0.7));
    const rock = blend([0.150, 0.135, 0.118], [0.27, 0.24, 0.20], clamp(0.5 + fbm(x / 6, h / 3, 4)));
    const steep = smooth(0.86, 0.62, up + patch * 0.10), wet = smooth(5, 1, h);
    const gravel = smooth(0.60, 0.46, layby(x, z) + patch * 0.10);
    let c = blend(grass, rock, steep);
    c = blend(c, [0.29, 0.262, 0.222], gravel * (1 - steep));
    c = blend(c, c.map((v) => v * 0.35), wet);
    return [...paint(...c, 13), steep, gravel * (1 - steep)];
  }, height, -0.6);
  for (const [part, n] of [['normal', 3], ['paint', 4], ['blend', 2]]) land[part].copyWithin(0, 488 * n, 976 * n); // a point has no slope of its own
  return land;
}

// Bearings in radians. Nobody used to look past 1.12.
export function farLand(from = -0.62, to = 1.12, cols = 640) {
  return grid(330, cols, (j, k) => {
    const r = 2600 * (92000 / 2600) ** j, a = mix(from, to, k);
    return [Math.sin(a) * r, -Math.cos(a) * r];
  }, (x, z, h, up) => {
    const n = fbm(x / 900, z / 900, 5), low = blend([0.026, 0.040, 0.017], [0.098, 0.098, 0.040], clamp(0.34 + n * 1.5 + fbm(x / 210, z / 210, 3) * 0.8));
    const rock = blend([0.115, 0.105, 0.098], [0.19, 0.175, 0.16], clamp(0.5 + fbm(x / 500, z / 500, 4)));
    let c = blend(low, rock, clamp(smooth(500, 1150, h + n * 500) + smooth(0.86, 0.68, up)));
    c = blend(c, [0.80, 0.82, 0.84], smooth(1450, 1900, h + n * 700) * smooth(0.50, 0.74, up));
    return paint(...c, 15);
  }, farHeight, -4);
}

// The sea bends away with the Earth, which is why there is a horizon.
export function sea() {
  const rows = 120, cols = 266, position = new Float32Array(rows * cols * 3), index = [];
  for (let j = 0, i = 0; j < rows; j++) for (let k = 0; k < cols; k++, i++) {
    const r = 20 * (110000 / 20) ** (j / (rows - 1)), a = (k / (cols - 1) * 2 - 1) * Math.PI;
    position.set([Math.sin(a) * r, -(r * r) / (2 * EARTH), -Math.cos(a) * r], i * 3);
    if (j < rows - 1 && k < cols - 1) index.push(i, i + 1, i + cols, i + 1, i + cols + 1, i + cols);
  }
  return { position, index: new Uint32Array(index) };
}

// Grass: x, y, z, facing, height, dryness, phase per blade.
export function grass(count) {
  const r = random(7), out = new Float32Array(count * 8);
  let n = 0, tries = 0;
  while (n < count && tries++ < count * 30) {
    const near = r() < 0.72, a = (r() * 2 - 1) * 1.15, d = near ? 3.2 + 15 * r() ** 0.85 : 14 + 52 * r() ** 0.8;
    const x = Math.sin(a) * d, z = -Math.cos(a) * d;
    const patch = fbm(x / 9, z / 9, 4);
    if (layby(x, z) + patch * 0.10 < 0.53 + r() * 0.07) continue;
    if (z > -3.65 && x > -9.3 && x < 0) continue; // the wall
    const tuft = fbm(x / 1.7 + 40, z / 1.7, 3); if (r() > 0.85 + tuft * 1.2) continue;
    const y = height(x, z); if (y < 38) continue;
    out.set([x, y - 0.02, z, r() * 6.283, (0.10 + 0.17 * r() ** 1.8) * (1 + tuft * 1.3) * (near ? 1 : 1.3), clamp(0.42 + fbm(x / 60, z / 60, 3) * 0.9 + patch * 0.7 + (r() - 0.5) * 0.5), r(), near ? 1.35 : 2.6], n * 8);
    n++;
  }
  return out.subarray(0, n * 8);
}

// One square of sea surface that repeats: slope x, slope z and slope², so distant water
// knows how rough it is without anyone having to look.
export function waves(size, seed, chop) {
  const r = random(seed), sx = new Float32Array(size * size), sz = new Float32Array(size * size);
  const table = new Float32Array(size), W = Math.PI * 2 / size;
  for (let w = 0; w < 90; w++) {
    const k = 1.5 * 40 ** (w / 90), a = 0.35 + (r() + r() + r() - 1.5) * 1.5;
    const kx = Math.round(k * Math.cos(a)), kz = Math.round(k * Math.sin(a)), kk = Math.hypot(kx, kz);
    if (!kk) continue;
    const slope = chop * kk ** -0.35 * (0.6 + 0.8 * r()), phase = r() * 6.283;
    for (let y = 0; y < size; y++) {
      const base = phase + kz * y * W;
      for (let x = 0; x < size; x++) {
        const c = Math.cos(base + kx * x * W) * slope;
        sx[y * size + x] += c * kx / kk; sz[y * size + x] += c * kz / kk;
      }
    }
  }
  const out = new Float32Array(size * size * 4);
  for (let i = 0; i < size * size; i++) out.set([sx[i], sz[i], sx[i] ** 2 + sz[i] ** 2, 0], i * 4);
  return out;
}
