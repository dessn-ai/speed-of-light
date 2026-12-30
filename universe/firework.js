// A firework. One kind of star in it, all burning the same colour, pushed out as hard as fireworks usually push.
// If light is slow enough that is a good part of c, and then it matters very much which way each of them went.
import { random } from './noise.js';
import { clamp } from './gl.js';

export const MOST = 8, SOUND = 343; // metres per second. The air is mocked, so this is too
const STARS = 260, TAIL = 12, PUSH = 150, DRAG = 1.2, FALL = 8, BURN = 2.9;
const LINES = [['red', 638, [1, 0.07, 0.02]], ['green', 522, [0.10, 1, 0.13]], ['gold', 589, [1, 0.50, 0.06]], ['blue', 462, [0.10, 0.24, 1]]]; // strontium, barium, sodium, copper
const LUX = 128000;

export const stars = () => {
  const r = random(12), out = new Float32Array(STARS * 4), turn = Math.PI * (3 - Math.sqrt(5));
  for (let i = 1; i < STARS; i++) { // evenly, give or take, because somebody packed it by hand. The first one stays where it is and is the flash
    const y = 1 - 2 * (i - 0.5) / (STARS - 1), f = i * turn, s = Math.sqrt(1 - y * y), v = [Math.cos(f) * s, y, Math.sin(f) * s].map((x) => x + (r() - 0.5) * 0.13), n = Math.hypot(...v);
    out.set([v[0] / n, v[1] / n, v[2] / n, 0.93 + 0.12 * r()], i * 4);
  }
  return out;
};
export const COUNT = { stars: STARS, tail: (TAIL + 1) * 2 };

// Uniforms for anything a firework might light up. when: on the left's clock and on the right's.
const none = { uBangs: 0 };
export function flashes(bangs = [], pre, universes) {
  if (!bangs.length) return none;
  const last = bangs.slice(-MOST);
  return { uBangs: last.length, uBang: new Float32Array(last.flatMap((b) => b.at)), uBangAt: new Float32Array(last.flatMap((b) => b.when)), uBangHue: new Float32Array(last.flatMap((b) => LINES[b.line][2])), uBangE: pre.map((p) => 3.6e5 / LUX * p), uBangMix: universes.map((u) => 1 / (1 + (u.c / PUSH) ** 2)) };
}
export const line = (b) => ({ uLine: LINES[b.line][1], name: LINES[b.line][0] });

// The light of it on everything else: a white flash, then the stars. Same rule as the lamps, so it goes out as a ring.
export const FLASHES = `
uniform int uBangs; uniform vec3 uBang[${MOST}], uBangHue[${MOST}]; uniform vec2 uBangAt[${MOST}]; uniform float uBangE[2], uBangMix[2];
vec3 flash(vec3 p, int i, int u, out vec3 l) {
  vec3 q = p - uBang[i]; float r2 = dot(q, q), r = sqrt(r2), t = uClock[u] - (u == 0 ? uBangAt[i].x : uBangAt[i].y) - (r + distance(p, uCam)) / uC[u]; l = -q / r;
  if (t < 0.0 || t > 4.0) return vec3(0);
  vec3 stars_ = 0.36 * mix(uBangHue[i], vec3(0.6), max(0.08, uBangMix[u] * exp(-1.6 * t))) * exp(-0.5 * t) * ramp(${(BURN + 0.6).toFixed(1)}, ${(BURN - 0.9).toFixed(1)}, t);
  return uBangE[u] * ramp(0.0, 0.05, t) * (vec3(1.0, 0.93, 0.80) * 9.0 * exp(-t * 9.0) + stars_) / (r2 + 400.0);
}
`;

