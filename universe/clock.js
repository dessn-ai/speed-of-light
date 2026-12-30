// A clock that sets itself by radio, so it always has the official time. On one side that takes longer.
import * as G from './gl.js';
import { mix, smooth } from './gl.js';

// ---- what time it is ----
// The slider says what time it was when you got here. These are the official seconds since, on the left and on the
// right. They start out agreeing. Changing the speed changes how fast they drift apart from then on, and leaves alone
// whatever has drifted already. If nothing is allowed to move, you've been here for ten minutes.
export const ARRIVED = [0.9, 0.9];
export const run = (official, moved, second) => [official[0] + moved[0], official[1] + moved[1] / second];
export const posed = (second) => [0.9, Math.floor(600 / second - 600) + 0.9];
export const whole = (official) => official.map(Math.floor);

const minute = (hour) => Math.floor(hour * 60 + 0.5) * 60; // the same way the slider rounds it
export function reading(hour, t) { const s = (((minute(hour) + Math.floor(t)) % 86400) + 86400) % 86400; return [s / 3600, (s / 60) % 60, s % 60].map((x) => String(Math.floor(x)).padStart(2, '0')).join(':'); }
const some = (n, unit) => `${n} ${unit}${n === 1 ? '' : 's'}`;
export const amount = (s) => s < 90 ? some(s, 'second') : s < 5400 ? some(Math.round(s / 60), 'minute') : s < 172800 ? some(Math.round(s / 3600), 'hour') : some(Math.round(s / 86400), 'day');

// ---- where the hands are ----
// Once every official second it moves on by one and trembles. When there isn't time for that, it goes round smoothly.
function ticked(t, second) {
  const n = Math.floor(t), f = t - n, r = f * second, step = 1 - Math.exp(-r / 0.04) * (Math.cos(r * 55) + Math.sin(r * 55) / 2.2);
  return n - 1 + mix(f, step, smooth(0.2, 0.5, second));
}
// Hour, minute and second, in radians past twelve.
export function angles(hour, t, second) { const s = minute(hour) + ticked(t, second); return [43200, 3600, 60].map((round) => (s % round) / round * 2 * Math.PI); }

// ---- what is printed on it ----

const SIZE = 1024, MM = SIZE / 92, FONT = (weight, mm) => `${weight} ${mm * MM}px 'Instrument Sans', system-ui, sans-serif`;
export function makeDial(gl) {
  const ink = (w, h, data, levels = 1) => G.texture(gl, w, h, { format: gl.R8, levels, data: { format: gl.RED, type: gl.UNSIGNED_BYTE, pixels: data } });
  const print = { uDial: ink(1, 1, new Uint8Array(1)) };
  const load = () => Promise.resolve(document.fonts?.load(FONT(600, 9))).then(() => {
    const c = document.createElement('canvas'); c.width = c.height = SIZE; const p = c.getContext('2d', { willReadFrequently: true }); p.fillRect(0, 0, SIZE, SIZE); p.translate(SIZE / 2, SIZE / 2); p.fillStyle = '#fff';
    for (let i = 0; i < 60; i++) { const [w, from] = i % 5 ? [0.5, 40.2] : [1.7, 37.6]; p.save(); p.rotate(i * Math.PI / 30); p.fillRect(-w / 2 * MM, -42.6 * MM, w * MM, (42.6 - from) * MM); p.restore(); }
    p.textAlign = 'center'; p.font = FONT(600, 10.4);
    for (let i = 1; i <= 12; i++) { const a = i * Math.PI / 6, m = p.measureText(i); p.fillText(i, Math.sin(a) * 31 * MM, -Math.cos(a) * 31 * MM + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2); }
    p.font = FONT(500, 2.7); p.letterSpacing = `${0.32 * MM}px`; p.fillText('RADIO', 0, 14.6 * MM); p.fillText('CONTROLLED', 0, 18 * MM);
    const all = p.getImageData(0, 0, SIZE, SIZE).data, red = new Uint8Array(SIZE * SIZE); for (let i = 0; i < red.length; i++) red[i] = all[i * 4];
    print.uDial = ink(SIZE, SIZE, red, 11);
  }).catch(() => {});
  return { print, load };
}

// The shadow map is too coarse for something a millimetre off the dial, so the dial works out for itself where the hands
// are between it and the light. The sizes are the ones in models/src/small.cpp, in metres.
export const DIAL = `
uniform sampler2D uDial; uniform mat4 uModel; uniform vec3 uHands[2];
float hand(vec2 p, float at, vec4 is) { // half its width, its length, its tail and its hub
  vec2 way = vec2(sin(at), cos(at)); float along = dot(p, way) - 0.5 * (is.y - is.z), across = dot(p, vec2(way.y, -way.x));
  return min(max(abs(across) - is.x, abs(along) - 0.5 * (is.y + is.z)), length(p) - is.w);
}
const vec4 HOUR = vec4(0.0027, 0.0255, 0.0085, 0.0050), MINUTE = vec4(0.0019, 0.0380, 0.0085, 0.0044), SECOND = vec4(0.00062, 0.0400, 0.0130, 0.0031);
float reached(vec2 p, vec3 light, vec3 at, float blur) { // how much light gets to p, past the rim and three hands
  vec2 lean = light.xy / max(light.z, 0.05);
  float d = min(min(hand(p + lean * 0.0013, at.x, HOUR), hand(p + lean * 0.0026, at.y, MINUTE)), min(hand(p + lean * 0.0038, at.z, SECOND), 0.045 - length(p + lean * 0.0062)));
  return clamp(0.5 + d / blur, 0.0, 1.0);
}
`;
