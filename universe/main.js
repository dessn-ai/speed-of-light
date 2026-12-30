import { context, clamp, mix, smooth } from './gl.js';
import { makeScene, daylight } from './scene.js';
import { rewrite } from './light.js';
import { sunAt, moonAt, sphereAt } from './almanac.js';
import { props, bubbles, POINTS } from './props.js';
import { issues, HOME, NORMAL } from './issues.js';
import { makeDeploy } from './deploy.js';

const $ = (id) => document.getElementById(id), DEG = Math.PI / 180;
const still = matchMedia('(prefers-reduced-motion: reduce)').matches, query = new URLSearchParams(location.hash.slice(1));

// The slider. Logarithmic, because the interesting speeds are not evenly spaced.
const SLOWEST = 0.4, FASTEST = 6;
const toSlider = (k) => 1000 * Math.log(k / SLOWEST) / Math.log(FASTEST / SLOWEST), fromSlider = (s) => SLOWEST * (FASTEST / SLOWEST) ** (s / 1000);
const grouped = (x) => Math.round(x).toLocaleString('en-US');
const times = (k) => `${k < 10 ? k.toFixed(2) : k.toFixed(1)}×`;

let light, scene, gl, deploy, dazzled = null;
const state = { k: 1, hour: 13.3, split: 0.5, camera: { ...HOME }, issue: null, t: 0 };
const upright = () => innerWidth < innerHeight * 0.8, wide = () => mix(1, 1.32, clamp((1.25 - innerWidth / innerHeight) / 0.8));
// On a phone, stand a little further round, or nobody sees the car.
const home = () => ({ ...HOME, yaw: upright() ? 13 : HOME.yaw });
// Where to stand and look for an issue, so that the thing itself is not behind the note about it.
function framing(issue) {
  const { target, wide: wider = 1, limit, ...rest } = issue.camera, cam = { ...HOME, ...rest };
  if (!target) return upright() ? { ...cam, pitch: cam.pitch - cam.fov * 0.16 } : cam;
  const anchor = upright() ? [0.5, 0.36] : issue.anchor; if (upright()) cam.fov *= wider;
  const [dx, dy, dz] = ['x', 'y', 'z'].map((k, i) => target[i] - cam[k]), t = Math.tan(cam.fov * wide() * DEG / 2);
  cam.yaw = (Math.atan2(dx, -dz) - Math.atan((anchor[0] * 2 - 1) * t * innerWidth / innerHeight)) / DEG;
  cam.pitch = (Math.atan2(dy, Math.hypot(dx, dz)) - Math.atan((1 - anchor[1] * 2) * t)) / DEG;
  return cam;
}
const goal = { k: null, hour: null, split: null, camera: null };

function named(k) {
  if (Math.abs(k - 1) < 0.004) return 'c';
  if (Math.abs(k - light.blood / light.c) < 0.006) return 'Blood';
  if (Math.abs(k - 2 ** (1 / 12)) < 0.004) return 'c#';
  return k > 1 ? 'Faster' : 'Slower';
}

let tallied = null;
function label() {
  const c = light.c * state.k, name = named(state.k);
  $('nameA').textContent = 'c'; $('speedA').textContent = `${grouped(light.c)} m/s`;
  $('nameB').textContent = name; $('speedB').textContent = `${grouped(c)} m/s`;
  $('speedOut').textContent = times(state.k);
  const same = name === 'c';
  $('caption').textContent = same ? 'Same place, same weather, same time, same light.' : `Same place, same weather, same time. The light on the right is ${times(Math.max(state.k, 1 / state.k))} ${state.k > 1 ? 'faster' : 'slower'}.`;
  const h = ((state.hour % 24) + 24) % 24, m = Math.floor(h * 60 + 0.5) % 1440;
  $('timeOut').textContent = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  $('seam').style.left = `${state.split * 100}%`; $('seam').setAttribute('aria-valuenow', Math.round(state.split * 100));
  for (const b of $('ticks').children) b.classList.toggle('on', b.dataset.name === name);
  if (document.activeElement !== $('speed') || goal.k !== null) $('speed').value = toSlider(state.k);
  if (document.activeElement !== $('time') || goal.hour !== null) $('time').value = state.hour < 4 ? state.hour + 24 : state.hour;
  if (state.issue) tell(state.issue);
  if (tallied !== state.k) { tallied = state.k; tally(); }
}

