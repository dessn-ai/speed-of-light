// Repeatable randomness. Every visitor gets the same universe.
export function random(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const r = random(299792458), perm = new Uint8Array(512), gx = new Float32Array(256), gy = new Float32Array(256);
for (let i = 0; i < 256; i++) { perm[i] = i; const a = r() * Math.PI * 2; gx[i] = Math.cos(a); gy[i] = Math.sin(a); }
for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0; [perm[i], perm[j]] = [perm[j], perm[i]]; }
for (let i = 0; i < 256; i++) perm[i + 256] = perm[i];

export function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, X = xi & 255, Y = yi & 255;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const g = (h, a, b) => gx[h] * a + gy[h] * b;
  const a = g(perm[perm[X] + Y], fx, fy), b = g(perm[perm[X + 1] + Y], fx - 1, fy);
  const c = g(perm[perm[X] + Y + 1], fx, fy - 1), d = g(perm[perm[X + 1] + Y + 1], fx - 1, fy - 1);
  return 1.5 * (a + u * (b - a) + v * (c + u * (d - c) - a - u * (b - a)));
}
export function fbm(x, y, octaves = 5) {
  let sum = 0, a = 0.5;
  for (let i = 0; i < octaves; i++) { sum += a * noise(x, y); const t = x; x = 1.6 * x - 1.2 * y + 17.3; y = 1.2 * t + 1.6 * y + 4.7; a *= 0.5; }
  return sum;
}
export function ridges(x, y, octaves = 7) {
  let sum = 0, a = 0.5, w = 1;
  for (let i = 0; i < octaves; i++) {
    let n = 1 - Math.abs(noise(x, y)); n *= n * w; w = Math.min(1, Math.max(0, n * 1.9));
    sum += a * n; const t = x; x = 1.6 * x - 1.2 * y + 9.1; y = 1.2 * t + 1.6 * y + 31.7; a *= 0.5;
  }
  return sum;
}
