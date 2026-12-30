import { ATMOSPHERE, SKY_LOOKUP, OCTAHEDRAL } from './sky.js';
import { SEEN, SEEN_VERT } from './relativity.js';
import { LAMPS } from './beam.js';
import { DIAL } from './clock.js';
import { WORN } from './glasses.js';

// Two universes share one picture. A pixel finds out which it is in by asking where it is.
export const LIGHT = ATMOSPHERE + SKY_LOOKUP + OCTAHEDRAL + `
uniform sampler2DArray uTransmittance, uIrradiance;
uniform vec3 uSun, uMoon, uSunE[2], uMoonE[2], uNight[2]; uniform float uBow; uniform bvec2 uUp; // whether the Sun, and the Moon, are worth asking
uniform vec3 uCam; uniform float uSplit; uniform float uC[2], uClock[2]; // each universe keeps its own time, in case you go for a ride
uniform float uGoldEdge[2], uWave[2], uDye[2], uSkyK[2], uLamp[2];

int universe() { return gl_FragCoord.x < uSplit ? 0 : 1; }

vec3 arriving(vec3 dir, vec3 E, float h, int u) {
  float r = GROUND + max(h, 0.0) * 0.001 + 0.001, horizon = -sqrt(max(0.0, 1.0 - (GROUND / r) * (GROUND / r)));
  return E * textureLod(uTransmittance, vec3(transmittanceUV(r, max(dir.y, horizon)), u), 0.0).rgb * ramp(-0.0047, 0.0047, dir.y - horizon);
}
vec3 skyAt(vec3 d, int u) {
  vec3 L = uNight[u], x; // the tables hold square roots, see sky.js
  if (uUp.x) { x = textureLod(uSky, vec3(skyUV(d, uSun), u), 0.0).rgb; L += x * x * uSunE[u]; }
  if (uUp.y) { x = textureLod(uSky, vec3(skyUV(d, uMoon), u + 2), 0.0).rgb; L += x * x * uMoonE[u]; }
  return L;
}
vec3 ambient(vec3 n, int u) { return textureLod(uIrradiance, vec3((octahedral(n) - 0.5) * 15.0 / 16.0 + 0.5, u), 0.0).rgb; }

// It rains in the mornings. A drop sends light back 42° from where it was going, whatever the speed of light is,
// because water still bends it by the same amount. The faint stripes inside are interference, and those do move.
vec3 bump(vec3 x, float w) { return exp(-x * x / (w * w)); }
vec3 rainbow(vec3 d, int u) {
  float a = acos(clamp(-dot(d, uSun), -1.0, 1.0)) * 57.29578; if (a > 58.0) return vec3(0);
  vec3 first = vec3(42.3, 41.55, 40.75), second = vec3(50.3, 51.3, 52.6), in_ = first - a;
  vec3 stripes = 0.24 * exp(-in_ / 1.1) * cos(6.2832 * in_ / (0.62 * pow(uWave[u], 0.6667))) * ramp(0.35, 0.8, in_);
  vec3 bow = bump(in_, 0.62) + max(stripes, -0.1) + bump(second - a, 0.95) * 0.30 + 0.16 * ramp(0.0, 1.6, in_) + 0.035;
  return bow * uBow * arriving(uSun, uSunE[u], 800.0, u) * 0.021;
}

// The air between you and it.
vec3 through(vec3 colour, vec3 p, int u, out vec3 air) {
  vec3 ray = p - uCam; float km = length(ray) * 0.001; vec3 d = ray / (km * 1000.0);
  float h0 = max(uCam.y, 0.0) * 0.001, dh = p.y * 0.001 + km * km / 12720.0 - h0;
  float a = abs(dh) < 1e-3 ? exp(-h0 / 8.435) : exp(-h0 / 8.435) * 8.435 * (1.0 - exp(-dh / 8.435)) / dh;
  float b = abs(dh) < 1e-3 ? exp(-h0 / 1.2) : exp(-h0 / 1.2) * 1.2 * (1.0 - exp(-dh / 1.2)) / dh;
  vec3 perKm = uRayleigh[u] * a + uHaze[u] * HAZE_ABSORBS * b;
  vec3 T = exp(-perKm * km), Tinf = exp(-(uRayleigh[u] * 291.0 + uHaze[u] * HAZE_ABSORBS * 105.0));
  vec3 rim = normalize(vec3(d.x, max(d.y, 0.0) + 0.012, d.z));
  vec3 glow = skyAt(rim, u); float dusk = ramp(0.03, -0.05, uSun.y) * exp(-km / 14.0);
  if (dusk > 0.0) glow = mix(glow, min(glow, ambient(vec3(0, 1, 0), u) / PI), dusk); // after sunset the glow is a long way up and a long way off, not in front of the car
  air = glow * min((1.0 - T) / (1.0 - Tinf), vec3(1.0));
  if (uBow > 0.0) air += rainbow(d, u) * (1.0 - exp(-km / 3.5));
  return colour * T + air;
}
vec3 through(vec3 colour, vec3 p, int u) { vec3 air; return through(colour, p, u, air); }

float ggx(float nh, float a) { float a2 = a * a, d = nh * nh * (a2 - 1.0) + 1.0; return a2 / (PI * d * d); }
float smith(float nv, float nl, float a) {
  float k = a * 0.5; return 0.25 / ((nv * (1.0 - k) + k) * (nl * (1.0 - k) + k));
}
vec3 schlick(vec3 f0, float x) { return f0 + (1.0 - f0) * pow(1.0 - x, 5.0); }
`;

// Eyes. Each side is exposed the way someone standing in it would have adapted.
export const EYES = `
uniform float uPre[2], uAdapt, uBoth, uAround[2]; // uAround: lux from whatever has been left on
float eye(int u, out float night) {
  float E = 0.0; for (int i = 0; i < 4; i++) { ivec2 p = ivec2(7 + (i & 1), 7 + (i >> 1)); E += (texelFetch(uIrradiance, ivec3(p, u), 0).a + uBoth * texelFetch(uIrradiance, ivec3(p, 1 - u), 0).a) * 0.25; }
  E += uAround[u] * uPre[u] / 128000.0; // nobody's eyes adapt to total darkness next to a lighthouse
  float cd = E / uPre[u] * 128000.0 * 0.18 / 3.14159, key = 1.03 - 2.0 / (2.0 + log(cd + 1.0) / 2.302585);
  night = 1.0 - ramp(-2.6, 0.6, log(cd + 1e-6) / 2.302585);
  return 0.30 * mix(1.0, 0.42, night) * pow(key / 0.75, 0.80) / max(E * 0.18 / 3.14159, 1e-9);
}
`;