// ---- known issues ----

// Everything an issue might want to know before it makes a claim.
function facts() {
  const before = light.at(light.c), after = light.at(light.c * state.k), name = named(state.k);
  return { before, after, name, light, scene, k: state.k, fast: state.k > 1, same: name === 'c', up: sunAt(state.hour)[1] };
}
const say = (part, v) => typeof part === 'function' ? part(v) : part;
function tell(issue, v = facts()) {
  const n = $('note'), [a, b] = issue.numbers(v), [dt1, dd1, dt2, dd2] = n.querySelector('dl').children;
  n.querySelector('h2').textContent = say(issue.title, v.same ? { ...v, ...blood } : v);
  dt1.textContent = `${issue.label}`; dt2.textContent = v.name === 'c' ? 'Also c' : `In ${v.name === 'Faster' || v.name === 'Slower' ? 'this one' : v.name}`; dd1.textContent = a; dd2.textContent = b;
  n.querySelector('p').textContent = v.same ? NORMAL.why : issue.why(v); n.querySelector('small').textContent = v.same ? NORMAL.status : say(issue.status, v);
}
let blood; // what the issues are called when there are none
function tally() {
  const v = facts(); $('count').textContent = v.same ? 0 : issues.length;
  for (const b of $('list').querySelectorAll('button')) {
    const issue = issues.find((i) => i.id === b.dataset.id);
    b.firstChild.textContent = say(issue.title, v.same ? { ...v, ...blood } : { ...v, up: sunAt(issue.hour)[1] }); b.lastChild.textContent = v.same ? NORMAL.status : say(issue.status, v);
  }
}
function open(issue) {
  if (!state.issue) state.was = goal.hour ?? state.hour; // it will be this time again
  state.issue = issue; $('note').hidden = false; $('caption').hidden = true; tell(issue);
  ceiling = SHARPEST; goal.camera = framing(issue); goal.hour = issue.hour; goal.split = upright() ? 0.5 : issue.anchor?.[0] ?? issue.split ?? 0.5;
  if (issue.k) goal.k = issue.k(light);
  for (const b of $('list').querySelectorAll('button')) b.setAttribute('aria-current', b.dataset.id === issue.id);
  if (innerWidth < 900) toggle(false);
}
function close() {
  state.issue = null; $('note').hidden = true; $('caption').hidden = false; goal.camera = home(); goal.hour = state.was;
  for (const b of $('list').querySelectorAll('button')) b.removeAttribute('aria-current');
}
function toggle(show = $('list').hidden) { $('list').hidden = !show; $('issues').setAttribute('aria-expanded', show); }

// ---- everyone ----

function ship() {
  if (state.issue) close(); toggle(false); document.body.classList.add('deploying'); $('rollout').hidden = false;
  state.before = { hour: state.hour }; goal.hour = 15.7; goal.camera = { ...home(), ...(upright() ? { yaw: 6, pitch: -5 } : { yaw: -13, pitch: -2.5, fov: 62 }) };
  deploy.start(Math.abs(state.k - 1) < 0.004 ? light.blood / light.c : state.k); $('rollback').focus({ preventScroll: true });
}
function land() {
  deploy.stop(); document.body.classList.remove('deploying'); $('rollout').hidden = true; goal.camera = home(); goal.hour = state.before.hour; $('deploy').focus({ preventScroll: true });
}

// ---- hands ----

