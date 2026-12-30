// Light on its way somewhere. A lighthouse, two headlights, and the time it takes.
import { place, mix, smooth } from './gl.js';
import { LIGHTHOUSE, height } from './land.js';
import { FLASHES, flashes } from './firework.js';

// Two beams, one turn every ten seconds, twenty million candela. There is one like it in Brittany.
export const TURN = 2 * Math.PI / 10, ARMS = 2, CANDELA = 20e6;
export const LAMP = [LIGHTHOUSE[0], height(LIGHTHOUSE[0], LIGHTHOUSE[2]) - 0.3 + 20.26, LIGHTHOUSE[2]];
const LUX = 128000; // what the Sun manages, which is what the scene calls 1

// Where the car's headlights are, given where the car is.
const HEADLIGHTS = [[-1.72, 0.588, 0.488], [-1.72, 0.588, -0.488]];
let headCache = null, headAt = null, headTurn = null;
export function headlights(at, turn) {
  if (headCache && at === headAt && turn === headTurn) return headCache;
  const m = place(at, turn), put = ([x, y, z]) => [0, 1, 2].map((i) => m[i] * x + m[4 + i] * y + m[8 + i] * z + m[12 + i]);
  headAt = at; headTurn = turn;
  return headCache = { uHeadlight: new Float32Array(HEADLIGHTS.flatMap(put)), uAim: [-m[0], -m[1], -m[2]] };
}

// The keeper comes on duty at dusk.
export const onDuty = (sunElevation) => smooth(1.5, -1.5, sunElevation * 57.2958);

// Whether the headlights are on, as far as anyone at time t can tell. Filaments take a tenth of a second to make up their mind.
export const glowing = (flicks, u, t) => flicks.reduce((on, f) => t > f[u] ? on + ((f[2] ? 1 : 0) - on) * (1 - Math.exp(-(t - f[u]) * 14)) : on, 0);

// Uniforms every lit shader needs. `flicks` are [when on the left, when on the right, on], oldest first.
export function lamps({ universes, pre, duty, dark, flicks = [], bangs, car, wall }) {
  const four = new Float32Array(12); for (let i = 0; i < 4; i++) four.set([-1e9, -1e9, 0], i * 3);
  flicks.slice(-4).forEach(([a, b, on], i, all) => four.set([a, b, on ? 1 : 0], (4 - all.length + i) * 3));
  return {
    uScreen: pre.map((p) => 4 / LUX * p), uLampAt: LAMP, uLampTurn: TURN, uLampE: pre.map((p, i) => CANDELA / LUX * p * duty * universes[i].glow), uHeadE: pre.map((p) => dark ? 1500 / LUX * p : 0), uFlicks: four, uWall: [wall[0] - 4.51, wall[0] + 4.51, wall[2], 60.75], ...headlights(car.at, car.turn), ...flashes(bangs, pre, universes),
  };
}