export const NOISE = `
uniform sampler2D uNoise; // 256 × 256 random numbers. The graphics card is very good at the space between them
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float value(vec2 p) { vec2 i = floor(p), f = p - i; return textureLod(uNoise, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 256.0, 0.0).r; }
const mat2 TURN = mat2(1.6, 1.2, -1.2, 1.6);
float fbm(vec2 p, int n) { float s = 0.0, a = 0.5; for (int i = 0; i < n; i++) { s += a * value(p); p = TURN * p + 7.3; a *= 0.5; } return s; }
`;

// What reaches you, if you might be on a bicycle. infra: how much brighter it is in the infrared than in red.
const ARRIVED = SEEN + `
vec3 arrived(vec3 L, float infra, vec3 p, int u) {
  vec3 air, here = through(L, p, u, air); if (uGo == vec3(0)) return here;
  return shifted(vec4(here, max(0.0, here.r - air.r) * infra + air.r * 0.45), normalize(p - uCam));
}
`;

// Is there anything between here and the Sun? See trust() in scene.js for why there are three ways of asking.
export const SUNNY = `
#if SHADOWS == 2
uniform highp sampler2DShadow uShadow;
float sunny(vec3 q) { return texture(uShadow, q); }
#elif SHADOWS == 1
uniform highp sampler2D uShadow;
float sunny(vec3 q) {
  vec2 p = q.xy * 2048.0 - 0.5, i = floor(p), f = p - i; ivec2 k = ivec2(i);
  vec4 d = step(vec4(q.z), vec4(texelFetch(uShadow, k, 0).r, texelFetch(uShadow, k + ivec2(1, 0), 0).r, texelFetch(uShadow, k + ivec2(0, 1), 0).r, texelFetch(uShadow, k + ivec2(1, 1), 0).r));
  return mix(mix(d.x, d.y, f.x), mix(d.z, d.w, f.x), f.y);
}
#else
float sunny(vec3 q) { return 1.0; }
#endif
`;

export const SURFACE_VERT = SEEN_VERT + `
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; layout(location=2) in vec4 aPaint; layout(location=3) in vec2 aUV; layout(location=4) in float aAO;
uniform mat4 uView, uModel; uniform float uOwnAO; uniform vec3 uCam;
out vec3 vPos, vLocal; centroid out vec3 vNormal, vPaint; centroid out float vAO; out vec2 vUV; flat out int vMat;
void main() {
  vec4 p = uModel * vec4(aPos, 1.0);
  vPos = p.xyz; vLocal = aPos; vNormal = mat3(uModel) * aNormal; vUV = aUV; vPaint = aPaint.rgb * aPaint.rgb;
  vAO = mix(1.0, aAO, uOwnAO); vMat = int(aPaint.a * 255.0 + 0.5);
  gl_Position = uView * vec4(seen(p.xyz, uCam), 1.0);
}`;