function controls() {
  const seam = $('seam'), view = $('view');
  let from = null;
  seam.addEventListener('pointerdown', (e) => { seam.setPointerCapture(e.pointerId); seam.classList.add('held'); from = e.clientX - state.split * innerWidth; goal.split = null; e.preventDefault(); seam.focus({ preventScroll: true }); });
  seam.addEventListener('pointermove', (e) => { if (from !== null) { state.split = clamp((e.clientX - from) / innerWidth, 0.02, 0.98); label(); } });
  for (const t of ['pointerup', 'pointercancel']) seam.addEventListener(t, () => { from = null; seam.classList.remove('held'); });
  seam.addEventListener('keydown', (e) => { const d = { ArrowLeft: -0.02, ArrowRight: 0.02, Home: -1, End: 1 }[e.key]; if (d) { state.split = clamp(state.split + d, 0.02, 0.98); goal.split = null; label(); e.preventDefault(); } });

  // Pointing at things. The nearest small thing wins, because the big things are behind it.
  const find = (e) => {
    if (deploy.on) return null; const c = state.camera, yaw = c.yaw * DEG, pitch = c.pitch * DEG, f = innerHeight / 2 / Math.tan(c.fov * wide() * DEG / 2); let best = null;
    const sun = sunAt(state.hour), all = [...POINTS, { id: sun[1] < 0.12 ? 'sunset' : 'sun', at: [c.x + sun[0] * 1e6, c.y + sun[1] * 1e6, c.z + sun[2] * 1e6], size: 1e4 }];
    for (const p of all) {
      if (p.id === state.issue?.id) continue;
      const [x, y, z] = [p.at[0] - c.x, p.at[1] - c.y, p.at[2] - c.z], ahead = x * Math.sin(yaw) - z * Math.cos(yaw), right = x * Math.cos(yaw) + z * Math.sin(yaw);
      const deep = ahead * Math.cos(pitch) + y * Math.sin(pitch), up = y * Math.cos(pitch) - ahead * Math.sin(pitch); if (deep < 0.05) continue;
      const px = innerWidth / 2 + right / deep * f, py = innerHeight / 2 - up / deep * f, r = Math.max(e.pointerType === 'touch' ? 26 : 18, p.size / deep * f), d = Math.hypot(e.clientX - px, e.clientY - py);
      if (d < r && (!best || r < best.r)) best = { id: p.id, px, py, r };
    }
    return best;
  };
  const point = (e) => {
    const hit = e && find(e), tip = $('tip'); view.style.cursor = hit ? 'pointer' : ''; tip.hidden = !hit;
    if (hit) { tip.textContent = say(issues.find((i) => i.id === hit.id).title, facts()); tip.style.transform = `translate(${clamp(hit.px, 110, innerWidth - 110)}px, ${Math.max(70, hit.py - Math.min(hit.r, 120) - 12)}px) translate(-50%, -100%)`; }
  };
  let look = null, tapping = true;
  view.addEventListener('pointerdown', (e) => { view.setPointerCapture(e.pointerId); look = [e.clientX, e.clientY, state.camera.yaw, state.camera.pitch]; tapping = true; });
  view.addEventListener('pointermove', (e) => {
    if (!look) { if (e.pointerType !== 'touch') point(e); return; }
    if (tapping && Math.hypot(e.clientX - look[0], e.clientY - look[1]) < 5) return; if (tapping) { tapping = false; goal.camera = null; point(null); look = [e.clientX, e.clientY, state.camera.yaw, state.camera.pitch]; }
    const perPixel = state.camera.fov / innerHeight, near = state.issue?.camera.limit ?? [58, 34];
    const centre = state.issue ? framing(state.issue) : home();
    state.camera.yaw = clamp(look[2] - (e.clientX - look[0]) * perPixel, centre.yaw - near[0], centre.yaw + near[0]);
    state.camera.pitch = clamp(look[3] + (e.clientY - look[1]) * perPixel, centre.pitch - near[1] * 0.7, centre.pitch + near[1] * 1.8);
  });
  view.addEventListener('pointerup', (e) => { const hit = look && tapping && find(e); look = null; if (hit) { point(null); open(issues.find((i) => i.id === hit.id)); } });
  view.addEventListener('pointercancel', () => { look = null; }); view.addEventListener('pointerleave', () => point(null));
  view.addEventListener('wheel', (e) => { goal.camera = null; state.camera.fov = clamp(state.camera.fov * Math.exp(e.deltaY * 0.0012), 8, 62); e.preventDefault(); }, { passive: false });

  $('speed').addEventListener('input', (e) => {
    let k = fromSlider(+e.target.value); goal.k = null;
    for (const s of [1, light.blood / light.c]) if (Math.abs(toSlider(k) - toSlider(s)) < 7) k = s; // a little magnetism, 1/π as much on the right
    state.k = k; label();
  });
  $('time').addEventListener('input', (e) => { goal.hour = null; state.hour = +e.target.value; label(); });
  for (const [name, k] of [['c', 1], ['c#', 2 ** (1 / 12)], ['Blood', light.blood / light.c]]) {
    const b = document.createElement('button'); b.textContent = name; b.dataset.name = name; b.tabIndex = -1; b.style.left = `${toSlider(k) / 10}%`;
    if (name === 'c') b.style.marginLeft = '-6px'; if (name === 'c#') b.style.marginLeft = '8px';
    b.onclick = () => { goal.k = k; }; $('ticks').append(b);
  }
  $('issues').onclick = () => toggle(); $('deploy').onclick = ship; $('leave').onclick = land;
  $('note').querySelector('.back').onclick = close;
  addEventListener('keydown', (e) => { if (e.key === 'Escape') deploy.on ? land() : state.issue ? close() : toggle(false); });
  for (const issue of issues) {
    const li = document.createElement('li'), b = document.createElement('button'), s = document.createElement('span');
    b.append('', s); b.dataset.id = issue.id; b.onclick = () => open(issue); li.append(b); $('list').firstElementChild.append(li);
  }
}