// Everything here is as you see it now, not as it is. Light left the lamp, reached p, and then reached you:
// what you see at p happened |p − lamp|/c + |p − eye|/c ago. The first leg bends the beam. The second is why
// the arm coming towards you looks nothing like the one going away.
export const LAMPS = `
uniform vec3 uLampAt, uHeadlight[2], uAim; uniform vec3 uFlicks[4]; uniform vec4 uWall; uniform float uLampTurn, uLampE[2], uHeadE[2], uScreen[2];
const float WIDE = 0.022, TALL = 0.017, REACH = 0.20; // radians. The first two are one standard deviation
const vec3 FILAMENT = vec3(1.0, 0.80, 0.50), ARC = vec3(1.0, 0.80, 0.50);

float lateness(vec3 p, vec3 lamp, int u) { return (distance(p, lamp) + distance(p, uCam)) / uC[u]; }

// How far round the lamp has to go to point at p, in half turns. Whole numbers are a direct hit.
float turns(vec3 q, float late, int u) { return (atan(q.x, -q.z) - uLampTurn * (uClock[u] - late)) / PI; }
float sweep(float x, float wide) { x -= floor(x + 0.5); x *= PI / wide; return exp(-0.5 * x * x); }
float slab(float up) { float x = up / TALL, y = max(0.0, 1.0 - up * up / (REACH * REACH)); return exp(-0.5 * x * x) + 0.020 * y * y * y; } // a beam, and what the lens spills

vec3 dimming(int u) { return (uRayleigh[u] + uHaze[u] * HAZE_ABSORBS) * 0.001 + 0.00022; } // per metre, near the sea
vec3 lighthouse(vec3 p, int u, out vec3 l) {
  vec3 q = p - uLampAt; float r = length(q); l = -q / r;
  float soft = fwidth(r) * uLampTurn / uC[u], wide = sqrt(WIDE * WIDE + soft * soft);
  float I = uLampE[u] * slab(q.y / r) * sweep(turns(q, lateness(p, uLampAt, u), u), wide) * (WIDE / wide) / (r * r);
  return ARC * I / (1.0 + I / uScreen[u]) * exp(-r * dimming(u)); // on land they screen it, so that people can sleep
}

// Whether the headlights were on when this light left them.
float lit(float t, int u) {
  float on = 0.0;
  for (int i = 0; i < 4; i++) { float since = t - (u == 0 ? uFlicks[i].x : uFlicks[i].y); if (since > 0.0) on = mix(on, uFlicks[i].z, 1.0 - exp(-since * 14.0)); }
  return on;
}
vec3 headlight(vec3 p, int i, int u, out vec3 l) {
  vec3 q = p - uHeadlight[i]; float r2 = dot(q, q), r = sqrt(r2); l = -q / r;
  float ahead = dot(-l, uAim); if (ahead < 0.05) return vec3(0);
  float past = p.z - uWall.z, shade = 0.0; // the wall gets in the way
  if (past > 0.0) { vec3 at = p - q * past / (p.z - uHeadlight[i].z); shade = ramp(0.03, -0.03, at.y - uWall.w) * ramp(-0.05, 0.05, at.x - uWall.x) * ramp(-0.05, 0.05, uWall.y - at.x); }
  float up = (q.y / r) / 0.075 + 0.35, side = dot(-l, normalize(vec3(-uAim.z, 0, uAim.x))) / 0.30;
  float beam = exp(-0.5 * (up * up + side * side)) + 0.10 * exp(-3.0 * (1.0 - ahead)) * ramp(0.05, 0.4, ahead);
  return FILAMENT * uHeadE[u] * pow(vec3(uLamp[u]), vec3(0.91, 1.05, 1.23)) * beam * (1.0 - shade) * lit(uClock[u] - lateness(p, uHeadlight[i], u), u) / (r2 + 0.02);
}
` + FLASHES + `
// Diffuse light from every lamp anyone has switched on. thin: how much gets through from behind.
vec3 lamplight(vec3 p, vec3 n, float thin, int u) {
  vec3 l, E, sum = vec3(0);
  if (uLampE[u] > 0.0) { E = lighthouse(p, u, l); float nl = dot(n, l); sum += E * (max(0.0, (nl + thin) / (1.0 + thin)) + thin * 0.4 * max(0.0, -nl)); }
  if (uHeadE[u] > 0.0 && uFlicks[3].z + uFlicks[2].z > 0.0 && distance(p, uHeadlight[0]) < 120.0) for (int i = 0; i < 2; i++) { E = headlight(p, i, u, l); float nl = dot(n, l); sum += E * (max(0.0, (nl + thin) / (1.0 + thin)) + thin * 0.4 * max(0.0, -nl)); }
  for (int i = 0; i < 8; i++) { if (i >= uBangs) break; E = flash(p, i, u, l); float nl = dot(n, l); sum += E * (max(0.0, (nl + thin) / (1.0 + thin)) + thin * 0.4 * max(0.0, -nl)); }
  return sum;
}
`;

// Distance from the depth buffer, which scene.js keeps in two halves.
const FAR = `
uniform float uNear;
float farness(float z) { float a = z < 0.5 ? uNear : 2400.0, b = z < 0.5 ? 2600.0 : 160000.0, y = fract(z * 1.999999) * 2.0 - 1.0; return 2.0 * a * b / (a + b - y * (b - a)); }`;