export const SURFACE_FRAG = LIGHT + NOISE + SUNNY + ARRIVED + LAMPS + `
in vec3 vPos, vLocal; centroid in vec3 vNormal, vPaint; centroid in float vAO; in vec2 vUV;
#ifdef MADE_OF  // one material, known in advance, so the compiler can throw the rest away
const int vMat = MADE_OF;
#else
flat in int vMat;
#endif
uniform mat4 uShadowView; uniform float uLit, uPre[2]; uniform vec3 uKey; uniform vec4 uParked;
layout(location=0) out vec4 o;
#if defined(MADE_OF) && MADE_OF == 14
${DIAL}
#endif
#ifdef WORN // things with sunglasses on them, from near enough to notice
${WORN}
#endif

float shadow(vec3 p, vec3 n) {
#ifdef WORN
  vec4 s = uShadowView * vec4(p + n * min(0.012, 0.0025 / length(vec3(uShadowView[0][0], uShadowView[1][0], uShadowView[2][0]))), 1.0);
#else
  vec4 s = uShadowView * vec4(p + n * 0.012, 1.0);
#endif
  vec3 q = s.xyz * 0.5 + 0.5;
  if (any(lessThan(q, vec3(0.002))) || any(greaterThan(q, vec3(0.998)))) return 1.0;
  float a = hash(gl_FragCoord.xy) * 6.283, sum = 0.0;
  for (int i = 0; i < 12; i++) {
    float r = sqrt((float(i) + 0.5) / 12.0) * 1.9 / 2048.0, t = a + float(i) * 2.39996;
    sum += sunny(vec3(q.xy + r * vec2(cos(t), sin(t)), q.z - 0.00022));
    if (i == 3 && (sum < 0.01 || sum > 3.99)) { sum *= 3.0; break; } // the first four agree, so stop asking
  }
  float edge = max(abs(s.x), abs(s.y));
  return mix(sum / 12.0, 1.0, ramp(0.85, 0.98, edge));
}

// What a shiny thing sees when it looks that way.
vec3 surroundings(vec3 d, float rough, int u) {
  vec3 up = skyAt(normalize(vec3(d.x, max(d.y, 0.015 + rough * 0.3), d.z)), u);
  vec3 down = ambient(vec3(0, 1, 0), u) * vec3(0.055, 0.058, 0.040) + arriving(uSun, uSunE[u], 60.0, u) * max(uSun.y, 0.0) * vec3(0.05, 0.05, 0.035);
  return mix(down, up, ramp(-0.05 - rough * 0.6, 0.05 + rough * 0.6, d.y));
}

void main() {
  int u = universe();
  vec3 n = normalize(vNormal), v = normalize(uCam - vPos), albedo = vPaint;
  float dist = length(uCam - vPos), rough = 0.85, metal = 0.0, coat = 0.0, thin = 0.0, infra = 1.0; vec3 f0 = vec3(0.04), glow = vec3(0);

#if defined(MADE_OF) && MADE_OF == 13
  {               // the headland: grass, showing rock where it is steep and gravel where people park
    // Work out what it is first, and only then what it looks like.
    float close = ramp(17.0, 2.0, dist), stones = 0.0, cliff = 0.0, p1 = 0.5, broad = 0.0, a = 0.47; vec2 s = TURN * vPos.xz * 37.0; vec3 q = vPos * 0.55;
    if (vUV.y > 0.001) { p1 = value(s); broad = fbm(vPos.xz * 0.9, 4) - 0.47; stones = ramp(0.25, 0.75, vUV.y + (p1 - 0.5) * 0.5 * close + broad * 0.6); }
    if (vUV.x > 0.001) { a = fbm(q.xz + q.y * 1.7, 5); cliff = ramp(0.3, 0.7, vUV.x + (a - 0.47) * 0.6); }
    vec3 grass = albedo, grassN = vec3(0), rock = albedo, rockN = vec3(0), gravel = albedo, gravelN = vec3(0);
    if (stones < 1.0 && cliff < 1.0) {
      float under = ramp(15.0, 4.0, dist), fine = fbm(vPos.xz * 21.0, 2); if (under > 0.0) fine = mix(fine, fbm(TURN * vPos.xz * 67.0, 2), under); // close enough to see between the blades
      grass *= (1.0 + ((fbm(vPos.xz * 2.3, 3) - 0.45) * 0.8 + (fine - 0.4) * 0.7) * ramp(400.0, 30.0, dist)) * (1.0 - 0.28 * under);
      if (dist < 40.0) grassN = vec3(value(vPos.xz * 23.0) - 0.5, 0, value(vPos.zx * 23.0 + 3.0) - 0.5) * 0.3 * ramp(40.0, 12.0, dist) * (1.0 - 0.7 * under);
    }
    if (cliff > 0.0) { float b = fbm(vec2(q.x + q.z, q.y * 3.1), 4); rock *= 0.55 + a * 0.6 + b * 0.35; rockN = (vec3(a, b, fbm(q.zy * 1.9 + 4.0, 4)) - 0.48) * 0.95 * ramp(700.0, 80.0, dist); }
    if (stones > 0.0) {
      gravel *= 0.86 + ((p1 - 0.5) * 0.5 + (value(s * 2.3 + 5.0) - 0.5) * 0.5) * close + broad * 0.5;
      if (close > 0.0) gravelN = vec3(value(s + 0.4) - value(s - 0.4), 0, value(s.yx + 9.4) - value(s.yx + 8.6)) * 0.12 * close;
    }
    albedo = mix(mix(grass, rock, cliff), gravel, stones); n = normalize(n + mix(mix(grassN, rockN, cliff), gravelN, stones));
    thin = 0.35 * (1.0 - stones) * (1.0 - cliff); infra = 1.0 + thin * 11.0;                                // grass is brilliant in the infrared
  }
#elif defined(MADE_OF) && MADE_OF == 15
  {        // the other side of the bay
    vec2 q = vPos.xz * 0.004; float a = fbm(q, 6);
    albedo *= 0.62 + a * 0.8; infra = clamp(1.0 + (albedo.g / albedo.r - 1.0) * 9.0, 1.0, 5.0); n = normalize(n + (vec3(fbm(q * 3.0, 4), 0.5, fbm(q.yx * 3.0 + 8.0, 4)) - 0.48) * 0.55);
  }
#elif defined(MADE_OF) && MADE_OF == 14
  vec2 dial = vLocal.xy - vec2(0, 0.052); rough = 0.6; coat = 1.0; albedo = mix(albedo, vec3(0.016, 0.017, 0.019), texture(uDial, vUV).r); // a clock face
  glow = albedo * vec3(1.0, 0.80, 0.52) * 0.10 * ramp(0.02, -0.06, uSun.y) * uPre[u] / 128000.0; // with a small bulb in it, for the night. Candela per square metre
#else
  if (vMat == 7) {         // stone
    vec3 q = vLocal * 5.0; float a = fbm(q.xz + q.y * 1.7, 4), b = fbm(vec2(q.x + q.z, q.y * 3.1) * 2.0, 3);
    albedo *= 0.62 + a * 0.5 + b * 0.35; n = normalize(n + (vec3(a, b, fbm(q.zy * 1.9 + 4.0, 3)) - 0.46) * 0.35);
    float close = ramp(14.0, 3.0, dist);
    if (close > 0.0) {            // it has been outdoors for some time: pits, grain, and lichen where the rain runs
      vec3 g = vLocal * 31.0 + n * 2.0; float c1 = fbm(g.xz + g.y * 1.3, 3), c2 = fbm(vec2(g.x + g.z, g.y * 1.7) + 5.0, 3), pit = ramp(0.36, 0.22, c1), near = ramp(1.7, 0.6, dist); // and from where a butterfly stands, mostly grain
      n = normalize(n + (vec3(c1, c2, value(g.zy * 1.7)) - 0.45) * vec3(0.75, 0.45, 0.75) * close * (1.0 - 0.7 * near));
      albedo *= mix(1.0, (0.70 + c2 * 0.62) * (1.0 - 0.45 * pit), close * (1.0 - 0.72 * near));
      if (near > 0.0) { vec2 m = vLocal.xz * 330.0 + vLocal.y * 170.0; float d1 = fbm(m, 3), d2 = value(m * 0.31 + 7.0); albedo *= mix(1.0, (0.62 + d1 * 0.80) * (0.88 + d2 * 0.24), near); n = normalize(n + vec3(d1 - 0.44, 0.0, value(m.yx * 0.9) - 0.5) * 0.30 * near); }
      float lichen = ramp(0.60, 0.70, fbm(vLocal.xz * 3.1 + vLocal.y * 2.0 + 17.0, 4) + (c1 - 0.45) * 0.30) * ramp(0.1, 0.7, n.y);
      albedo = mix(albedo, mix(vec3(0.40, 0.39, 0.30), vec3(0.42, 0.26, 0.05), ramp(0.52, 0.62, value(vLocal.xz * 4.3 + 40.0))) * (0.6 + 0.8 * c2), lichen * 0.75 * close);
    }
  }
#ifndef MADE_OF
  else if (vMat == 1) { rough = 0.42; coat = 1.0; albedo = mix(albedo, vec3(dot(albedo, vec3(0.3, 0.5, 0.2))) * vec3(1.16, 1.02, 0.80), 0.42) * 1.12; }
  else if (vMat == 2) { rough = 0.04; f0 = vec3(0.045); albedo = vec3(0.01); coat = 1.0; }
  else if (vMat == 3) { rough = 0.16; metal = 1.0; f0 = vec3(0.56, 0.57, 0.58); }
  else if (vMat == 4) {           // gold, for as long as relativity holds
    rough = 0.17; metal = 1.0;
    f0 = 0.40 + 0.56 / (1.0 + exp((vec3(1.92, 2.28, 2.76) - uGoldEdge[u]) / 0.115));
  } else if (vMat == 5) { rough = 0.7; albedo = vec3(0.022); }
  else if (vMat == 6) { rough = 0.75; float g = fbm(vec2(vLocal.x * 3.0, (vLocal.y + vLocal.z) * 70.0), 3); albedo *= 0.75 + g * 0.5; }
  else if (vMat == 9) { rough = 0.05; metal = 1.0; f0 = vec3(0.74, 0.75, 0.76); }
  else if (vMat == 10) {
    thin = 0.6; rough = 0.9;
#ifdef WORN
    vec2 q = vLocal.xz * 760.0 + vLocal.y * 900.0; n = normalize(n + (vec3(value(q), 0.5, value(q.yx + 40.0)) - 0.5) * 0.55 * ramp(2.0, 0.4, dist)); // a towel
#endif
  }
  else if (vMat == 11) { rough = 0.08; coat = 1.0; f0 = vec3(0.05); glow = min(uKey * pow(vec3(uLamp[u]), vec3(0.91, 1.05, 1.23)) * uLit * uPre[u] / 128000.0, vec3(20000.0)); } // a tired filament is an orange one
  else if (vMat == 12) { rough = 0.2; coat = 1.0; }
  else if (vMat == 8) {           // morpho: not blue, just the right size
    float nv = abs(dot(n, v)), blue = ramp(0.02, 0.16, vPaint.b - vPaint.r); vec3 e = vec3(1.92, 2.28, 2.76);
    float peak = 2.52 * uWave[u] / sqrt(1.0 - (1.0 - nv * nv) / 6.0); // the photons that fit between its ridges
    vec3 fit = exp(-pow((e - peak) / 0.33, vec3(2.0)));
    albedo = mix(vPaint, vec3(0.055, 0.034, 0.021) * (0.6 + vPaint.b), blue); // underneath, it was always brown
    f0 = vec3(0.03) + fit * vec3(0.2, 0.8, 1.0) * 0.8 * blue; metal = 1.0; rough = mix(0.95, 0.5, fit.b * blue);
  }
#endif
#endif
  if (!gl_FrontFacing) n = -n;
  float away = dot(n, v); if (away < 0.02) n = normalize(n + v * (0.02 - away)); // edges face you whether they like it or not

  float ao = vAO;
#if defined(MADE_OF) && MADE_OF == 13
  { // very little light gets under a car
    vec2 q = vPos.xz - uParked.xy; q = abs(vec2(q.x * uParked.z - q.y * uParked.w, q.x * uParked.w + q.y * uParked.z)) - vec2(1.35, 0.42);
    ao *= mix(0.12, 1.0, ramp(-0.05, 0.62, length(max(q, 0.0)) + min(max(q.x, q.y), 0.0)));
  }
#endif
  float lit = dist < 60.0 ? shadow(vPos, normalize(gl_FrontFacing ? vNormal : -vNormal)) : 1.0;
#if defined(MADE_OF) && MADE_OF == 14
  float pixel = max(fwidth(dial.x), fwidth(dial.y)); lit *= reached(dial, (uSun.y > -0.02 ? uSun : uMoon) * mat3(uModel), uHands[u], pixel + 0.00015);
  ao *= 0.72 + 0.28 * reached(dial, vec3(0, 0, 1), uHands[u], pixel + 0.004);
#endif
  vec3 E = ambient(n, u) * ao, diffuse = E, spec = vec3(0);
  float graze = vMat == 8 ? 0.0 : 1.0; vec3 r = reflect(-v, n); float nv = max(dot(n, v), 1e-3);
  vec3 tx = dFdx(vNormal), ty = dFdy(vNormal); float bumpy = min(0.6 * (dot(tx, tx) + dot(ty, ty)), 0.25); // thin chrome, seen from far away, is not a mirror
  float a = sqrt(min(1.0, rough * rough * rough * rough + bumpy)); rough = sqrt(a);
  for (int i = 0; i < 2; i++) {
    if (i == 0 ? uSun.y < -0.02 : (uMoon.y < 0.0 || uSun.y > 0.05)) continue;
    vec3 l = i == 0 ? uSun : uMoon, Ei = arriving(l, i == 0 ? uSunE[u] : uMoonE[u], vPos.y, u);
#ifdef WORN
    Ei *= worn(vPos, l, u);
#endif
    float s = (i == 0) == (uSun.y > -0.02) ? lit : 1.0;
    float nl = dot(n, l), wrap = max(0.0, (nl + thin) / (1.0 + thin)), back = thin * max(0.0, -nl) * 0.6;
    diffuse += Ei * s * (wrap + back);
    if (nl > 0.0) {
      vec3 h = normalize(l + v); float nh = max(dot(n, h), 0.0), vh = max(dot(v, h), 0.0);
      spec += Ei * s * nl * mix(f0, schlick(f0, vh), graze) * ggx(nh, max(a, 0.004)) * smith(nv, nl, a) * (metal + (1.0 - metal) * (coat > 0.0 ? 0.35 : 0.6));
      if (coat > 0.0) spec += Ei * s * nl * schlick(vec3(0.04), vh) * ggx(nh, max(0.0035, sqrt(bumpy))) * smith(nv, nl, 0.06);
    }
  }
  diffuse += lamplight(vPos, n, thin, u) * ao;
  float open = clamp(ao * 1.25 - 0.1, 0.0, 1.0);
  vec3 F = schlick(f0, nv);
  if (metal > 0.5) spec += surroundings(r, rough, u) * (vMat == 8 ? f0 : f0 + (max(vec3(1.0 - rough), f0) - f0) * pow(1.0 - nv, 5.0)) * open;
  else spec += surroundings(r, coat > 0.0 ? max(0.02, sqrt(sqrt(bumpy))) : rough, u) * min(F, vec3(0.6)) * open * ao * (coat > 0.0 ? 1.0 : (1.0 - rough) * 0.8);
  vec3 L = albedo / PI * diffuse * (vMat == 8 ? 1.0 : 1.0 - metal) + spec;
  L = min(L, (diffuse + 1e-6) * 14.0 + dot(E, vec3(3.0))) + glow;
  float alpha = vMat == 2 ? clamp(0.16 + F.g * 1.2, 0.0, 1.0) : 1.0;
  o = vec4(arrived(L, infra, vPos, u), alpha);
  if (vMat == 2) o.rgb /= max(alpha, 1e-3) * 1.0;
}`;

