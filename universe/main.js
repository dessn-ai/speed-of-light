import { context, clamp, mix, smooth } from './gl.js';
import { makeScene } from './scene.js';
import { rewrite } from './light.js';
import { sunAt, moonAt, sphereAt } from './almanac.js';
import { props } from './props.js';
import { issues, HOME } from './issues.js';

const $ = (id) => document.getElementById(id), DEG = Math.PI / 180;
const still = matchMedia('(prefers-reduced-motion: reduce)').matches, query = new URLSearchParams(location.hash.slice(1));

// The slider. Logarithmic, because the interesting speeds are not evenly spaced.
const SLOWEST = 0.4, FASTEST = 6;
const toSlider = (k) => 1000 * Math.log(k / SLOWEST) / Math.log(FASTEST / SLOWEST), fromSlider = (s) => SLOWEST * (FASTEST / SLOWEST) ** (s / 1000);
const grouped = (x) => Math.round(x).toLocaleString('en-US');
const times = (k) => `${k < 10 ? k.toFixed(2) : k.toFixed(1)}×`;

let light, scene, gl;
const state = { k: 1, hour: 13.3, split: 0.5, camera: { ...HOME }, issue: null, t: 0 };
// On a phone, stand a little further round, or nobody sees the car.
const home = () => ({ ...HOME, yaw: innerWidth < innerHeight * 0.8 ? 13 : HOME.yaw });
const goal = { k: null, hour: null, split: null, camera: null };

function named(k) {
  if (Math.abs(k - 1) < 0.004) return 'c';
  if (Math.abs(k - light.blood / light.c) < 0.006) return 'Blood';
  if (Math.abs(k - 2 ** (1 / 12)) < 0.004) return 'c#';
  return k > 1 ? 'Faster' : 'Slower';
}

function label() {
  const c = light.c * state.k, name = named(state.k);
  $('nameA').textContent = 'c'; $('speedA').textContent = `${grouped(light.c)} m/s`;
  $('nameB').textContent = name; $('speedB').textContent = `${grouped(c)} m/s`;
  $('speedOut').textContent = times(state.k);
  $('times').textContent = state.k >= 1 ? times(state.k) : times(1 / state.k);
  $('faster').textContent = Math.abs(state.k - 1) < 0.004 ? 'faster, which is not faster' : state.k > 1 ? 'faster' : 'slower';
  const h = ((state.hour % 24) + 24) % 24, m = Math.floor(h * 60 + 0.5) % 1440;
  $('timeOut').textContent = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  $('seam').style.left = `${state.split * 100}%`; $('seam').setAttribute('aria-valuenow', Math.round(state.split * 100));
  for (const b of $('ticks').children) b.classList.toggle('on', b.dataset.name === name);
  if (document.activeElement !== $('speed') || goal.k !== null) $('speed').value = toSlider(state.k);
  if (document.activeElement !== $('time') || goal.hour !== null) $('time').value = state.hour < 4 ? state.hour + 24 : state.hour;
  if (state.issue) tell(state.issue);
}

// ---- known issues ----

function tell(issue) {
  const before = light.at(light.c), after = light.at(light.c * state.k), n = $('note'), view = { before, after, k: state.k, hour: state.hour, light, scene, name: named(state.k) };
  n.querySelector('h2').textContent = issue.title;
  const [a, b] = issue.numbers(view);
  n.querySelector('dl').innerHTML = `<dt>c</dt><dd></dd><dt></dt><dd></dd>`;
  const [dt1, dd1, dt2, dd2] = n.querySelector('dl').children; dt2.textContent = view.name; dd1.textContent = a; dd2.textContent = b;
  n.querySelector('p').textContent = issue.why(view);
  n.querySelector('small').textContent = issue.status;
}
function open(issue) {
  state.issue = issue; $('note').hidden = false; $('caption').hidden = true; tell(issue);
  goal.camera = { ...HOME, ...issue.camera }; if (issue.hour !== undefined) goal.hour = issue.hour; goal.split = issue.split ?? 0.5;
  if (issue.k) goal.k = issue.k(light);
  for (const b of $('list').querySelectorAll('button')) b.setAttribute('aria-current', b.dataset.id === issue.id);
  if (innerWidth < 900) toggle(false);
}
function close() {
  state.issue = null; $('note').hidden = true; $('caption').hidden = false; goal.camera = home();
  for (const b of $('list').querySelectorAll('button')) b.removeAttribute('aria-current');
}
function toggle(show = $('list').hidden) { $('list').hidden = !show; $('issues').setAttribute('aria-expanded', show); }

// ---- hands ----

