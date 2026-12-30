// The map on the phone. Same height() as the headland, so it is a map of here. node media/map.mjs, if the council moves anything.
import { writeFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import { height, LIGHTHOUSE } from '../universe/land.js';
import { path } from '../universe/slow.js';
import { MAP } from '../universe/phone.js';
import { clamp, mix, smooth } from '../universe/gl.js';

const { w, h, metres, here } = MAP, rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), blend = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
const SEA = rgb('#9bcde2'), LOW = rgb('#dfe6c6'), HIGH = rgb('#eef0dc'), CLIFF = rgb('#c3b894'), LINE = rgb('#b9b78f'), CASING = rgb('#c4c2b2'), ROAD = rgb('#ffffff'), TRACK = rgb('#8f7a55'), ROOF = rgb('#a9a498');

// North is up, so the sea is on the left. In the scene, north is +x and the sea is −z.
const world = (px, py) => [here.world[0] + (here.at[1] - py) * metres, here.world[1] + (px - here.at[0]) * metres];
const W = w + 2, H = h + 2, ground = new Float32Array(W * H);
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) ground[j * W + i] = height(...world(i - 0.5, j - 0.5));
// Only what you can walk to from the car. There are some rocks out there that are really a rounding error.
const dry = new Uint8Array(W * H), todo = [(Math.round(here.at[1]) + 1) * W + Math.round(here.at[0]) + 1];
while (todo.length) { const at = todo.pop(); if (dry[at] || ground[at] <= 0) continue; dry[at] = 1; const i = at % W; if (i) todo.push(at - 1); if (i < W - 1) todo.push(at + 1); if (at >= W) todo.push(at - W); if (at < W * (H - 1)) todo.push(at + W); }
const coast = (at) => dry[at] || dry[at - 1] || dry[at + 1] || dry[at - W] || dry[at + W];

const along = (points) => { let sum = 0; return points.map((p, i) => { if (i) sum += Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1]); return [...p, sum]; }); };
const spline = (c) => { const out = []; for (let i = 0; i < c.length - 1; i++) for (let k = 0; k < 16; k++) { const [p, q, r, s] = [-1, 0, 1, 2].map((d) => c[clamp(i + d, 0, c.length - 1)]), t = k / 16; out.push([0, 1].map((n) => 0.5 * (2 * q[n] + (r[n] - p[n]) * t + (2 * p[n] - 5 * q[n] + 4 * r[n] - s[n]) * t * t + (3 * q[n] - p[n] - 3 * r[n] + s[n]) * t ** 3))); } return out; };
// Somebody must have driven here.
const road = along(spline([[-300, 96], [-210, 78], [-120, 46], [-50, 18], [4, 5], [58, 15], [120, 52], [190, 104], [280, 150]]));
const track = along(path().map(({ x, z }) => [x, z]));
const to = (line, x, z) => { let best = 1e9, at = 0; for (let i = 1; i < line.length; i++) { const [ax, az, s] = line[i - 1], dx = line[i][0] - ax, dz = line[i][1] - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)), d = Math.hypot(x - ax - dx * t, z - az - dz * t); if (d < best) { best = d; at = s + t * Math.hypot(dx, dz); } } return [best, at]; };
const cover = (d) => clamp(0.5 - d / metres); // how much of a pixel something is in, d metres inside its edge being negative