// Soap. A film a few hundred nanometres thick, thinner at the top because soap is wet.
export const BUBBLE_VERT = `
layout(location=0) in vec3 aPos; layout(location=1) in vec4 iAt;
uniform mat4 uView; out vec3 vPos, vNormal; flat out float vSeed;
void main() { vNormal = aPos; vPos = iAt.xyz + aPos * iAt.w; vSeed = iAt.x * 7.0 + iAt.w * 91.0; gl_Position = uView * vec4(vPos, iAt.w > 0.0 ? 1.0 : 0.0); }`;
export const BUBBLE_FRAG = LIGHT + NOISE + `
in vec3 vPos, vNormal; flat in float vSeed; layout(location=0) out vec4 o;
float film(float eV, float d, float cosT, int u) {   // both faces reflect 2%, and argue about it
  float s = sin(2.0 * PI * 1.33 * d * cosT * eV / (1239.84 * uWave[u])); return 0.08 * s * s;
}
void main() {
  int u = universe(); vec3 n = normalize(vNormal), v = normalize(uCam - vPos); if (dot(n, v) < 0.0) n = -n;
  float nv = max(dot(n, v), 0.02), cosT = sqrt(1.0 - (1.0 - nv * nv) / 1.769);
  vec2 q = vec2(atan(vNormal.z, vNormal.x) * 1.3 + vSeed, vNormal.y * 2.2 - uClock[u] * 0.05);
  float swirl = fbm(q + fbm(q * 1.7 + uClock[u] * 0.07, 3) * 1.6, 4) - 0.47, d = mix(620.0, 130.0, ramp(-1.0, 1.0, vNormal.y)) * (1.0 + swirl * 0.9);
  vec3 R = vec3(film(1.82, d, cosT, u) + film(1.95, d, cosT, u) + film(2.05, d, cosT, u), film(2.18, d, cosT, u) + film(2.28, d, cosT, u) + film(2.4, d, cosT, u), film(2.62, d, cosT, u) + film(2.76, d, cosT, u) + film(2.9, d, cosT, u)) / 3.0;
  float grazing = pow(1.0 - nv, 5.0); R = R * (1.0 + 9.0 * pow(1.0 - nv, 2.5)) + grazing * 0.35;
  vec3 r = reflect(-v, n), ground = ambient(vec3(0, 1, 0), u) * 0.06 + arriving(uSun, uSunE[u], 60.0, u) * max(uSun.y, 0.0) * 0.045;
  vec3 seen = mix(ground, skyAt(normalize(vec3(r.x, max(r.y, 0.02), r.z)), u), ramp(-0.06, 0.06, r.y)) + ambient(vec3(0, 1, 0), u) * 0.05;
  vec3 L = seen * R * 3.0;
  for (int i = 0; i < 2; i++) { vec3 l = i == 0 ? uSun : uMoon; if (l.y > 0.0) L += arriving(l, i == 0 ? uSunE[u] : uMoonE[u], 60.0, u) * R * (ggx(max(dot(n, normalize(l + v)), 0.0), 0.012) * 0.02); }
  o = vec4(L, clamp(max(R.r, max(R.g, R.b)) * 1.1 + grazing * 0.3, 0.0, 0.7));
}`;