// Where a star is, s seconds after the bang. Pushed until its momentum is a·mc, slowed by the air, dropped by everything
// else. Integrated by hand, so it holds at any speed of light, and it never exceeds that.
const PATH = `
const float DRAG = ${DRAG.toFixed(2)};
uniform vec3 uFrom, uCam; uniform float uSince, uSpeed;
float arsinh(float x) { return x < 0.02 ? x * (1.0 - x * x / 6.0) : log(x + sqrt(x * x + 1.0)); }
float artan(float x) { return x < 0.02 ? x * (1.0 - x * x / 3.0) : atan(x); }
vec3 at(float s, vec3 way, float a) {
  float q = exp(-DRAG * s), out_ = uSpeed / DRAG * (arsinh(a) - arsinh(a * q)), fall = min(${FALL.toFixed(1)}, 0.45 * uSpeed) / DRAG;
  return uFrom + way * out_ - vec3(0, fall * (0.5 * log((1.0 + a * a * q * q) / (1.0 + a * a)) + DRAG * s - (artan(a) - artan(a * q)) / a), 0);
}
vec3 going(float s, vec3 way, float a) { float q = exp(-DRAG * s), g = 1.0 + a * a * q * q; return way * a * q / sqrt(g) - vec3(0, min(${FALL.toFixed(1)} / uSpeed, 0.45) * (1.0 - q) / g, 0); }
float arrives(float s, vec3 way, float a) { return s + distance(at(s, way, a), uCam) / uSpeed; }
// When the light you are seeing now left it. It always goes slower than its own light, so there is exactly one answer.
float left_(vec3 way, float a) {
  float lo = 0.0, hi = min(uSince, 40.0);
  for (int i = 0; i < 20; i++) { float m = 0.5 * (lo + hi); if (arrives(m, way, a) < uSince) lo = m; else hi = m; }
  return 0.5 * (lo + hi);
}
// How long it has been burning, by its own watch.
float burned(float s, float a) { return a < 0.02 ? s : (arsinh(exp(DRAG * s) / a) - arsinh(1.0 / a)) / DRAG; }
`;
// One wavelength, as near as a screen can get. After Wyman, Sloan and Shirley (2013).
const HUE = `
float lobe(float x, float m, float a, float b) { float t = (x - m) * (x < m ? a : b); return exp(-0.5 * t * t); }
vec3 hue(float nm) {
  vec3 c = vec3(0.362 * lobe(nm, 442.0, 0.0624, 0.0374) + 1.056 * lobe(nm, 599.8, 0.0264, 0.0323) - 0.065 * lobe(nm, 501.1, 0.0490, 0.0382),
    0.821 * lobe(nm, 568.8, 0.0213, 0.0247) + 0.286 * lobe(nm, 530.9, 0.0613, 0.0322), 1.217 * lobe(nm, 437.0, 0.0845, 0.0278) + 0.681 * lobe(nm, 459.0, 0.0385, 0.0725));
  c = mat3(3.2406, -0.9689, 0.0557, -1.5372, 1.8758, -0.2040, -0.4986, 0.0415, 1.0570) * c;
  c = max(c - 0.6 * min(0.0, min(c.r, min(c.g, c.b))), 0.0); return c / max(max(c.r, max(c.g, c.b)), 1e-4) * ramp(385.0, 425.0, nm) * ramp(735.0, 670.0, nm);
}
`;