// The beam itself, seen in the sea air. Half resolution, which is how you see most things at night.
export const BEAM_FRAG = (LIGHT, NOISE, SEEN) => LIGHT + NOISE + SEEN + LAMPS + `
in vec2 uv; layout(location=0) out vec4 o;
uniform mat4 uUnview; uniform vec3 uForward; uniform sampler2D uDepth; uniform float uPixelAngle, uHalf;
const int STEPS = 28;` + FAR + `

float erf_(float x) { float a = x * x; return sign(x) * sqrt(1.0 - exp(-a * (1.27324 + 0.14 * a) / (1.0 + 0.14 * a))); }
// Running total of flashes. Differences of this are exact averages, so a thousand turns of the spiral cannot alias.
float tally(float x, float wide) { float n = floor(x + 0.5); return n + 0.5 * erf_((x - n) * PI / (1.41421 * wide)); }
float rise(float up) { return TALL * 1.2533 * erf_(up / (TALL * 1.41421)); } // the same trick for how tall it is
// And for both at once: the average of exp(-|a + bt|²/2) while t goes from 0 to 1. A step usually crosses the whole beam, corner to corner.
float across(vec2 a, vec2 b) {
  float P = dot(b, b); if (P < 0.01) { a += 0.5 * b; return exp(-0.5 * dot(a, a)); }
  float Q = dot(a, b) / P, k = sqrt(0.5 * P); return exp(-0.5 * max(0.0, dot(a, a) - P * Q * Q)) * 0.886227 / k * (erf_(k * (1.0 + Q)) - erf_(k * Q));
}
float phase(float x) { return mix(phaseHaze(x), 0.0796 * (1.0 + 0.5 * x * x) , 0.42); }

void main() {
  int u = gl_FragCoord.x * uHalf < uSplit ? 0 : 1;
  vec4 q = uUnview * vec4(uv * 2.0 - 1.0, 1.0, 1.0); vec3 seenAt = normalize(q.xyz / q.w - uCam), d = unseen(seenAt);
  float far = min(farness(texture(uDepth, uv).r) / dot(seenAt, uForward), 30000.0);
  o = vec4(0, 0, 0, far); if (uLampE[u] <= 0.0) return;

  vec3 w = uCam - uLampAt; float C = uC[u], along = dot(w, d), D = sqrt(max(dot(w, w) - along * along, 1e-4)), t0 = 0.0, t1 = far;
  // Only the slab of air the beam ever visits.
  float k = 0.20, a = d.y * d.y - k * k, b = w.y * d.y - k * k * along, c = w.y * w.y - k * k * dot(w, w), disc = b * b - a * c;
  if (a > 0.0) { if (disc <= 0.0) return; float s = sqrt(disc); t0 = max(t0, (-b - s) / a); t1 = min(t1, (-b + s) / a); }
  else if (disc > 0.0 && c > 0.0) { float s = sqrt(disc), r0 = (-b + s) / a, r1 = (-b - s) / a; if (r0 < 0.0 && r1 > 0.0) t0 = r1; }
  if (t1 <= t0) return;

  // Steps spaced evenly in angle as seen from the lamp, which cancels its 1/r² exactly.
  float A = atan((t0 + along) / D), B = atan((t1 + along) / D), jitter = 0.3 + 0.4 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec3 sum = vec3(0), dim = dimming(u); float s0 = t0, turn = uLampTurn / (C * PI);
  vec3 p0 = w + d * s0; float r0 = length(p0), az0 = atan(p0.x, -p0.z), now = -uLampTurn * fract(uClock[u] * uLampTurn / (2.0 * PI)) * (2.0 * PI / uLampTurn) / PI;
  float x0 = az0 / PI + now + (r0 + s0) * turn, up0 = p0.y / r0, th0 = A;
  for (int i = 1; i <= STEPS; i++) {
    float s1 = i == STEPS ? t1 : D * tan(mix(A, B, (float(i) - 1.0 + jitter) / float(STEPS))) - along;
    s1 = max(s1, s0 + 1e-3); float th1 = atan((s1 + along) / D);
    vec3 p1 = w + d * s1; float r1 = length(p1), az1 = atan(p1.x, -p1.z), da = az1 - az0; da -= 2.0 * PI * floor(da / (2.0 * PI) + 0.5);
    float x1 = x0 + da / PI + (r1 - r0 + s1 - s0) * turn;
    float sm = D * tan(0.5 * (th0 + th1)) - along; vec3 pm = w + d * sm; float rm = length(pm), flat_ = max(length(pm.xz), 0.5);
    float blur = uPixelAngle * sm * (1.0 / flat_ + uLampTurn / C * D / rm), wide = sqrt(WIDE * WIDE + blur * blur), dx = x1 - x0;
    float hits = abs(dx) < 1e-4 ? sweep(x0, wide) * WIDE / wide : (tally(x1, wide) - tally(x0, wide)) / dx * (2.50663 * WIDE / PI);
    float y = uCam.y + d.y * sm, um = pm.y / rm, up1 = p1.y / r1, lift = up1 - up0, e = max(0.0, 1.0 - um * um / (REACH * REACH));
    float direct = abs(dx) < 0.5 ? across(vec2((x0 - floor(0.5 * (x0 + x1) + 0.5)) * PI / wide, up0 / TALL), vec2(dx * PI / wide, lift / TALL)) * WIDE / wide : hits * (abs(lift) < 1e-4 ? exp(-0.5 * um * um / (TALL * TALL)) : (rise(up1) - rise(up0)) / lift);
    vec2 drift = (pm.xz + (uClock[u] - sm / C) * vec2(2.1, 1.3)) / 170.0;
    float mist = uHaze[u] * 0.001 + 0.00060 * exp(-max(y, 0.0) / 90.0) * (0.45 + 1.1 * fbm(drift, 3));
    sum += (direct + hits * 0.020 * e * e * e) * mist * phase(-dot(pm / rm, d)) * exp(-(rm + sm) * dim) * (th1 - th0) / D; // most of a long step's light comes from the near end
    s0 = s1; r0 = r1; az0 = az1; x0 = x1; up0 = up1; th0 = th1;
  }
  vec3 L = sum * ARC * uLampE[u]; L /= 1.0 + L.g / (uScreen[u] * 0.4); // standing in the beam is bright enough without being accurate about it

  // The lamp, looking back at you.
  vec3 toLamp = -w; float R = length(toLamp), off = acos(clamp(dot(d, toLamp / R), -1.0, 1.0));
  if (R < far + 3.0) {
    float size = max(0.55 / R, uPixelAngle * 1.1), I = slab(w.y / R) * sweep(turns(w, R / C, u), WIDE * 1.4) + 0.0004;
    L += 0.35 * ARC * uLampE[u] * I * exp(-0.5 * off * off / (size * size)) / (6.2832 * size * size * R * R) * exp(-R * dim);
  }
  // The car's, if they're pointing your way. Most of what you see around a bright light is your own eye (Holladay, 1926).
  if (uHeadE[u] > 0.0) for (int i = 0; i < 2; i++) {
    vec3 q = uHeadlight[i] - uCam; float r = length(q), ahead = max(0.0, -dot(q / r, uAim)), off = degrees(acos(clamp(dot(d, q / r), -1.0, 1.0)));
    L += FILAMENT * pow(vec3(uLamp[u]), vec3(0.91, 1.05, 1.23)) * uHeadE[u] * (0.004 + 0.10 * pow(ahead, 5.0)) * lit(uClock[u] - r / C, u) / (r * r) * (3.0 / (off * off + 0.25) + 0.5 / (off * off + 9.0));
  }
  o = vec4(max(shifted(vec4(L, L.r * 1.5), d), vec3(0)), far);
}`;