export const SHADOW_FRAG = `void main() {}`;

export const GRASS_VERT = LIGHT.replace('int universe() { return gl_FragCoord.x < uSplit ? 0 : 1; }', '') + SUNNY + ARRIVED + LAMPS.replace('fwidth(r)', '0.0') + `
layout(location=0) in vec4 iAt; layout(location=1) in vec4 iB; layout(location=2) in vec2 iSlope;
uniform mat4 uView, uShadowView; uniform float uSplitNdc; uniform vec2 uShift; // how far to move this one, and which way to start from
centroid out vec3 vColor;
vec3 seen(vec3 p, vec3 eye) { if (uGo == vec3(0)) return p; vec3 q = p - eye; float r = length(q); return eye + aberrate(q / r, uGo) * r; }
void main() {
  vec2 over = uShift.x * vec2(cos(iB.z * 6.283 + uShift.y), sin(iB.z * 6.283 + uShift.y)); vec4 iA = iAt + vec4(over.x, dot(iSlope, over), over.y, uShift.y);
  vec4 at = uView * vec4(seen(iA.xyz, uCam), 1.0);
  if (distance(iA.xyz, uCam) < 0.8 || at.w < -0.5 || abs(at.x) > at.w * 1.12 + 0.8 || abs(at.y) > at.w * 1.15 + 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vColor = vec3(0); return; }
  int k = gl_VertexID; float t = float(k / 2) / 3.0, side = (k & 1) == 0 ? -1.0 : 1.0;
  if (k == 6) { t = 1.0; side = 0.0; }
  float s = sin(iA.w), c = cos(iA.w), h = iB.x, w = 0.0042 * iB.w * (1.0 - t * 0.75) * (0.7 + 0.6 * iB.z) * max(1.0, distance(iA.xyz, uCam) / 9.0);
  int u0 = at.x < uSplitNdc * at.w ? 0 : 1; float when = uClock[u0] - distance(iA.xyz, uCam) / uC[u0]; // old news from every blade
  float gust = sin(when * 1.15 + iA.x * 0.21 + iA.z * 0.17) * 0.5 + sin(when * 2.7 + iA.x * 0.9 + iB.z * 6.0) * 0.22;
  float lean = (0.22 + 0.5 * iB.z + gust * 0.20) * h;
  vec3 bend = vec3(s * lean * 0.7 + lean * 0.65, 0, c * lean * 0.7) * t * t;
  vec3 p = iA.xyz + vec3(c, 0, -s) * side * w + vec3(0, h * t * (1.0 - 0.18 * t), 0) + bend;
  vec4 clip = uView * vec4(seen(p, uCam), 1.0); gl_Position = clip;
  int u = clip.x < uSplitNdc * clip.w ? 0 : 1;
  vec3 n = normalize(vec3(s * 0.55 + side * c * 0.35, 1.0 - t * 0.35, c * 0.55 - side * s * 0.35));
  vec3 v = normalize(uCam - p);
  vec4 sh = uShadowView * vec4(p, 1.0); vec3 q = sh.xyz * 0.5 + 0.5;
  float lit = max(abs(sh.x), abs(sh.y)) < 0.96 ? sunny(vec3(q.xy, q.z - 0.0012)) : 1.0;
  vec3 diffuse = ambient(n, u) * mix(0.28, 1.0, t);
  for (int i = 0; i < 2; i++) {
    if (i == 0 ? uSun.y < -0.02 : (uMoon.y < 0.0 || uSun.y > 0.05)) continue;
    vec3 l = i == 0 ? uSun : uMoon, Ei = arriving(l, i == 0 ? uSunE[u] : uMoonE[u], p.y, u);
    float nl = dot(n, l), through_ = pow(max(0.0, dot(-v, l)), 4.0);
    diffuse += Ei * lit * mix(0.35, 1.0, t) * (max(0.0, nl * 0.75 + 0.25) + vec3(0.75, 0.85, 0.28) * through_ * 0.55);
  }
  diffuse += lamplight(p, n, 0.6, u) * mix(0.35, 1.0, t);
  vec3 tint = mix(vec3(0.062, 0.105, 0.020), vec3(0.235, 0.205, 0.085), iB.y * (0.6 + 0.4 * t));
  vColor = arrived(tint / PI * diffuse, 5.0, p, u);
}`;
export const GRASS_FRAG = `
centroid in vec3 vColor; layout(location=0) out vec4 o;
void main() { o = vec4(max(vColor, 0.0), 1.0); }`;

