// What the overlook looks like if you are going past it at a decent fraction of c.
//
// Nothing in the world is changed. Someone moving and someone standing still, at the same spot, at the same
// moment, are hit by the same light. They disagree about where it came from, what colour it is and how much
// there is. So: draw what the one standing still sees, then move it (aberration), shift it (Doppler) and
// brighten it (D³ for each frequency). Nothing gets drawn squashed. It isn't what you would see.
//
// uGo is your velocity in units of c. D > 1 is bluer. Same formulas as relativity.blood, as vectors.

// Direction to something, for someone standing still → for you.
const ABERRATE = `
uniform vec3 uGo;
vec3 aberrate(vec3 n, vec3 v) { float g = inversesqrt(1.0 - dot(v, v)), x = dot(v, n); return (n / g + v * (1.0 + g / (g + 1.0) * x)) / (1.0 + x); }
`;
// For vertices. The meshes are fine enough that moving their corners moves the rest.
export const SEEN_VERT = ABERRATE + `
vec3 seen(vec3 p, vec3 eye) { if (uGo == vec3(0)) return p; vec3 q = p - eye; float r = length(q); return eye + aberrate(q / r, uGo) * r; }
`;
// For pixels. A colour here is three frequencies (1.82, 2.25 and 2.82 eV) and one more you can't usually see,
// at 1.4 eV. Light arriving as green set off as something else, so look up how much of that there was: join the
// four with a power law, times sunlight at 5778 K, which has plenty of infrared and runs out of ultraviolet at 4 eV.
export const SEEN = ABERRATE + `
vec3 unseen(vec3 d) { return uGo == vec3(0) ? d : aberrate(d, -uGo); }
float doppler(vec3 d) { return inversesqrt(1.0 - dot(uGo, uGo)) * (1.0 + dot(uGo, d)); }
vec3 sunlike(vec3 e) { return e * e * e / (exp(e / 0.4979) - 1.0) * (1.0 - smoothstep(3.2, 4.15, e)); }
float joined(float e, vec4 x) {     // x: log brightness at 1.82, 2.25, 2.82 and 1.4 eV
  float l = log(e);
  if (l < 0.3365) return x.w + max(0.0, (x.x - x.w) / 0.2624) * (l - 0.3365);
  if (l < 0.5988) return mix(x.w, x.x, (l - 0.3365) / 0.2624);
  if (l < 0.8109) return mix(x.x, x.y, (l - 0.5988) / 0.2121);
  if (l < 1.0367) return mix(x.y, x.z, (l - 0.8109) / 0.2258);
  return x.z + clamp((x.z - x.y) / 0.2258, -6.0, 4.0) * (l - 1.0367);
}
vec3 shifted(vec4 L, vec3 d) {
  if (uGo == vec3(0)) return L.rgb;
  const vec3 E = vec3(1.82, 2.25, 2.82); float D = doppler(d); vec3 from = E / D; vec4 x = log(max(L, 1e-9));
  return D * D * D * exp(vec3(joined(from.r, x), joined(from.g, x), joined(from.b, x))) * sunlike(from) / sunlike(E);
}
// Clear things have no surprises in the infrared: carry on the way red and green were going.
vec4 plain(vec3 L) { return vec4(L, L.r * pow(clamp(L.r / max(L.g, 1e-9), 0.2, 4.0), 1.237)); }
`;

// ---- the same, for the parts that are not a picture ----

const G = (e) => e ** 3 / (Math.exp(e / 0.4979) - 1);
// How much brighter something grey gets, looking along cos from where you are going.
export const boost = (v, cos) => { const D = (1 + v * cos) / Math.sqrt(1 - v * v); return D ** 3 * G(2.25 / D) / G(2.25); };
export function aberrate(n, v) {
  const x = n[0] * v[0] + n[1] * v[1] + n[2] * v[2], g = 1 / Math.sqrt(1 - v[0] ** 2 - v[1] ** 2 - v[2] ** 2), k = 1 + g / (g + 1) * x;
  return n.map((c, i) => (c / g + v[i] * k) / (1 + x));
}