// ---- time ----

const SHARPEST = Math.min(devicePixelRatio || 1, 2);
let quality = Math.min(SHARPEST, 1.5), ceiling = SHARPEST, late = -30, steady = 0, last = 0;
// Smooth first, sharp second. Tries for more when things are going well, and remembers how that went.
function pace(dt) {
  if (dt > 0.0195) { late += dt > 0.03 ? 2 : 1; steady = 0; } else { late -= late > 0 ? 0.5 : 0; steady += dt; }
  if (late > 14 && quality > 0.6) { ceiling = quality * 0.97; quality = Math.max(0.6, quality * 0.85); late = steady = 0; }
  if (steady > 3 && quality * 1.1 < ceiling * 1.02) { quality = Math.min(SHARPEST, quality * 1.1); steady = 0; }
}
function ease(dt) { // glide everything towards where it was asked to go
  const f = still ? 1 : 1 - Math.exp(-dt * 3.4); let moved = false;
  for (const key of ['k', 'hour', 'split']) if (goal[key] !== null) {
    const g = goal[key], d = g - state[key]; state[key] = Math.abs(d) < 1e-3 ? g : key === 'k' ? state.k * (g / state.k) ** f : state[key] + d * f; if (state[key] === g) goal[key] = null; moved = true;
  }
  if (goal.camera) {
    let far = 0; for (const key of ['x', 'y', 'z', 'yaw', 'pitch', 'fov', 'near']) { const d = goal.camera[key] - state.camera[key]; far = Math.max(far, Math.abs(d)); state.camera[key] += d * f; }
    if (far < 1e-3) { state.camera = { ...goal.camera }; goal.camera = null; }
  }
  if (moved) label();
}
export function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000 || 0); last = now; ease(dt); if (!still) state.t += dt; if (deploy.on) deploy.tick(dt);
  pace(dt);
  render(); requestAnimationFrame(frame);
}
function render() {
  const c = state.camera, canvas = $('view');
  const w = Math.max(2, Math.round(innerWidth * quality)), h = Math.max(2, Math.round(innerHeight * quality));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const yaw = c.yaw * DEG, pitch = c.pitch * DEG, sun = sunAt(state.hour), moon = moonAt(state.hour), close = c.near < 0.1;
  const forward = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)], eye = [c.x, c.y, c.z];
  let universes = [light.at(light.c), light.at(light.c * (deploy.on ? deploy.k : state.k))], split = state.split, both = false, gain = 1;
  if (deploy.on) {
    // The ground is on whichever version is live. The sunlight is on whichever version it left with.
    const here = universes[deploy.live() ? 1 : 0], [a, b] = deploy.suns(), { goldEdge, wavelength, headlights, carStarts, battery } = here;
    universes = universes.map((u, i) => ({ ...u, goldEdge, wavelength, headlights, carStarts, battery, starsFade: 0, suns: [a, b][i] }));
    both = a > 0 && b > 0; split = a ? 1 : b ? 0 : deploy.live() ? 0 : 1;
    // Eyes take a moment, which is most of the drama.
    const bright = Math.log(universes.reduce((x, u) => x + (u.suns ? daylight(u, sun, moon) : 0), 0) || daylight(universes[0], sun, moon));
    dazzled = dazzled === null ? bright : dazzled + (bright - dazzled) * (bright > dazzled ? 0.05 : 0.016); gain = clamp(Math.exp((bright - dazzled) * 0.75), 0.004, 7);
  } else dazzled = null;
  scene.draw({
    w, h, eye, forward, fov: c.fov * wide() * DEG, near: c.near, sun, moon, sphere: sphereAt(state.hour), split, both, gain, time: state.t + 5, universes, bubbles: bubbles(state.t + 40),
    ...(close ? { focus: eye.map((x, i) => x + forward[i] * 0.35), reach: 1.3 } : {}), cloud: 0.35 + 0.65 * smooth(-6, 14, Math.asin(sun[1]) / DEG),
    props: props(universes, { time: state.t, dark: sun[1] < 0.02 || universes.every((u) => u.suns === 0), parts: scene.parts }),
  });
}