export const SEA_VERT = LIGHT.replace('int universe() { return gl_FragCoord.x < uSplit ? 0 : 1; }', '') + SEEN_VERT + `
layout(location=0) in vec3 aPos; uniform mat4 uView;
out vec3 vPos; flat out vec3 vSeaSun0, vSeaSun1, vSeaMoon0, vSeaMoon1, vSeaDown0, vSeaDown1;
void main() {
  vPos = aPos; gl_Position = uView * vec4(seen(aPos, uCam), 1.0);
  vSeaSun0 = uSun.y >= -0.01 ? arriving(uSun, uSunE[0], 0.0, 0) : vec3(0);
  vSeaSun1 = uSun.y >= -0.01 ? arriving(uSun, uSunE[1], 0.0, 1) : vec3(0);
  vSeaMoon0 = uMoon.y >= -0.01 && uSun.y <= 0.05 ? arriving(uMoon, uMoonE[0], 0.0, 0) : vec3(0);
  vSeaMoon1 = uMoon.y >= -0.01 && uSun.y <= 0.05 ? arriving(uMoon, uMoonE[1], 0.0, 1) : vec3(0);
  vSeaDown0 = ambient(vec3(0, 1, 0), 0) + (uSun.y > 0.0 ? vSeaSun0 * uSun.y : vSeaMoon0 * max(uMoon.y, 0.0));
  vSeaDown1 = ambient(vec3(0, 1, 0), 1) + (uSun.y > 0.0 ? vSeaSun1 * uSun.y : vSeaMoon1 * max(uMoon.y, 0.0));
}`;
export const SEA_FRAG = LIGHT + NOISE + SEEN + LAMPS + `
in vec3 vPos; flat in vec3 vSeaSun0, vSeaSun1, vSeaMoon0, vSeaMoon1, vSeaDown0, vSeaDown1;
uniform sampler2D uWaves;
layout(location=0) out vec4 o;
void main() {
  int u = universe(); vec3 v = uCam - vPos; float dist = length(v); v /= dist;
  float t = uClock[u] - dist / uC[u];            // you see the wave that was there when the light left
  vec2 p = vPos.xz;
  vec4 w = texture(uWaves, p / 97.0 + t * vec2(0.021, 0.016)) * vec4(0.55, 0.55, 0.3025, 0);
  vec4 w2 = texture(uWaves, p.yx / 31.0 * vec2(1, -1) + t * vec2(-0.037, 0.031)) * vec4(0.62, 0.62, 0.3844, 0);
  vec4 w3 = texture(uWaves, (TURN * p) / 17.0 + t * vec2(0.06, -0.05)) * vec4(0.62, 0.62, 0.3844, 0);
  float calm = 0.72 + 0.5 * fbm(p / 420.0 + t * 0.004, 3);   // cat's paws
  vec2 slope = (w.xy + w2.yx * vec2(-1, 1) + w3.xy) * calm;
  float rough2 = max(0.0, (w.z - dot(w.xy, w.xy)) + (w2.z - dot(w2.xy, w2.xy)) + (w3.z - dot(w3.xy, w3.xy))) * calm * calm + 0.0012;
  vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
  float nv = max(dot(n, v), 0.02), sigma = sqrt(rough2);
  float F = 0.02 + 0.98 * pow(1.0 - nv, 5.0 * exp(-2.69 * sigma)) / (1.0 + 22.7 * pow(sigma, 1.5));
  vec3 r = reflect(-v, n); r.y = abs(r.y) + sigma * 0.55; r = normalize(r);
  vec3 L = skyAt(r, u) * F;
  // Water is blue twice over: it eats red (∝ 1/c) and hands back blue (∝ 1/c⁴ from the water itself).
  vec3 absorb = vec3(0.46, 0.062, 0.016) * uDye[u] + vec3(0.03, 0.03, 0.075), back = vec3(0.0006, 0.0014, 0.0034) * uSkyK[u] + 0.0011;
  vec3 deep = 0.33 * back / (absorb + back) * 0.9, down = u == 0 ? vSeaDown0 : vSeaDown1;
  L += deep / PI * down * (1.0 - F) * 0.55;
  for (int i = 0; i < 2; i++) {
    vec3 l = i == 0 ? uSun : uMoon;
    if (l.y < -0.01 || (i == 1 && uSun.y > 0.05)) continue;
    vec3 h = normalize(l + v); float hn = dot(h, n);
    float s2 = rough2 + 0.0006, tan2 = (1.0 - hn * hn) / (hn * hn), D = exp(-tan2 / s2) / (PI * s2);
    float f = 0.02 + 0.98 * pow(1.0 - max(dot(v, h), 0.0), 5.0);
    vec3 Ei = i == 0 ? (u == 0 ? vSeaSun0 : vSeaSun1) : (u == 0 ? vSeaMoon0 : vSeaMoon1);
    L += Ei * f * D / (4.0 * pow(hn, 4.0) * max(nv, 0.05));
  }
  if (uLampE[u] > 0.0) {                     // the lighthouse, in the water: some of it glints, a little of it comes back
    vec3 l, E = lighthouse(vPos, u, l), h = normalize(l + v); float hn = max(dot(h, n), 0.05), s2 = rough2 + 0.004;
    float D = exp(-(1.0 - hn * hn) / (hn * hn) / s2) / (PI * s2), f = 0.02 + 0.98 * pow(1.0 - max(dot(v, h), 0.0), 5.0);
    L += E * (f * D / (4.0 * pow(hn, 4.0) * max(nv, 0.05)) + (deep + 0.02) / PI * max(l.y, 0.02));
  }
  for (int i = 0; i < 8; i++) {              // and anything going off above it
    if (i >= uBangs) break; vec3 l, E = flash(vPos, i, u, l); if (E.r + E.g + E.b <= 0.0) continue;
    vec3 h = normalize(l + v); float hn = max(dot(h, n), 0.05), s2 = rough2 + 0.012;
    float D = exp(-(1.0 - hn * hn) / (hn * hn) / s2) / (PI * s2), f = 0.02 + 0.98 * pow(1.0 - max(dot(v, h), 0.0), 5.0);
    L += E * (f * D / (4.0 * pow(hn, 4.0) * max(nv, 0.05)) + (deep + 0.006) / PI * max(l.y, 0.02));
  }
  o = vec4(shifted(plain(through(L, vPos, u)), -v), 1.0);
}`;