export const STAR_VERT = (EYES, SEEN) => 'uniform sampler2DArray uIrradiance;' + PATH + HUE + EYES + SEEN + `
layout(location=0) in vec4 aStar; uniform mat4 uView; uniform float uLine, uPush, uPixel; uniform int uSide;
out vec3 vColour;
void main() {
  float d0 = distance(uFrom, uCam) / uSpeed, night, e = eye(uSide, night);
  gl_Position = vec4(2, 2, 2, 1); gl_PointSize = 1.0; vColour = vec3(0); if (uSince < d0) return;
  vec3 here = uFrom; float size, power; vec3 c;
  if (aStar.w == 0.0) { float t = uSince - d0; power = 26.0 * exp(-t * 11.0); if (power < 0.02) return; size = 30.0; c = vec3(1.0, 0.93, 0.80); }
  else {
    float a = uPush * aStar.w, s = left_(aStar.xyz, a), old = burned(s, a), life = ${BURN.toFixed(1)} * (0.80 + 0.35 * fract(aStar.w * 917.0)); if (old > life) return;
    here = at(s, aStar.xyz, a); vec3 v = going(s, aStar.xyz, a), to = normalize(uCam - here);
    float D = sqrt(max(1.0 - dot(v, v), 1e-6)) / (1.0 - dot(v, to)); if (uGo != vec3(0)) D *= doppler(-to); // bluer coming, redder going
    float twinkle = 1.0 + 0.35 * sin(old * 41.0 + aStar.w * 900.0) * ramp(1.2, 2.4, old);
    c = hue(uLine / D); power = 7.0 * clamp(D * D, 0.35, 2.2) * twinkle * ramp(life, life - 0.7, old); size = 6.5;
  }
  vec3 dir = normalize(here - uCam); vec4 q = uView * vec4(uCam + (uGo == vec3(0) ? dir : aberrate(dir, uGo)) * distance(here, uCam), 1.0);
  float near = clamp(700.0 / distance(here, uCam), 0.35, 3.0);
  gl_Position = q; gl_PointSize = max(size * near * uPixel, 2.5); vColour = c * power / e * clamp(near, 0.35, 1.0);
}`;
export const STAR_FRAG = `
in vec3 vColour; layout(location=0) out vec4 o;
void main() { vec2 p = gl_PointCoord * 2.0 - 1.0; float r = dot(p, p); o = vec4(vColour * (exp(-r * 3.5) - 0.03) * step(r, 1.0), 0.0); }`;

// Bits come off, slow down almost at once, and carry on glowing. They start out the colour the star looks and end up the colour it is.
export const TAIL_VERT = (EYES, SEEN) => 'uniform sampler2DArray uIrradiance;' + PATH + HUE + EYES + SEEN + `
layout(location=0) in vec4 aStar; uniform mat4 uView; uniform float uLine, uPush, uPixel; uniform int uSide; uniform vec2 uRes;
out vec3 vColour; out float vAcross;
vec4 seen_(vec3 p) { vec3 q = p - uCam; float r = length(q); return uView * vec4(uCam + (uGo == vec3(0) ? q : aberrate(q / r, uGo) * r), 1.0); }
void main() {
  gl_Position = vec4(2, 2, 2, 1); vColour = vec3(0); vAcross = 0.0; float a = uPush * aStar.w;
  if (aStar.w == 0.0 || uSince < distance(uFrom, uCam) / uSpeed) return;
  float s = left_(aStar.xyz, a), night, e = eye(uSide, night), k = float(gl_VertexID / 2) / ${TAIL.toFixed(1)}, side = (gl_VertexID & 1) == 0 ? -1.0 : 1.0, life = ${BURN.toFixed(1)} * (0.80 + 0.35 * fract(aStar.w * 917.0));
  float from = s - k * min(s, 0.75), age = max(0.0, uSince - arrives(from, aStar.xyz, a)); // it was here then, and this is how long ago that looks
  vec4 q = seen_(at(from, aStar.xyz, a)), q2 = seen_(at(max(from - 0.03, 0.0), aStar.xyz, a) + vec3(0, 1e-3, 0)); vec2 along = (q.xy / q.w - q2.xy / q2.w) * uRes;
  vec2 n = normalize(vec2(-along.y, along.x) + 1e-5); q.xy += n * side * max(1.1 * uPixel, 0.8) * 2.0 / uRes * q.w;
  vec3 here = at(from, aStar.xyz, a), to = normalize(uCam - here), v = going(from, aStar.xyz, a) * exp(-age * 7.0); float D = sqrt(max(1.0 - dot(v, v), 1e-6)) / (1.0 - dot(v, to)); if (uGo != vec3(0)) D *= doppler(-to);
  gl_Position = q; vAcross = side; vColour = hue(uLine / D) * clamp(D * D, 0.4, 2.0) * (1.0 - k) * exp(-age * 3.4) * ramp(life + 0.4, life - 0.6, burned(from, a)) / e;
}`;
export const TAIL_FRAG = `
in vec3 vColour; in float vAcross; layout(location=0) out vec4 o;
void main() { o = vec4(vColour * (1.0 - vAcross * vAcross), 0.0); }`;

