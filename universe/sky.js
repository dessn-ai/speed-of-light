// The sky, from first principles, once per universe.
//
// After Hillaire, "A Scalable and Production Ready Sky and Atmosphere Rendering Technique" (2020).
// Layers: 0 = c, 1 = the rewrite; +0 lit by the Sun, +2 lit by the Moon.
import { program, texture, target, fill, FULLSCREEN } from './gl.js';

// Everything an atmosphere needs to know. Lengths in km. The three channels are photon energies
// of 1.82, 2.25 and 2.82 eV, which is what red, green and blue mean to an eye made of atoms.
export const ATMOSPHERE = `
#define PI 3.14159265
const float GROUND = 6360.0, TOP = 6460.0;
uniform vec3 uRayleigh[2];  // scattering per km at sea level
uniform float uHaze[2];     // aerosol scattering per km at sea level
uniform vec3 uOzone[2];     // absorption per km at 25 km
const float HAZE_ABSORBS = 1.08;

void air(float h, int u, out vec3 rayleigh, out float haze, out vec3 extinction) {
  h = max(h, 0.0);
  rayleigh = uRayleigh[u] * exp(-h / 8.435);
  haze = uHaze[u] * exp(-h / 1.2);
  extinction = rayleigh + haze * HAZE_ABSORBS + uOzone[u] * max(0.0, 1.0 - abs(h - 25.0) / 15.0);
}
float hit(float r, float mu, float R) {  // distance to a sphere, or -1
  float d = r * r * (mu * mu - 1.0) + R * R;
  if (d < 0.0) return -1.0;
  float s = sqrt(d), b = -r * mu;
  return b - s > 0.0 ? b - s : (b + s > 0.0 ? b + s : -1.0);
}
vec2 transmittanceUV(float r, float mu) {
  float H = sqrt(TOP * TOP - GROUND * GROUND), rho = sqrt(max(0.0, r * r - GROUND * GROUND));
  float d = max(0.0, -r * mu + sqrt(max(0.0, r * r * (mu * mu - 1.0) + TOP * TOP)));
  return vec2((d - (TOP - r)) / (rho + H - (TOP - r)), rho / H);
}
float phaseRayleigh(float x) { return 3.0 / (16.0 * PI) * (1.0 + x * x); }
float phaseHaze(float x) {
  const float g = 0.78;
  return 3.0 / (8.0 * PI) * (1.0 - g * g) * (1.0 + x * x) / ((2.0 + g * g) * pow(1.0 + g * g - 2.0 * g * x, 1.5));
}
`;

const TRANSMITTANCE = ATMOSPHERE + `
in vec2 uv; out vec4 o; uniform int uLayer;
void main() {
  float H = sqrt(TOP * TOP - GROUND * GROUND), rho = H * uv.y, r = sqrt(rho * rho + GROUND * GROUND);
  float dMin = TOP - r, d = dMin + uv.x * (rho + H - dMin);
  float mu = d == 0.0 ? 1.0 : clamp((H * H - rho * rho - d * d) / (2.0 * r * d), -1.0, 1.0);
  vec3 depth = vec3(0), a, e; float b;
  for (int i = 0; i < 40; i++) {
    float t = (float(i) + 0.5) / 40.0 * d;
    air(sqrt(r * r + t * t + 2.0 * r * mu * t) - GROUND, uLayer, a, b, e);
    depth += e * d / 40.0;
  }
  o = vec4(exp(-depth), 1.0);
}`;

const SUNLIGHT = `
uniform sampler2DArray uTransmittance;
vec3 sunlight(float r, float mu, int u) {  // fraction of light arriving from space
  float horizon = -sqrt(max(0.0, 1.0 - (GROUND / r) * (GROUND / r)));
  vec3 t = textureLod(uTransmittance, vec3(transmittanceUV(r, max(mu, horizon)), u), 0.0).rgb;
  return t * ramp(-0.0047, 0.0047, mu - horizon);  // the Sun is half a degree wide
}
`;