const rows = Buffer.alloc((w * 3 + 1) * h);
for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
  const at = (j + 1) * W + i + 1, y = ground[at], gx = (ground[at + 1] - ground[at - 1]) / (2 * metres), gy = (ground[at + W] - ground[at - W]) / (2 * metres), slope = Math.hypot(gx, gy), [x, z] = world(i, j);
  let c = blend(LOW, HIGH, smooth(15, 62, y)); c = blend(c, CLIFF, smooth(0.45, 1.3, slope) * 0.85);
  c = c.map((v) => v * (1 + clamp((gx + gy) * 0.09, -0.07, 0.05))); // light from the top left, where it never comes from
  const d = Math.abs(y / 10 - Math.round(y / 10)) * 10 / Math.max(slope, 0.02) / metres; c = blend(c, LINE, clamp(1.15 - d) * 0.75 * smooth(1.3, 0.7, slope));
  if (y > 1) {
    const park = (Math.hypot((x - 5.4) / 7.6, (z + 3.6) / 6.9) - 1) * 7, [r] = to(road, x, z), [t, s] = to(track, x, z), way = Math.min(r - 3.6, park);
    c = blend(c, TRACK, cover(t - 0.75) * smooth(2.4, 3.2, Math.abs(((s % 9) + 9) % 9 - 4.5) + 1.6) * (way > 1 ? 1 : 0));
    c = blend(blend(c, CASING, cover(way - 0.9)), ROAD, cover(way));
    const bx = x - LIGHTHOUSE[0] - 16, bz = z - LIGHTHOUSE[2] - 13, k = Math.cos(0.9), q = Math.sin(0.9); c = blend(c, ROOF, cover(Math.max(Math.abs(bx * k - bz * q) - 4.4, Math.abs(bx * q + bz * k) - 2.9)));
  }
  const shore = Math.max(slope, 0.15); c = blend(SEA, c, coast(at) ? clamp(0.5 + y / shore / metres) : 0);
  for (let n = 0; n < 3; n++) rows[j * (w * 3 + 1) + 1 + i * 3 + n] = Math.round(clamp(c[n], 0, 255));
}

// Two hundred and fifty-six colours are plenty for a map. Median cut, then the smallest PNG that can hold it.
const seen = new Map(); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const o = j * (w * 3 + 1) + 1 + i * 3, key = rows[o] >> 2 << 12 | rows[o + 1] >> 2 << 6 | rows[o + 2] >> 2; seen.set(key, (seen.get(key) ?? 0) + 1); }
let boxes = [[...seen].map(([k, n]) => [k >> 12, k >> 6 & 63, k & 63, n, k])];
while (boxes.length < 64) {
  const spread = (b) => [0, 1, 2].map((a) => { let lo = 99, hi = 0; for (const p of b) { lo = Math.min(lo, p[a]); hi = Math.max(hi, p[a]); } return hi - lo; });
  boxes.sort((a, b) => Math.max(...spread(b)) - Math.max(...spread(a))); const b = boxes.shift(), s = spread(b), a = s.indexOf(Math.max(...s)); if (!s[a]) { boxes.push(b); break; }
  b.sort((p, q) => p[a] - q[a]); const mid = (b[0][a] + b.at(-1)[a]) / 2, cut = b.findIndex((p) => p[a] > mid); boxes.push(b.slice(0, cut), b.slice(cut));
}
const index = new Map(), palette = Buffer.alloc(boxes.length * 3);
boxes.forEach((b, i) => { let n = 0; const sum = [0, 0, 0]; for (const p of b) { n += p[3]; for (let a = 0; a < 3; a++) sum[a] += (p[a] * 4 + 2) * p[3]; index.set(p[4], i); } sum.forEach((v, a) => { palette[i * 3 + a] = Math.round(v / n); }); });
const small = Buffer.alloc((w + 1) * h); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const o = j * (w * 3 + 1) + 1 + i * 3; small[j * (w + 1) + 1 + i] = index.get(rows[o] >> 2 << 12 | rows[o + 1] >> 2 << 6 | rows[o + 2] >> 2); }
const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length); b.write(type, 4, 'latin1'); data.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
const head = Buffer.alloc(13); head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head.set([8, 3, 0, 0, 0], 8);
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('PLTE', palette), chunk('IDAT', deflateSync(small, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
writeFileSync(new URL('../universe/map.png', import.meta.url), png); console.log(`map.png, ${w} × ${h}, ${(png.length / 1000).toFixed(0)} KB, 1:${Math.round(metres * w / 0.1415)}`);