export const pushed = (c) => PUSH / c;
export const LASTS = 6; // seconds, seen from here, at worst

// ---- setting one off ----

export function aim(eye, way, least = 0) { // over the water if you are looking down at it, a good way off if you are not
  const far = way[1] < -0.02 && eye[1] > 220 ? (eye[1] - 170) / -way[1] : 620, d = Math.max(least, clamp(far, 260, 470)), at = eye.map((x, i) => x + way[i] * d); at[1] = Math.max(at[1], 90); return at;
}
export const away = (b, eye) => Math.hypot(...b.at.map((x, i) => x - eye[i]));

let ears = null, hiss = null, room = null;
export function hush() { if (!room) return; room.gain.setTargetAtTime(0, ears.currentTime, 0.08); room = null; } // including any that haven't gone off yet
// It sounds the same in both universes and gets here at the same time. Only one of them thinks that's early.
export function boom(wait, metres) {
  const Ears = globalThis.AudioContext ?? globalThis.webkitAudioContext; if (!Ears || navigator.userActivation?.hasBeenActive === false) return; // nobody has touched anything, so they won't let us
  try {
    ears ??= new Ears(); ears.resume(); const t = ears.currentTime + wait + metres / SOUND, rate = ears.sampleRate;
    if (!hiss) { hiss = ears.createBuffer(1, rate * 3, rate); const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    const loud = ears.createGain(); loud.gain.value = clamp(260 / metres, 0.12, 0.7); if (!room) { room = ears.createGain(); room.connect(ears.destination); } loud.connect(room);
    for (const [late, much, hz, fade] of [[0, 1, 190, 0.32], [0.02, 0.5, 700, 0.07], [0.42, 0.22, 130, 0.5], [0.95, 0.12, 110, 0.8]]) { // the bang, its edge, the cliff, the other cliff
      const n = ears.createBufferSource(), f = ears.createBiquadFilter(), g = ears.createGain(); n.buffer = hiss; f.type = 'lowpass'; f.frequency.value = hz; f.Q.value = 0.8;
      g.gain.setValueAtTime(0, t + late); g.gain.linearRampToValueAtTime(much * 2.2, t + late + 0.006); g.gain.exponentialRampToValueAtTime(0.001, t + late + fade * 5);
      n.connect(f).connect(g).connect(loud); n.start(t + late, Math.random()); n.stop(t + late + fade * 5);
    }
  } catch { /* then it was a quiet one */ }
}

// ---- what to say about it ----

const wait = (t) => t < 1.5 ? 'a second' : t < 90 ? `${Math.round(t)} seconds` : t < 5400 ? `${Math.round(t / 60)} minutes` : 'a while';
// Whichever one you should be hearing about. The light goes by the clock on the right. Sound is the same everywhere.
export function news(bangs, clock, eye, c) {
  const all = bangs.map((b) => { const d = away(b, eye), late = d / c, t = clock - b.when[1]; return { t, late, far: d, name: line(b).name, waiting: t < late, heard: t > d / SOUND, left: late - t, over: t - BURN }; }).filter((n) => n.t >= 0);
  const fresh = all.filter((n) => n.t < n.late + LASTS), now = fresh.find((n) => n.late >= 1);
  return { now: now && { ...now, several: fresh.some((n) => n.name !== now.name) }, seen: all.findLast((n) => !n.waiting) ?? null };
}
export const caption = (n) => Math.abs(n.late * SOUND / n.far - 1) < 0.03 ? n.waiting ? 'It went off on both sides. The light and the sound are neck and neck.' : 'You heard it and saw it at the same time.' : n.waiting ? `${n.heard ? 'The sound got here first.' : 'It went off on both sides.'} The light on the right will be along in ${wait(n.left)}.` : n.over < 1.5 ? 'That’s it now.' : `That’s the ${n.several ? n.name : 'same'} one. It finished ${wait(n.over)} ago.`;