const MULTISCATTER = ATMOSPHERE + SUNLIGHT + `
in vec2 uv; out vec4 o; uniform int uLayer;
void main() {
  float mu = uv.x * 2.0 - 1.0, r = GROUND + 0.01 + uv.y * (TOP - GROUND - 0.02);
  vec3 L = vec3(0), F = vec3(0);
  vec3 sun = vec3(sqrt(1.0 - mu * mu), mu, 0);
  for (int k = 0; k < 64; k++) {
    float z = 1.0 - (float(k) + 0.5) / 32.0, a = float(k) * 2.39996323;
    vec3 d = vec3(sqrt(1.0 - z * z) * cos(a), z, sqrt(1.0 - z * z) * sin(a));
    float ground = hit(r, d.y, GROUND), len = ground > 0.0 ? ground : hit(r, d.y, TOP);
    vec3 T = vec3(1), a3, e; float b;
    for (int i = 0; i < 20; i++) {
      float t0 = float(i) / 20.0, t1 = float(i + 1) / 20.0;
      t0 *= t0; t1 *= t1;
      float t = (t0 + t1) * 0.5 * len, dt = (t1 - t0) * len;
      vec3 p = vec3(0, r, 0) + d * t; float rp = length(p);
      air(rp - GROUND, uLayer, a3, b, e);
      vec3 s = a3 + b, step = exp(-e * dt), gain = s * (1.0 - step) / max(e, 1e-9);
      L += T * gain * sunlight(rp, dot(p, sun) / rp, uLayer) / (4.0 * PI);
      F += T * gain;
      T *= step;
    }
    if (ground > 0.0) {
      vec3 p = normalize(vec3(0, r, 0) + d * len);
      L += T * sunlight(GROUND + 0.01, dot(p, sun), uLayer) * max(0.0, dot(p, sun)) * 0.12 / PI;
    }
  }
  L /= 64.0; F /= 64.0;
  o = vec4(sqrt(L / (1.0 - min(F, 0.985))), 1.0);   // stored as a square root. Sixteen bits run out just after sunset otherwise
}`;

// Altitude is squeezed towards the horizon, where everything happens.
export const SKY_LOOKUP = `
uniform sampler2DArray uSky;
vec2 skyUV(vec3 d, vec3 l) {
  float lat = asin(clamp(d.y, -1.0, 1.0));
  vec2 a = d.xz / max(1e-5, length(d.xz)), b = l.xz / max(1e-5, length(l.xz));
  float az = acos(clamp(dot(a, b), -1.0, 1.0));
  return vec2(sqrt(az / 3.14159265), 0.5 + 0.5 * sign(lat) * sqrt(abs(lat) / 1.5707963));
}
`;

const SKYVIEW = ATMOSPHERE + SUNLIGHT + `
in vec2 uv; out vec4 o; uniform int uLayer; uniform sampler2DArray uMulti; uniform float uLightY; uniform float uEye;
void main() {
  float az = uv.x * uv.x * PI, v = uv.y * 2.0 - 1.0, lat = sign(v) * v * v * PI * 0.5;
  vec3 d = vec3(cos(lat) * cos(az), sin(lat), cos(lat) * sin(az));
  vec3 sun = vec3(sqrt(1.0 - uLightY * uLightY), uLightY, 0);
  float r = GROUND + uEye, ground = hit(r, d.y, GROUND), len = ground > 0.0 ? ground : hit(r, d.y, TOP);
  float x = dot(d, sun); vec3 L = vec3(0), T = vec3(1), a, e; float b;
  const int N = 40;
  for (int i = 0; i < N; i++) {
    float t0 = float(i) / float(N), t1 = float(i + 1) / float(N);
    t0 *= t0; t1 *= t1;
    float t = (t0 + t1) * 0.5 * len, dt = (t1 - t0) * len;
    vec3 p = vec3(0, r, 0) + d * t; float rp = length(p), mu = dot(p, sun) / rp;
    air(rp - GROUND, uLayer, a, b, e);
    vec3 multi = textureLod(uMulti, vec3(mu * 0.5 + 0.5, (rp - GROUND) / (TOP - GROUND), uLayer), 0.0).rgb; multi *= multi;
    vec3 s = (a * phaseRayleigh(x) + b * phaseHaze(x)) * sunlight(rp, mu, uLayer) + (a + b) * multi;
    vec3 step = exp(-e * dt);
    L += T * s * (1.0 - step) / max(e, 1e-9);
    T *= step;
  }
  if (ground > 0.0) {
    vec3 p = normalize(vec3(0, r, 0) + d * len);
    L += T * sunlight(GROUND + 0.01, dot(p, sun), uLayer) * max(0.0, dot(p, sun)) * 0.06 / PI;
  }
  o = vec4(sqrt(L), 1.0);
}`;

