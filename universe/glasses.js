// Sunglasses somebody left on the bench. The dye in them absorbs less when light is faster, so on one side they are
// mostly just glasses.
import { SEEN } from './relativity.js';

// How much red, green and blue the lenses let through at the speed they were made for. 12% of daylight, all together.
const LENS = [0.108, 0.125, 0.106];

const THROUGH = `
uniform vec3 uLens[2];
vec3 lens(float nv, int u) { // in one side and out of the other, the long way if you look from an angle
  float F = 0.04 + 0.96 * pow(1.0 - nv, 5.0); return pow(uLens[u], vec3(1.0 / sqrt(1.0 - (1.0 - nv * nv) / 2.25))) * (1.0 - F) * (1.0 - F);
}
`;
// Their shadow, on the bench. The rims have a real one. This is what is left of the sunlight that went through the lenses.
// The outline is roughly the one in models/src/beach.cpp, in metres.
export const WORN = THROUGH + `
uniform mat4 uUnworn;
vec3 worn(vec3 p, vec3 light, int u) {
  vec3 q = (uUnworn * vec4(p, 1.0)).xyz, d = mat3(uUnworn) * light; if (abs(d.z) < 0.01) return vec3(1);
  float t = -q.z / d.z, x = q.x + d.x * t; t = -(q.z + 2.38 * x * x) / d.z; if (t < 0.0) return vec3(1);
  vec2 s = abs(vec2(abs(q.x + d.x * t) - 0.0352, q.y + d.y * t - 0.0255)) / vec2(0.0253, 0.0222);
  if (max(s.x, s.y) > 1.05) return vec3(1);
  return mix(lens(abs(d.z), u), vec3(1), ramp(0.88, 1.1, pow(s.x, 2.6) + pow(s.y, 2.6)));
}
`;

// Drawn twice: once to take light away from whatever is behind them, once to add what they reflect.
const FRAG = (LIGHT) => LIGHT + SEEN + THROUGH + `
in vec3 vPos, vLocal; centroid in vec3 vNormal, vPaint; centroid in float vAO; in vec2 vUV; flat in int vMat;
uniform float uShine;
layout(location=0) out vec4 o;
void main() {
  int u = universe(); vec3 n = normalize(vNormal), v = normalize(uCam - vPos); if (dot(n, v) < 0.0) n = -n;
  float nv = max(dot(n, v), 1e-3); vec3 T = lens(nv, u); if (uShine < 0.5) { o = vec4(T, 1.0); return; }
  vec3 r = reflect(-v, n), up = vec3(0, 1, 0), L = schlick(vec3(0.04), nv) * (1.0 + T * T); // the back reflects as well, if the light gets that far
  L *= mix(ambient(up, u) * 0.06, skyAt(normalize(vec3(r.x, max(r.y, 0.02), r.z)), u), ramp(-0.05, 0.05, r.y));
  for (int i = 0; i < 2; i++) {
    vec3 l = i == 0 ? uSun : uMoon; float nl = dot(n, l); if (nl <= 0.0 || l.y < 0.0) continue;
    vec3 h = normalize(l + v); L += arriving(l, i == 0 ? uSunE[u] : uMoonE[u], 60.0, u) * nl * schlick(vec3(0.04), max(dot(v, h), 0.0)) * ggx(max(dot(n, h), 0.0), 0.012) * smith(nv, nl, 0.06) * 0.6;
  }
  o = vec4(shifted(plain(L), -v), 1.0);
}`;

const NOBODY = new Float32Array(16).fill(1, 12); // a metre away from everywhere
let was = null, undone = NOBODY;
function undo(m) { // out of the world and back into the glasses' own coordinates
  if (!m) return NOBODY; if (m === was) return undone; was = m;
  return undone = new Float32Array([m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0, ...[0, 4, 8].map((i) => -(m[i] * m[12] + m[i + 1] * m[13] + m[i + 2] * m[14])), 1]);
}
export function makeGlasses(gl, P, vert, LIGHT) {
  const program = P(vert, FRAG(LIGHT));
  return {
    uniforms: (universes, things) => ({ uLens: universes.flatMap((u) => LENS.map(u.through)), uUnworn: undo(things.find((p) => p.tinted)?.model) }),
    draw(world, lenses) {
      gl.blendFunc(gl.ZERO, gl.SRC_COLOR); program.use().set({ ...world, uShine: 0 }); lenses(program);
      gl.blendFunc(gl.ONE, gl.ONE); program.set({ uShine: 1 }); lenses(program);
    },
  };
}