function controls() {
  const seam = $('seam'), view = $('view');
  let from = null;
  seam.addEventListener('pointerdown', (e) => { seam.setPointerCapture(e.pointerId); seam.classList.add('held'); from = e.clientX - state.split * innerWidth; goal.split = null; e.preventDefault(); seam.focus({ preventScroll: true }); });
  seam.addEventListener('pointermove', (e) => { if (from !== null) { state.split = clamp((e.clientX - from) / innerWidth, 0.02, 0.98); label(); } });
  for (const t of ['pointerup', 'pointercancel']) seam.addEventListener(t, () => { from = null; seam.classList.remove('held'); });
  seam.addEventListener('keydown', (e) => { const d = { ArrowLeft: -0.02, ArrowRight: 0.02, Home: -1, End: 1 }[e.key]; if (d) { state.split = clamp(state.split + d, 0.02, 0.98); goal.split = null; label(); e.preventDefault(); } });

  let look = null;
  view.addEventListener('pointerdown', (e) => { view.setPointerCapture(e.pointerId); look = [e.clientX, e.clientY, state.camera.yaw, state.camera.pitch]; goal.camera = null; });
  view.addEventListener('pointermove', (e) => {
    if (!look) return; const perPixel = state.camera.fov / innerHeight, near = state.issue?.camera.limit ?? [58, 34];
    const centre = { ...home(), ...(state.issue?.camera ?? {}) };
    state.camera.yaw = clamp(look[2] - (e.clientX - look[0]) * perPixel, centre.yaw - near[0], centre.yaw + near[0]);
    state.camera.pitch = clamp(look[3] + (e.clientY - look[1]) * perPixel, centre.pitch - near[1] * 0.7, centre.pitch + near[1] * 1.8);
  });
  for (const t of ['pointerup', 'pointercancel']) view.addEventListener(t, () => { look = null; });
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
  $('issues').onclick = () => toggle();
  $('note').querySelector('.back').onclick = close;
  addEventListener('keydown', (e) => { if (e.key === 'Escape') state.issue ? close() : toggle(false); });
  $('count').textContent = issues.length;
  for (const issue of issues) {
    const li = document.createElement('li'), b = document.createElement('button'), s = document.createElement('span');
    b.textContent = issue.title; s.textContent = issue.status; b.append(s); b.dataset.id = issue.id; b.onclick = () => open(issue); li.append(b); $('list').firstElementChild.append(li);
  }
}

// ---- time ----

let quality = Math.min(devicePixelRatio || 1, 2), slow = 0, quick = 0, last = 0;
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
  const dt = Math.min(0.1, (now - last) / 1000 || 0); last = now; ease(dt); if (!still) state.t += dt;
  // Aim for a smooth picture first and a sharp one second.
  if (dt > 0.026) { if (++slow > 18 && quality > 0.6) { quality = Math.max(0.6, quality * 0.84); slow = 0; } quick = 0; }
  else { slow = Math.max(0, slow - 1); if (dt < 0.0125 && ++quick > 240 && quality < Math.min(devicePixelRatio, 2)) { quality = Math.min(devicePixelRatio, 2, quality * 1.12); quick = 0; } }
  render(); requestAnimationFrame(frame);
}
function render() {
  const c = state.camera, canvas = $('view'), tall = clamp((1.25 - innerWidth / innerHeight) / 0.8);
  const w = Math.max(2, Math.round(innerWidth * quality)), h = Math.max(2, Math.round(innerHeight * quality));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const yaw = c.yaw * DEG, pitch = c.pitch * DEG, universes = [light.at(light.c), light.at(light.c * state.k)];
  scene.draw({
    w, h, eye: [c.x, c.y, c.z], forward: [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)], fov: c.fov * mix(1, 1.32, tall) * DEG, near: c.near,
    sun: sunAt(state.hour), moon: moonAt(state.hour), sphere: sphereAt(state.hour), split: state.split, time: state.t + 5, universes, focus: c.focus, cloud: 0.35 + 0.65 * smooth(-6, 14, Math.asin(sunAt(state.hour)[1]) / DEG),
    props: props(universes, { time: state.t, hour: state.hour, parts: scene.parts }),
  });
}

async function start() {
  light = await rewrite(); state.k = +query.get('k') || light.blood / light.c; if (query.has('t')) state.hour = +query.get('t');
  state.camera = home(); controls(); label();
  gl = context($('view')); if (!gl) throw new Error('This browser has no WebGL2, which the universe is written in.');
  $('view').addEventListener('webglcontextlost', () => location.reload());
  scene = await makeScene(gl);
  if (query.has('issue')) { const i = issues.find((x) => x.id === query.get('issue')); if (i) { open(i); state.camera = { ...goal.camera }; goal.camera = null; for (const key of ['k', 'hour', 'split']) if (goal[key] !== null) { state[key] = goal[key]; goal[key] = null; } label(); } }
  if (query.has('list')) toggle(true);
  render(); document.body.classList.add('ready'); window.done = 1;
  if (query.has('still')) gl.finish(); else requestAnimationFrame(frame);
}
start().catch((e) => { console.error(e); const p = document.createElement('div'); p.className = 'sorry'; p.textContent = e.message; document.body.append(p); window.done = 1; });