// Light arriving at a surface from everywhere except the Sun and Moon themselves, as an
// octahedral map of surface directions. Texel-by-texel sum of 96 looks at the sky.
export const OCTAHEDRAL = `
vec2 octahedral(vec3 n) {
  n /= abs(n.x) + abs(n.y) + abs(n.z);
  vec2 p = n.y >= 0.0 ? n.xz : (1.0 - abs(n.zx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.z >= 0.0 ? 1.0 : -1.0);
  return p * 0.5 + 0.5;
}
`;
const IRRADIANCE = ATMOSPHERE + SUNLIGHT + SKY_LOOKUP + `
in vec2 uv; out vec4 o; uniform int uLayer; uniform vec3 uSun, uMoon; uniform vec3 uSunE[2], uMoonE[2], uNight[2]; uniform bvec2 uUp; uniform float uSize;
vec3 sky(vec3 d) {
  vec3 L = uNight[uLayer], x;
  if (uUp.x) { x = textureLod(uSky, vec3(skyUV(d, uSun), uLayer), 0.0).rgb; L += x * x * uSunE[uLayer]; }
  if (uUp.y) { x = textureLod(uSky, vec3(skyUV(d, uMoon), uLayer + 2), 0.0).rgb; L += x * x * uMoonE[uLayer]; }
  return L;
}
void main() {
  vec2 p = (uv - 0.5) * uSize / (uSize - 1.0) * 2.0;
  vec3 n = vec3(p.x, 1.0 - abs(p.x) - abs(p.y), p.y);
  if (n.y < 0.0) n.xz = (1.0 - abs(n.zx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.z >= 0.0 ? 1.0 : -1.0);
  n = normalize(n);
  vec3 E = vec3(0), up = vec3(0);
  for (int k = 0; k < 96; k++) {
    float z = (float(k) + 0.5) / 96.0, a = float(k) * 2.39996323;
    vec3 d = vec3(sqrt(1.0 - z * z) * cos(a), z, sqrt(1.0 - z * z) * sin(a));
    vec3 s = sky(d);
    E += s * max(0.0, dot(d, n)); up += s * z;
  }
  E *= 2.0 * PI / 96.0; up *= 2.0 * PI / 96.0;
  // Whatever the ground throws back.
  float r = GROUND + 0.06;
  vec3 direct = sunlight(r, uSun.y, uLayer) * uSunE[uLayer] * max(0.0, uSun.y) + sunlight(r, uMoon.y, uLayer) * uMoonE[uLayer] * max(0.0, uMoon.y);
  E += (up + direct) * vec3(0.10, 0.11, 0.07) * (0.5 - 0.5 * n.y);
  // Alpha is what your eyes adapt to: the ground, and a low Sun if there is one in your face.
  vec3 glare = sunlight(r, uSun.y, uLayer) * uSunE[uLayer] * 0.30;
  o = vec4(E, dot(up + max(direct, glare), vec3(0.2126, 0.7152, 0.0722)));
}`;

export function makeSky(gl) {
  const T = target(gl, texture(gl, 256, 64, { layers: 2 }));
  const M = target(gl, texture(gl, 32, 32, { layers: 2 }));
  const S = target(gl, texture(gl, 192, 160, { layers: 4 }));
  const I = target(gl, texture(gl, 16, 16, { layers: 2 }));
  const pT = program(gl, FULLSCREEN, TRANSMITTANCE), pM = program(gl, FULLSCREEN, MULTISCATTER);
  const pS = program(gl, FULLSCREEN, SKYVIEW), pI = program(gl, FULLSCREEN, IRRADIANCE);
  let airKey = ['', ''], skyKey = ['', '', '', ''], irradKey = ['', ''];
  return {
    transmittance: T, sky: S, irradiance: I,
    // Only recomputes the universes that changed.
    update(u) {
      for (let k = 0; k < 2; k++) {
        const key = [u.uRayleigh[k * 3], u.uHaze[k], u.uOzone[k * 3 + 1]].map((x) => x.toPrecision(5)).join();
        const changed = key !== airKey[k];
        if (changed) {
          airKey[k] = key;
          pT.use().set({ ...u, uLayer: k }); fill(gl, T, k);
          pM.use().set({ ...u, uLayer: k, uTransmittance: T }); fill(gl, M, k);
        }
        let skyChanged = changed;
        for (const [light, dir] of [[0, u.uSun], [1, u.uMoon]]) {
          const layer = k + light * 2;
          if (changed) skyKey[layer] = '';
          if (!u.uUp[light]) continue;
          const key2 = dir[1].toFixed(5) + u.uEye.toFixed(3);
          if (skyKey[layer] === key2) continue;
          skyKey[layer] = key2; skyChanged = true;
          pS.use().set({ ...u, uLayer: k, uTransmittance: T, uMulti: M, uLightY: dir[1] }); fill(gl, S, layer);
        }
        const iKey = [
          u.uUp[0] ? 1 : 0, u.uUp[1] ? 1 : 0,
          u.uSun[0].toFixed(5), u.uSun[1].toFixed(5), u.uSun[2].toFixed(5),
          u.uMoon[0].toFixed(5), u.uMoon[1].toFixed(5), u.uMoon[2].toFixed(5),
          u.uSunE[k * 3].toPrecision(5), u.uMoonE[k * 3].toPrecision(5), u.uNight[k * 3].toPrecision(5),
        ].join();
        if (skyChanged || irradKey[k] !== iKey) {
          irradKey[k] = iKey;
          pI.use().set({ ...u, uLayer: k, uTransmittance: T, uSky: S, uSize: 16 }); fill(gl, I, k);
        }
      }
    },
  };
}
