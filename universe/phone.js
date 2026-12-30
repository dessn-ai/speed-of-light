// A phone somebody left against the mug, open on a map. It has a barometer and it has satellites.
import * as G from './gl.js';
import { LIGHT, EYES, SURFACE_VERT } from './shaders.js';
import { SEEN } from './relativity.js';
import { LIGHTHOUSE } from './land.js';

// Ten pixels to the millimetre. `here` is where the phone is: on the map, and in the world (north, then east).
export const MAP = { w: 1415, h: 650, metres: 0.7, here: { at: [500, 310], world: [-0.37, -3.24] } };
const GLASS = [1459, 694], EDGE = 22, PANEL = [787, 28, 600, 594], LEFT = 827, SAYS = { x: 787, y: 348, w: 600, h: 240 };
const FONT = (weight, size) => `${weight} ${size}px 'Instrument Sans', system-ui, sans-serif`, INK = '#1d2733', SOFT = '#66727f';

// ---- what it says ----

export const metres = (m) => {
  const a = Math.abs(m), big = (n, unit) => `${Number(n.toPrecision(n < 99.5 ? 2 : 3)).toLocaleString('en-US')}\u00a0${unit}`;
  const s = a < 999.5 ? `${Math.round(a)}\u00a0m` : a < 999.5e6 ? big(a / 1e3, 'km') : a < 999.5e9 ? big(a / 1e9, 'million km') : big(a / 1e12, 'billion km'); return m < -0.5 ? `−${s}` : s;
};
export const lasts = (s) => { const [n, unit] = s < 90 ? [s, 'seconds'] : s < 5400 ? [s / 60, 'minutes'] : s < 172800 ? [s / 3600, 'hours'] : [s / 86400, 'days']; return `${n < 1 ? n.toFixed(2) : n < 9.95 ? n.toFixed(1) : Math.round(n)}\u00a0${unit}`; };
const lines = (p) => p.lost ? ['No fix', p.stale ? `Signal is ${lasts(p.signal)} old` : 'Searching'] : [metres(p.altitude), `± ${metres(p.within)}`];

// ---- what it looks like ----

const FRAG = LIGHT + EYES + SEEN + `
const vec2 SIZE = vec2(${GLASS}); const float EDGE = ${EDGE}.0;
in vec3 vPos, vLocal; centroid in vec3 vNormal, vPaint; centroid in float vAO; in vec2 vUV; flat in int vMat;
uniform sampler2D uMap, uSays; uniform float uDark; uniform vec4 uBox;
layout(location=0) out vec4 o;
void main() {
  int u = universe(); vec3 n = normalize(vNormal), v = normalize(uCam - vPos), r = reflect(-v, n), up = vec3(0, 1, 0);
  float ink = texture(uSays, vec2(1.0, 0.5) * (clamp((vUV - uBox.xy) / uBox.zw, 0.0, 1.0) + vec2(0, u))).r;
  vec3 c = mix(texture(uMap, vUV).rgb, vec3(0.012, 0.020, 0.033), ink);
  if (uDark > 0.5) { c = sqrt(c); c = max(c + 1.03 - 2.0 * dot(c, vec3(0.30, 0.59, 0.11)), 0.0) * vec3(0.90, 0.93, 1.0); c *= c; } // light becomes dark, blue stays blue
  vec2 p = (vUV - 0.5) * SIZE, q = abs(p) - 0.5 * SIZE + EDGE + 74.0; float edge = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 74.0, wide = max(fwidth(p.x), fwidth(p.y));
  c *= clamp(0.5 - max(edge, 17.0 - distance(p, vec2(70.0 - 0.5 * SIZE.x, 0))) / wide, 0.0, 1.0);  // up to the bezel, and round the camera, which is watching the car
  float night, e = eye(u, night);
  vec3 L = c * min(mix(2.4, 0.75, uDark) / e, 4500.0 / 128000.0 * uPre[u]); // as bright as it needs to be, up to 4,500 candela per square metre, which is what it said on the box
  vec3 F = schlick(vec3(0.04), max(dot(n, v), 0.0)), sky = skyAt(normalize(vec3(r.x, max(r.y, 0.02), r.z)), u);
  L += F * mix(ambient(up, u) * 0.06, sky, ramp(-0.05, 0.05, r.y)) + ambient(n, u) * 0.0025; // glass, and whoever was holding it
  for (int i = 0; i < 2; i++) {
    vec3 l = i == 0 ? uSun : uMoon; float nl = dot(n, l); if (nl <= 0.0 || l.y < 0.0) continue;
    vec3 h = normalize(l + v); L += arriving(l, i == 0 ? uSunE[u] : uMoonE[u], 60.0, u) * nl * (0.0025 + 0.35 * schlick(vec3(0.04), max(dot(v, h), 0.0)) * ggx(max(dot(n, h), 0.0), 0.02) * smith(max(dot(n, v), 1e-3), nl, 0.06));
  }
  o = vec4(shifted(plain(through(L, vPos, u)), -v), 1.0);
}`;