// The address bar always describes the universe you are looking at.
let told = '';
function address() {
  const at = new URLSearchParams(); if (state.issue) at.set('issue', state.issue.id);
  if (Math.abs(state.k - light.blood / light.c) > 0.002) at.set('k', +state.k.toFixed(4)); if (!state.issue && Math.abs(state.hour - 13.3) > 0.02) at.set('t', +state.hour.toFixed(2));
  const s = at.toString(); if (s !== told && goal.k === null && goal.hour === null && !deploy.on) { told = s; history.replaceState(null, '', s ? `#${s}` : location.pathname); }
}

async function start() {
  light = await rewrite(); state.k = +query.get('k') || light.blood / light.c; if (query.has('t')) state.hour = +query.get('t');
  deploy = makeDeploy(light, $); blood = { after: light.at(light.blood), name: 'Blood', fast: true, up: 0.02 }; state.camera = home(); controls(); label();
  gl = context($('view')); if (!gl) throw new Error('This browser has no WebGL2, which the universe is written in.');
  $('view').addEventListener('webglcontextlost', () => location.reload());
  scene = await makeScene(gl, light.air); label();
  if (query.has('issue')) { const i = issues.find((x) => x.id === query.get('issue')); if (i) { open(i); state.camera = { ...goal.camera }; goal.camera = null; for (const key of ['k', 'hour', 'split']) if (goal[key] !== null) { state[key] = goal[key]; goal[key] = null; } label(); } }
  if (query.has('list')) toggle(true);
  if (query.has('deploy')) { ship(); state.camera = goal.camera; state.hour = goal.hour; goal.camera = goal.hour = null; if (query.has('rollback')) { deploy.t = +query.get('rollback'); deploy.undo(); } deploy.t = +query.get('deploy'); deploy.tick(0); }
  render(); document.body.classList.add('ready'); window.done = 1;
  if (query.has('still')) gl.finish(); else { requestAnimationFrame(frame); setInterval(address, 800); }
}
start().catch((e) => { console.error(e); const p = document.createElement('div'); p.className = 'sorry'; p.textContent = e.message; document.body.append(p); window.done = 1; });