export const SKY_VERT = LIGHT.replace('int universe() { return gl_FragCoord.x < uSplit ? 0 : 1; }', '') + `
out vec2 uv; flat out vec3 vCloudAmb0, vCloudAmb1, vCloudSun0, vCloudSun1, vCloudMoon0, vCloudMoon1;
void main() {
  uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(uv * 2.0 - 1.0, 1.0, 1.0);
  vCloudAmb0 = ambient(vec3(0, 1, 0), 0) * 0.10 + ambient(vec3(0, -1, 0), 0) * 0.12;
  vCloudAmb1 = ambient(vec3(0, 1, 0), 1) * 0.10 + ambient(vec3(0, -1, 0), 1) * 0.12;
  vCloudSun0 = uUp.x ? arriving(uSun, uSunE[0], 7500.0, 0) : vec3(0);
  vCloudSun1 = uUp.x ? arriving(uSun, uSunE[1], 7500.0, 1) : vec3(0);
  vCloudMoon0 = uUp.y ? arriving(uMoon, uMoonE[0], 7500.0, 0) : vec3(0);
  vCloudMoon1 = uUp.y ? arriving(uMoon, uMoonE[1], 7500.0, 1) : vec3(0);
}`;
export const SKY_FRAG = LIGHT + NOISE + SEEN + `
in vec2 uv; flat in vec3 vCloudAmb0, vCloudAmb1, vCloudSun0, vCloudSun1, vCloudMoon0, vCloudMoon1;
uniform mat4 uUnview; uniform sampler2D uMoonMap; uniform float uCloud; uniform vec3 uMoonUp;
layout(location=0) out vec4 o;
void main() {
  int u = universe();
  vec4 q = uUnview * vec4(uv * 2.0 - 1.0, 1.0, 1.0); vec3 d = unseen(normalize(q.xyz / q.w - uCam));
  vec3 L = skyAt(d, u);
  // Clouds are made of droplets far bigger than a wavelength. They did not notice the upgrade.
  if (d.y > 0.004 && uCloud > 0.0) {
    float h = 7.5, r = GROUND, b = r * d.y, s = -b + sqrt(b * b + 2.0 * r * h + h * h); vec2 p = d.xz * s + vec2((uClock[u] - s * 1000.0 / uC[u]) * 0.012, 0);
    float big = fbm(p * 0.045 + 3.1, 4), streak = fbm(vec2(p.x * 0.10 + p.y * 0.055, p.y * 0.42 - p.x * 0.16) + big * 2.4, 6);
    float c = ramp(0.70, 1.10, streak * 0.70 + big * 0.62) * uCloud * ramp(0.01, 0.12, d.y);
    if (c > 0.0) {
      vec3 lit = u == 0 ? vCloudAmb0 : vCloudAmb1;
      if (uUp.x) lit += (u == 0 ? vCloudSun0 : vCloudSun1) * (0.05 + 0.9 * phaseHaze(dot(d, uSun)) * 0.6);
      if (uUp.y) lit += (u == 0 ? vCloudMoon0 : vCloudMoon1) * (0.05 + phaseHaze(dot(d, uMoon)) * 0.5);
      float km = s; vec3 T = exp(-(uRayleigh[u] * min(km, 16.9 / max(d.y, 0.05)) * 0.55 + uHaze[u] * min(km, 1.2 / max(d.y, 0.02))));
      L = mix(L, lit * T + L * (1.0 - T), c * 0.75);
    }
  }
  if (uBow > 0.0) L += rainbow(d, u);
  float sunDot = dot(d, uSun);
  if (sunDot > 0.999989) {
    float s = acos(min(sunDot, 1.0));
    if (s < 0.00466) L += arriving(uSun, uSunE[u], uCam.y, u) * 14700.0 * (0.4 + 0.6 * sqrt(max(0.0, 1.0 - pow(s / 0.00466, 2.0)))) * 1.2 / 3.0;
  }
  float m = dot(d, uMoon);
  if (m > cos(0.0046)) {
    vec3 x = normalize(cross(uMoonUp, uMoon)), y = cross(uMoon, x); vec2 k = vec2(-dot(d, x), dot(d, y)) / 0.00452; float r2 = dot(k, k);
    if (r2 < 1.0) {
      vec3 nn = x * -k.x + y * k.y - uMoon * sqrt(1.0 - r2);
      float lit = max(0.0, dot(nn, uSun)), a = textureLod(uMoonMap, k * vec2(0.5, -0.5) + 0.5, 0.0).r;
      vec3 T = arriving(uMoon, uSunE[u], uCam.y, u);
      L += T * a * a * 0.30 / PI * (ramp(0.0, 0.12, lit) * (0.45 + 0.55 * lit) + 0.00006);
    }
  }
  o = vec4(min(shifted(plain(L), d), vec3(60000.0)), 1.0);
}`;