export function makePhone(gl, P, base) {
  const program = P(SURFACE_VERT, FRAG), canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d', { willReadFrequently: true }); };
  const upload = (t, pen, format, y = 0) => { if (gl._bound) gl._bound.length = 0; gl.bindTexture(gl.TEXTURE_2D, t.tex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, format, gl.UNSIGNED_BYTE, pen.canvas); };
  const uBox = [(SAYS.x + EDGE) / GLASS[0], (SAYS.y + EDGE) / GLASS[1], SAYS.w / GLASS[0], SAYS.h / GLASS[1]];
  let uMap = G.texture(gl, 1, 1, { format: gl.RGBA8, data: { format: gl.RGBA, type: gl.UNSIGNED_BYTE, pixels: new Uint8Array([0, 0, 0, 255]) } });
  const uSays = G.texture(gl, SAYS.w, SAYS.h * 2, { format: gl.R8, levels: 6 }), pen = canvas(SAYS.w, SAYS.h); let said = ['', ''];

  // Everything that is the same in both universes gets drawn once.
  const load = () => { const map = new Image(); map.src = `${base}map.png`; return Promise.all([map.decode(), document.fonts?.load(FONT(600, 90))]).then(() => {
    const p = canvas(...GLASS), box = (x, y, w, h, r) => { p.beginPath(); p.roundRect(x, y, w, h, r); }, text = (s, x, y, font, ink) => { p.font = font; p.fillStyle = ink; p.fillText(s, x, y); };
    p.drawImage(map, 0, 0, ...GLASS); p.translate(EDGE, EDGE); p.drawImage(map, 0, 0);
    const [hx, hy] = MAP.here.at, x = hx + (LIGHTHOUSE[2] - MAP.here.world[1]) / MAP.metres, y = hy - (LIGHTHOUSE[0] - MAP.here.world[0]) / MAP.metres;
    p.fillStyle = '#c8402f'; p.beginPath(); p.arc(x, y, 25, 0, 7); p.fill(); p.fillStyle = '#fff'; // a lighthouse, 5 mm across
    p.beginPath(); p.moveTo(x - 5, y - 6); p.lineTo(x + 5, y - 6); p.lineTo(x + 8, y + 15); p.lineTo(x - 8, y + 15); p.fill(); p.fillRect(x - 4, y - 14, 8, 6);
    p.lineWidth = 3; p.strokeStyle = '#fff'; for (const s of [-1, 1]) { p.beginPath(); p.moveTo(x + s * 8, y - 11); p.lineTo(x + s * 17, y - 14); p.moveTo(x + s * 8, y - 9); p.lineTo(x + s * 17, y - 6); p.stroke(); }
    p.lineWidth = 9; p.lineJoin = 'round'; p.strokeStyle = 'rgb(255 255 255 / .75)'; p.font = FONT(600, 36); p.textAlign = 'center'; p.strokeText('Lighthouse', x + 28, y + 66); text('Lighthouse', x + 28, y + 66, FONT(600, 36), INK); p.textAlign = 'left';
    p.fillStyle = 'rgb(26 115 255 / .17)'; p.beginPath(); p.arc(hx, hy, 74, 0, 7); p.fill(); // you
    p.shadowColor = 'rgb(20 40 70 / .4)'; p.shadowBlur = 12; p.fillStyle = '#fff'; p.beginPath(); p.arc(hx, hy, 26, 0, 7); p.fill();
    p.shadowBlur = 0; p.fillStyle = '#1a6dff'; p.beginPath(); p.arc(hx, hy, 19, 0, 7); p.fill();
    p.shadowBlur = 30; p.shadowOffsetY = 6; p.fillStyle = '#fbfcfd'; box(...PANEL, 46); p.fill(); p.shadowColor = 'transparent';
    text('Altitude by barometer', LEFT, 112, FONT(500, 46), SOFT); text('61\u00a0m', LEFT, 212, FONT(600, 92), INK);
    p.fillStyle = '#e0e5ea'; p.fillRect(LEFT, 272, 520, 3); text('Altitude by satellite', LEFT, 362, FONT(500, 46), SOFT);
    uMap = G.texture(gl, ...GLASS, { format: gl.SRGB8_ALPHA8, levels: 10 }); upload(uMap, p, gl.RGBA); gl.generateMipmap(gl.TEXTURE_2D); said = ['', ''];
  }).catch(() => {}); };

  // One row for each universe, redrawn when it has something new to say. The margin is for the mipmaps.
  function say(readings) {
    const next = readings.map((r) => lines(r).join('\n')); if (next[0] === said[0] && next[1] === said[1]) return;
    next.forEach((s, i) => {
      if (s === said[i]) return; const [big, small] = s.split('\n'); pen.fillStyle = '#000'; pen.fillRect(0, 0, SAYS.w, SAYS.h);
      pen.fillStyle = '#fff'; pen.font = FONT(600, 98); pen.fillText(big, LEFT - SAYS.x, 138); pen.fillStyle = '#d4d4d4'; pen.font = FONT(500, 46); pen.fillText(small, LEFT - SAYS.x, 208); upload(uSays, pen, gl.RED, i * SAYS.h);
    });
    said = next; gl.generateMipmap(gl.TEXTURE_2D);
  }
  // `size` is how many pixels wide it is on your screen. Nobody can read it from the car.
  return { program, load, uniforms(universes, hour, dark, size) { if (size > 80 || !said[0]) say(universes.map((u) => u.phone(hour))); return { uMap, uSays, uBox, uDark: dark ? 1 : 0 }; } };
}