// Back to full size, without smearing the sky over anything in front of it.
export const BEAM_OVER = `
in vec2 uv; out vec4 o; uniform sampler2D uBeam, uDepth; uniform vec2 uTexel;` + FAR + `
void main() {
  float far = min(farness(texture(uDepth, uv).r), 30000.0);
  vec2 g = uv / uTexel, i = floor(g), t = g - i - 0.5; vec4 sum = vec4(0);
  vec3 wx = vec3(0.5 * (0.5 - t.x) * (0.5 - t.x), 0.75 - t.x * t.x, 0.5 * (0.5 + t.x) * (0.5 + t.x)), wy = vec3(0.5 * (0.5 - t.y) * (0.5 - t.y), 0.75 - t.y * t.y, 0.5 * (0.5 + t.y) * (0.5 + t.y));
  for (int y = 0; y < 3; y++) { float wy_ = y == 0 ? wy.x : y == 1 ? wy.y : wy.z; for (int x = 0; x < 3; x++) { // wide enough to average out the jitter
    vec4 b = texelFetch(uBeam, clamp(ivec2(i) + ivec2(x, y) - 1, ivec2(0), textureSize(uBeam, 0) - 1), 0);
    float wx_ = x == 0 ? wx.x : x == 1 ? wx.y : wx.z;
    sum += vec4(b.rgb, 1.0) * (wx_ * wy_ + 1e-4) / (0.02 + abs(log(max(b.a, 0.1) / far)));
  } }
  o = vec4(sum.rgb / sum.a, 0.0);
}`;