export const STARS_VERT = LIGHT.replace('int universe() { return gl_FragCoord.x < uSplit ? 0 : 1; }', '') + EYES + SEEN + `
layout(location=0) in vec3 aDir; layout(location=1) in vec2 aLook;
uniform mat4 uView; uniform mat3 uSphere; uniform float uPixel, uSplitNdc, uWidth, uFade[2];
out vec3 vColour; out float vSoft;
void main() {
  vec3 d = normalize(uSphere * aDir); vec4 q = uView * vec4(uCam + (uGo == vec3(0) ? d : aberrate(d, uGo)) * 1000.0, 1.0);
  int u = q.x / q.w < uSplitNdc ? 0 : 1;
  float mag = aLook.x * 8.0 - 1.5 + uFade[u], bv = aLook.y * 2.4 - 0.4, h = max(d.y, 0.0);
  vec3 sky = skyAt(normalize(vec3(d.x, max(d.y, 0.002), d.z)), u);
  float cd = dot(sky, vec3(0.2126, 0.7152, 0.0722)) / uPre[u] * 128000.0;                  // candela per square metre
  float nl = max(cd, 1e-6) / 3.183e-6;                                                     // Schaefer (1990), in nanolamberts, sorry
  float bright = step(1500.0, nl), C = mix(1.59e-10, 4.47e-9, bright), K = mix(0.0126, 1.259e-6, bright);
  float limit = -16.57 - 2.5 * log(C * pow(1.0 + sqrt(K * nl), 2.0)) / 2.302585;
  vec3 T = arriving(d, vec3(1), 60.0, u); float ext = -2.5 * log(max(T.g, 1e-6)) / 2.302585;
  float seen = limit - mag - ext + (uGo == vec3(0) ? 0.0 : 5.0 * log(doppler(d)) / 2.302585);
  vec3 tint = mix(vec3(0.62, 0.76, 1.0), mix(vec3(1.0, 0.97, 0.92), vec3(1.0, 0.72, 0.45), ramp(0.5, 1.7, bv)), ramp(-0.2, 0.6, bv));
  float night, e = eye(u, night), power = d.y < -0.004 || seen <= 0.0 ? 0.0 : (pow(2.0, min(seen, 9.0) * 0.80) * 0.10 + 0.06) / e;
  float size = clamp(1.7 + seen * 0.52, 2.0, 7.0) * uPixel;
  vSoft = size; vColour = power > 0.0 ? shifted(vec4(tint, 1.0), d) / max(shifted(vec4(1), d).g, 1e-6) * power : vec3(0);
  gl_Position = power > 0.0 ? vec4(q.xy, q.w * 0.999999, q.w) : vec4(2, 2, 2, 1); gl_PointSize = size + 1.0;
}`;
export const STARS_FRAG = `
in vec3 vColour; in float vSoft; layout(location=0) out vec4 o;
void main() { vec2 p = gl_PointCoord * 2.0 - 1.0; o = vec4(vColour * exp(-dot(p, p) * 2.8), 0.0); }`;

export const BLOOM_DOWN = `
in vec2 uv; out vec4 o; uniform sampler2D uFrom; uniform vec2 uTexel; uniform float uFirst;
vec3 tap(vec2 d) { vec3 c = texture(uFrom, uv + d * uTexel).rgb; return uFirst > 0.5 ? min(c, vec3(uFirst * 60.0)) : c; }
void main() {
  vec3 c = tap(vec2(0)) * 0.125 + (tap(vec2(-2, -2)) + tap(vec2(2, -2)) + tap(vec2(-2, 2)) + tap(vec2(2, 2))) * 0.03125
    + (tap(vec2(-2, 0)) + tap(vec2(2, 0)) + tap(vec2(0, -2)) + tap(vec2(0, 2))) * 0.0625
    + (tap(vec2(-1, -1)) + tap(vec2(1, -1)) + tap(vec2(-1, 1)) + tap(vec2(1, 1))) * 0.125;
  o = vec4(c, 1.0);
}`;
export const BLOOM_UP = `
in vec2 uv; out vec4 o; uniform sampler2D uFrom, uSame; uniform vec2 uTexel; uniform float uSpread;
void main() {
  // Four bilinear taps at ±0.5 texel equal the 3×3 tent filter.
  vec2 d = uTexel * 0.5;
  vec3 c = (texture(uFrom, uv - d).rgb + texture(uFrom, uv + vec2(d.x, -d.y)).rgb
          + texture(uFrom, uv + vec2(-d.x, d.y)).rgb + texture(uFrom, uv + d).rgb) * 0.25;
  o = vec4(mix(texture(uSame, uv).rgb, c, uSpread), 1.0);
}`;

export const FINISH_VERT = `
uniform sampler2DArray uIrradiance; out vec2 uv; flat out vec2 vExposure, vNight;
` + EYES + `
void main() {
  uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
  float na, nb, a = eye(0, na), b = eye(1, nb);
  vExposure = vec2(a, mix(a * uPre[0] / uPre[1], b, uAdapt)); vNight = vec2(na, nb);
}`;
export const FINISH_FRAG = `
in vec2 uv; flat in vec2 vExposure, vNight; out vec4 o;
uniform sampler2D uScene, uBloom; uniform float uSplit, uGlare, uGain, uSquint; uniform vec2 uRes; uniform float uTime;
// AgX, Troy Sobotka's film curve, in Benjamin Wrensch's fitted form.
vec3 agx(vec3 c) {
  c = mat3(0.842479062253094, 0.0423282422610123, 0.0423756549057051, 0.0784335999999992, 0.878468636469772, 0.0784336, 0.0792237451477643, 0.0791661274605434, 0.879142973793104) * c;
  c = clamp((log2(max(c, 1e-10)) + 12.47393) / 16.5, 0.0, 1.0); vec3 x2 = c * c, x4 = x2 * x2;
  c = 15.5 * x4 * x2 - 40.14 * x4 * c + 31.96 * x4 - 6.868 * x2 * c + 0.4298 * x2 + 0.1191 * c - 0.00232;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = pow(max(c, 0.0), vec3(1.16)); c = l + (c - l) * 1.34; // a little more film
  return mat3(1.19687900512017, -0.0528968517574562, -0.0529716355144438, -0.0980208811401368, 1.15190312990417, -0.0980434501171241, -0.0990297440797205, -0.0989611768448433, 1.15107367264116) * c;
}
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main() {
  bool left = gl_FragCoord.x < uSplit;
  float e = (left ? vExposure.x : vExposure.y * uSquint) * uGain, night = left ? vNight.x : vNight.y;
  vec3 c = mix(min(texture(uScene, uv).rgb, 65504.0), texture(uBloom, uv).rgb, uGlare) * e; // on a dark enough night the lighthouse is infinitely bright, and not every graphics card draws that in white
  float l = dot(c, vec3(0.1, 0.55, 0.35)); c = mix(c, l * vec3(0.82, 0.95, 1.22), night * 0.45 * (1.0 - ramp(0.02, 0.35, l))); // rods see no colour, but a lighthouse is bright enough for the others
  c = max(agx(c), 0.0);
  o = vec4(c + (hash(gl_FragCoord.xy + fract(uTime) * 91.0) - 0.5) / 255.0, 1.0);
}`;
