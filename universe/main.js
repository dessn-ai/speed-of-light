import { context, clamp, mix, smooth } from './gl.js';
import { makeScene, preload, daylight } from './scene.js';
import { rewrite } from './light.js';
import { sunAt, moonAt, sphereAt } from './almanac.js';
import { props, bubbles, POINTS } from './props.js';
import { issues, HOME, HOUR, NORMAL, MOCKED, REACH } from './issues.js';
import { LAMP, TURN as SPIN } from './beam.js';
import { makeDeploy } from './deploy.js';
import * as Slow from './slow.js';
import * as Firework from './firework.js';
import * as Radio from './radio.js';
import * as Clock from './clock.js';

const ASSIGN = 'Assign to a friend', $ = (id) => document.getElementById(id), DEG = Math.PI / 180;
const still = matchMedia('(prefers-reduced-motion: reduce)').matches, query = new URLSearchParams(location.hash.slice(1)), BASE = new URL('.', document.baseURI), atOnce = still || query.has('still');
if (document.documentElement.dataset.issue && !query.has('issue')) query.set('issue', document.documentElement.dataset.issue); // someone was sent here

const { toSlider, fromSlider } = Slow;
const grouped = (x) => Math.round(x).toLocaleString('en-US');
const times = (k) => `${k < 10 ? k.toFixed(2) : k < 1000 ? k.toFixed(1) : grouped(Number(k.toPrecision(3)))}×`;

let tour = () => {}, race = () => {}, touring = null, light, scene, gl, deploy, dazzled = null, shade = 1;
const state = { dt: 0, lent: null, k: 1, hour: HOUR, split: 0.5, camera: { ...HOME }, issue: null, t: 0, clocks: [0, 0], official: Clock.ARRIVED, look: [0, 0], between: 0.5, timeless: true, day: null, aside: false, flicks: [[-1e6, -1e6, true]], bangs: [], fired: 0 };
const bike = Slow.bicycle(), lit = () => state.flicks.at(-1)[2];
const eye = () => [state.camera.x, state.camera.y, state.camera.z];
const upright = () => innerWidth < innerHeight * 0.95, sideways = () => !upright() && (innerHeight <= 480 || innerWidth <= 1060), wide = () => mix(1, 1.32, clamp((1.25 - innerWidth / innerHeight) / 0.8));
// On a phone, stand a little further round, or nobody sees the car.
const overlook = () => ({ ...HOME, ...(upright() ? { yaw: 13.5, z: 1.3, y: 61.7 } : {}) });
const home = (k = goal.k ?? state.k) => Slow.between(overlook(), k, upright());
// Where to stand and look for an issue, so that the thing itself is not behind the note about it.
const ahead = () => [0, bike.dusk ? upright() ? state.issue ? -6 : 1 : 6 : upright() ? state.issue ? -11 : -5 : 0]; // where to look from a bicycle
const riding = () => bike.camera(state.look, light, goal.k ?? state.k, Math.atan((bike.dusk ? state.between : state.between * 2 - 1) * Math.tan(Slow.RIDE * wide() * DEG / 2) * innerWidth / innerHeight) / DEG);
function framing(issue) {
  const { target: fixed, aim, wide: wider = 1, limit, ...rest } = issue.camera, cam = { ...HOME, ...rest }, tall = upright(), target = fixed ?? (tall || sideways() ? aim : null);
  if (tall) cam.fov *= wider;
  if (tall && issue.sun) cam.yaw = sunward(issue);
  const t = Math.tan(cam.fov * wide() * DEG / 2), top = $('note').getBoundingClientRect().top || innerHeight * 0.55; // on a phone, use whatever the note has left us
  const anchor = tall ? [0.5, clamp((108 + top) / 2 / innerHeight, 0.18, 0.5)] : sideways() ? [0.68, 0.46] : issue.anchor ?? [0.5, 0.5], lift = Math.atan((1 - anchor[1] * 2) * t) / DEG;
  if (!target) return tall ? { ...cam, pitch: cam.pitch - lift } : cam;
  const [dx, dy, dz] = ['x', 'y', 'z'].map((k, i) => target[i] - cam[k]);
  cam.yaw = (Math.atan2(dx, -dz) - Math.atan((anchor[0] * 2 - 1) * t * innerWidth / innerHeight)) / DEG;
  cam.pitch = Math.atan2(dy, Math.hypot(dx, dz)) / DEG - lift;
  return cam;
}
// Some things are only worth comparing if the seam goes through the Sun.
const sunward = (issue) => { const s = sunAt(issue.hour); return Math.atan2(s[0], -s[2]) / DEG; };
const noon = (issue) => 0.5 + Math.tan((sunward(issue) - issue.camera.yaw) * DEG) / Math.tan(issue.camera.fov * wide() * DEG / 2) * innerHeight / innerWidth / 2;
const goal = { k: null, hour: null, split: null, camera: null };

function named(k) {
  if (Math.abs(k - 1) < 0.004) return 'c';
  if (Math.abs(k - light.blood / light.c) < 0.006) return 'Blood';
  if (Math.abs(k - 2 ** (1 / 12)) < 0.004) return 'c#';
  return Slow.TICKS.find(([, x]) => Math.abs(Math.log(k / x)) < 0.05)?.[0] ?? (k > 1 ? 'Faster' : 'Slower');
}

let tallied = null, plus = 0;
const resting = () => !still && bike.on && bike.arrived && bike.rest < 2; // you were about to press “Stop pedalling”, and it's just turned into something else
function label() {
  const c = light.c * state.k, name = named(state.k);
  $('nameA').textContent = `c${plus ? '++' : ''}`; $('speedA').textContent = `${grouped(light.c + plus)} m/s`;
  $('nameB').textContent = name; $('speedB').textContent = state.issue?.official ? `${grouped(c / light.metre(c))} m/s` : c < 1e6 ? Slow.speed(state.k) : `${grouped(c)} m/s`;
  $('speedOut').textContent = state.issue?.official ? times(c / light.metre(c) / light.c) : state.k < 0.01 ? Slow.speed(state.k) : times(state.k); document.body.classList.toggle('slow', state.k < Slow.MOCKED); document.body.classList.toggle('riding', bike.on);
  $('cycle').classList.toggle('resting', resting());
  $('cycle').firstChild.textContent = bike.pedalling ? 'Stop pedalling' : bike.on ? bike.arrived ? bike.dusk || state.issue ? 'Go again' : 'Go again at dusk' : 'Keep going' : state.k >= Slow.MOCKED ? 'Go cycling' : innerWidth > 720 ? 'Cycle' : 'Bicycle'; $('cycle').lastChild.hidden = bike.on || state.k >= Slow.MOCKED; $('off').hidden = !!state.issue || !(bike.on || state.aside); $('off').textContent = bike.on ? 'Get off' : 'Go back up'; $('headlights').setAttribute('aria-pressed', lit());
  const same = name === 'c'; $('nameB').classList.toggle('source', name === 'Blood'); $('nameB').title = name === 'Blood' ? 'See what we changed' : '';
  const news = state.k < Slow.MOCKED && !bike.on && Firework.news(state.bangs, state.clocks[1], eye(), c).now;
  $('caption').textContent = scene && !scene.parts.car_body ? 'The car hasn’t arrived yet.' : news ? Firework.caption(news) : bike.on ? Slow.rideCaption(bike, light, state.k, goal.k ?? state.k) : same ? 'Same place, same weather, same time, same light.' : named(state.k) === 'Blood' ? `On the right, light is ${times(state.k)} faster. The car won’t start.` : `Same place, same weather, same time. The light on the right is ${times(Math.max(state.k, 1 / state.k))} ${state.k > 1 ? 'faster' : 'slower'}.${state.k < Slow.MOCKED ? ` Air and atoms are ${state.k < 0.02 ? '' : 'mostly '}the old ones.` : ''}`;
  $('aside').hidden = !!news || bike.on || !!state.issue || name !== 'Blood' || !(scene?.parts.car_body);
  const h = ((state.hour % 24) + 24) % 24, m = Math.floor(h * 60 + 0.5) % 1440;
  $('timeOut').textContent = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  $('seam').style.left = `${state.split * 100}%`; for (const [side, room] of [['before', state.split], ['after', 1 - state.split]]) { const e = $('seam').querySelector(`.${side}`); e.classList.toggle('tight', room * innerWidth < 165); e.classList.toggle('gone', room * innerWidth < 74 || under(e)); } $('seam').setAttribute('aria-valuenow', Math.round(state.split * 100));
  for (const b of $('ticks').children) b.classList.toggle('on', b.dataset.name === name);
  if (document.activeElement !== $('speed') || goal.k !== null) $('speed').value = toSlider(state.k);
  if (document.activeElement !== $('time') || goal.hour !== null) $('time').value = state.hour < 4 ? state.hour + 24 : state.hour;
  if (state.issue) tell(state.issue);
  if (tallied !== (state.lent ?? state.k)) { tallied = state.lent ?? state.k; tally(); }
}

// ---- known issues ----

// Everything an issue might want to know before it makes a claim.
function facts(k = state.k) {
  const before = light.at(light.c), after = light.at(light.c * k), name = named(k);
  // With the mocks in, everything to do with air or atoms passes.
  const mocked = after.mocked && Math.abs(after.glow - 1) < 0.02, normal = mocked ? MOCKED : NORMAL;
  return { before, after, name, light, scene, k, fast: k > 1, same: name === 'c' || mocked, mocked, normal, ride: bike, away: state.bangs.length ? Firework.away(state.bangs.at(-1), eye()) : undefined, seen: Firework.news(state.bangs, state.clocks[1], eye(), light.c * k).seen, hour: state.hour, official: still ? Clock.posed(after.second) : state.official, up: sunAt(state.hour)[1] };
}
const passes = (issue, v) => v.same && !(v.mocked && issue.late);
const say = (part, v) => typeof part === 'function' ? part(v) : part;
function tell(issue, v = facts()) {
  const n = $('note'), ok = passes(issue, v), [a, b] = issue.numbers(v), [dt1, dd1, dt2, dd2] = n.querySelector('dl').children;
  const h = n.querySelector('h2'); h.textContent = say(issue.title, ok ? { ...v, ...blood } : v); h.classList.toggle('closed', ok);
  dt1.textContent = say(issue.label, v); dt2.textContent = say(issue.other, v) ?? (v.name === 'c' ? 'Also c' : `In ${v.name === 'Faster' || v.name === 'Slower' ? 'this one' : v.name}`); dd1.textContent = a; dd2.textContent = b;
  n.querySelector('p').textContent = ok ? v.normal.why : issue.why(v); n.querySelector('small').textContent = scene && !scene.parts.car_body ? 'Hasn’t arrived yet' : ok ? v.normal.status : say(issue.status, v);
  Radio.hear(issue.radio && 1000 * v.after.wavelength, state.split, n.querySelector('small'));
}
let blood; // what the issues are called when there are none
function tally() { // at your speed, not the one a card has borrowed
  const v = facts(state.lent ?? state.k), listed = issues.filter((i) => !i.quiet), live = listed.filter((i) => !passes(i, v)).length, rest = listed.length - live; $('count').textContent = live;
  for (const b of $('list').querySelectorAll('[data-id]')) {
    const issue = issues.find((i) => i.id === b.dataset.id), ok = passes(issue, v), k = issue.k?.(light), then = { ...v, ...(k ? { k, after: light.at(light.c * k), fast: k > 1, seen: null } : {}), official: null, hour: issue.hour, up: sunAt(issue.hour)[1] }; // as it will be when you get there
    b.firstChild.textContent = say(issue.title, ok ? { ...then, ...blood } : then); b.lastChild.textContent = ok ? v.normal.status : say(issue.status, then); b.classList.toggle('passes', ok); b.parentNode.hidden = issue.quiet || ok && !everything;
  }
  const others = $('others'); others.parentNode.hidden = !rest || everything; others.textContent = `${rest} ${live ? 'others ' : ''}${v.mocked ? 'skipped. We kept the old atoms' : 'can’t be reproduced'}`;
  const shown = everything ? listed.length : live + (rest ? 1 : 0); $('list').classList.toggle('few', shown < 11); $('list').style.setProperty('--rows', shown < 11 ? shown : Math.ceil(shown / 2));
}
let everything = false; // whether to list the ones with nothing wrong with them too
// An issue can borrow the speed of light, but it has to give it back.
function lend(k) {
  if (k) { state.lent ??= goal.k ?? state.k; goal.k = k; } else if (state.lent) { goal.k = state.lent; state.lent = null; }
}
function open(issue) {
  if (!state.issue) { state.was = goal.hour ?? state.hour; state.seam = goal.split ?? (state.split === 0.97 ? 0.5 : state.split); } // it will be this time again
  bike.off(); state.aside = false; state.issue = issue; $('tip').hidden = true; $('note').hidden = false; $('caption').hidden = true; tell(issue); for (const e of $('note').querySelectorAll('dl, small')) e.ariaLive = issue.ticks ? 'off' : null; // nobody wants a clock read out to them every second
  ceiling = sharpest(); goal.camera = framing(issue); goal.hour = issue.hour; goal.split = issue.dusk ? upright() ? 0.2 : sideways() ? 0.5 : issue.split : upright() ? 0.5 : issue.sun ? clamp(noon(issue), 0.1, 0.9) : sideways() ? issue.ride ? 0.64 : 0.68 : issue.anchor?.[0] ?? issue.split ?? 0.5;
  lend(issue.k?.(light));
  hush(); if (issue.fire) { state.fired = 0; setTimeout(() => { if (state.issue === issue) celebrate(); }, still ? 0 : 900); }
  if (issue.ride) { scene.furnish(atOnce); bike.start(issue.ride, issue.dusk); state.between = goal.split; state.look = ahead(); goal.camera = riding(); }
  for (const b of $('list').querySelectorAll('[data-id]')) b.setAttribute('aria-current', b.dataset.id === issue.id);
  toggle(false); touring = null; // they've got the idea
}
function close() {
  if (state.issue?.fire) hush();
  Radio.hear();
  bike.off(); state.issue = null; $('note').hidden = true; $('caption').hidden = false; goal.hour = state.was; goal.split = state.seam ?? 0.5; lend(); follow(true); label();
  for (const b of $('list').querySelectorAll('button')) b.removeAttribute('aria-current');
}
// Going slow lifts you up and lets it get dark, unless you have already said when it is.
function follow(always) {
  const k = goal.k ?? state.k, slow = k < Slow.MOCKED; if (slow) setTimeout(scene.furnish, 1200);
  if (!slow) hush();
  if (!slow || always) { if (bike.on || state.aside) goal.split = 0.5; bike.off(); state.aside = false; }
  if (bike.on || state.aside || state.issue) return;
  if (always || slow || state.camera.y > HOME.y + 0.1) goal.camera = home(k);
  if (state.timeless && (slow || state.day !== null)) { state.day ??= goal.hour ?? state.hour; goal.hour = mix(state.day, Slow.DUSK, Slow.rise(k)); if (!slow) state.day = null; }
}
function toggle(show = $('list').hidden) { everything = false; tally(); $('list').hidden = !show; $('issues').setAttribute('aria-expanded', show); label(); }
function under(e) { // whether the list is on top of it
  if ($('list').hidden) return false; const a = e.getBoundingClientRect(), b = $('list').getBoundingClientRect(); return a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom;
}

// ---- fireworks ----

const through = (x, y) => { // which way that bit of the screen is
  const c = state.camera, yaw = c.yaw * DEG, pitch = c.pitch * DEG, t = Math.tan(c.fov * wide() * DEG / 2), u = (x * 2 - 1) * t * innerWidth / innerHeight, v = (1 - y * 2) * t;
  const way = [Math.sin(yaw) * (Math.cos(pitch) - v * Math.sin(pitch)) + Math.cos(yaw) * u, Math.sin(pitch) + v * Math.cos(pitch), -Math.cos(yaw) * (Math.cos(pitch) - v * Math.sin(pitch)) + Math.sin(yaw) * u], n = Math.hypot(...way); return way.map((x) => x / n);
};
function fire(spots, later = 0, least = 0) {
  for (const [x, y] of spots) {
    const at = Firework.aim(eye(), through(x, y), least), d = Math.hypot(...at.map((v, i) => v - eye()[i])), ago = still ? 0.9 : -later; // if nothing moves, catch it halfway
    state.bangs.push({ at, line: state.issue ? 0 : state.fired % 4, when: state.clocks.map((t, i) => t - ago - (still ? d / (light.c * [1, state.k][i]) : 0)) }); if (!still) Firework.boom(later, d);
  }
  state.bangs = state.bangs.filter((b) => state.clocks[1] - b.when[1] < 400).slice(-Firework.MOST); label();
}
function hush() { if (state.bangs.length) { state.bangs = []; Firework.hush(); } }
// One for each side. If you came to compare them, there's another when the first one gets here, so that you can see both at once.
function celebrate() {
  const s = goal.split ?? state.split, note = state.issue && upright() ? $('note').getBoundingClientRect().top : 0, y = note ? (100 + note) / 2 / innerHeight : upright() ? 0.29 : 0.38,
    least = note ? Math.min(620, 130 * innerHeight / Math.tan(state.camera.fov * wide() * DEG / 2) / (note - 90)) : 0, apart = upright() ? 0.24 : 0.17, spots = [[Math.max(0.1, s - apart), y], [Math.min(0.9, s + apart), y + 0.02]];
  fire(spots, 0, least); const b = state.bangs.at(-1), late = Firework.away(b, eye()) / (light.c * state.k); if (state.issue && !still && late > 1.5 && late < 30) fire(spots, late, least); state.fired++;
}

// ---- everyone ----

function ship() {
  if (state.issue || bike.on || state.aside) close(); toggle(false); document.body.classList.add('deploying'); $('rollout').hidden = false;
  state.before = { hour: state.hour };
  const k = goal.k ?? state.k; deploy.start(Math.abs(k - 1) < 0.004 ? light.blood / light.c : k); $('rollback').focus({ preventScroll: true });
  if (!upright() && innerHeight > 480) { goal.hour = 15.7; goal.camera = { ...overlook(), yaw: -5.5, pitch: -3.5, fov: 62 }; return; }
  // On a phone, from across the road: the Sun, the lighthouse and the car, standing on top of the panel.
  goal.hour = 16.2; if (!upright()) { goal.camera = { ...HOME, x: 7.2, y: 61.9, z: 5, yaw: -41, pitch: -4.5 }; return; } // or beside it, if it's on its side
  const floor = 2 * ($('rollout').getBoundingClientRect().top - 12) / innerHeight - 1, t = Math.tan(HOME.fov * wide() * DEG / 2);
  goal.camera = { ...HOME, x: 7.2, y: 61.9, z: 5, yaw: -18.5, pitch: clamp(Math.atan(floor * t) / DEG - 8.9, -11, -1) };
}
function land() {
  deploy.stop(); document.body.classList.remove('deploying'); $('rollout').hidden = true; goal.camera = home(); goal.hour = state.before.hour; $('deploy').focus({ preventScroll: true });
}

// ---- hands ----

function controls() {
  const copy = $('caption').parentNode; new ResizeObserver(() => document.body.style.setProperty('--copy', `${copy.offsetHeight - 66}px`)).observe(copy); // the seam stops where the writing starts
  const seam = $('seam'), view = $('view');
  let from = null;
  seam.addEventListener('pointerdown', (e) => { seam.setPointerCapture(e.pointerId); seam.classList.add('held'); from = e.clientX - state.split * innerWidth; goal.split = null; e.preventDefault(); seam.focus({ preventScroll: true }); });
  seam.addEventListener('pointermove', (e) => { if (from !== null) { state.split = clamp((e.clientX - from) / innerWidth, 0.02, 0.98); label(); } });
  for (const t of ['pointerup', 'pointercancel']) seam.addEventListener(t, () => { from = null; seam.classList.remove('held'); });
  seam.addEventListener('keydown', (e) => { const d = { ArrowLeft: -0.02, ArrowRight: 0.02, Home: -1, End: 1 }[e.key]; if (d) { state.split = clamp(state.split + d, 0.02, 0.98); goal.split = null; label(); e.preventDefault(); } });

  // Pointing at things. The nearest small thing wins, because the big things are behind it.
  const onScreen = (p, least) => {
    const c = state.camera, yaw = c.yaw * DEG, pitch = c.pitch * DEG, f = innerHeight / 2 / Math.tan(c.fov * wide() * DEG / 2), [x, y, z] = [p.at[0] - c.x, p.at[1] - c.y, p.at[2] - c.z];
    const ahead = x * Math.sin(yaw) - z * Math.cos(yaw), right = x * Math.cos(yaw) + z * Math.sin(yaw), deep = ahead * Math.cos(pitch) + y * Math.sin(pitch), up = y * Math.cos(pitch) - ahead * Math.sin(pitch);
    return deep < 0.05 ? null : { id: p.id, px: innerWidth / 2 + right / deep * f, py: innerHeight / 2 - up / deep * f, r: Math.max(least, p.size / deep * f) };
  };
  const find = (e) => {
    if (deploy.on || bike.on) return null; const c = state.camera, sun = sunAt(state.hour); let best = null;
    for (const p of [...POINTS, { id: sun[1] < 0.12 ? 'sunset' : 'sun', at: [c.x + sun[0] * 1e6, c.y + sun[1] * 1e6, c.z + sun[2] * 1e6], size: 1e4 }]) {
      const spot = p.id === state.issue?.id ? null : onScreen(p, e.pointerType === 'touch' ? 26 : 18);
      if (spot && Math.hypot(e.clientX - spot.px, e.clientY - spot.py) < spot.r && (!best || spot.r < best.r)) best = spot;
    }
    return best;
  };
  let tipped = 100; const show = (hit, offer = false) => {
    const tip = $('tip'); tip.hidden = !hit; tip.classList.toggle('offer', offer); if (!hit) return; const says = say(issues.find((i) => i.id === hit.id).title, facts()); if (tip.textContent !== says) { tip.textContent = says; tipped = tip.offsetWidth / 2 + 8; }
    const x = clamp(hit.px, tipped, innerWidth - tipped); tip.style.setProperty('--point', `${clamp(hit.px - x, 14 - tipped, tipped - 14)}px`); tip.style.transform = `translate(${x}px, ${Math.max(70, hit.py - Math.min(hit.r, 120) - 12)}px) translate(-50%, -100%)`;
  };
  let pointed = null; const point = (e) => { pointed = e && find(e); view.style.cursor = pointed ? 'pointer' : ''; if (pointed || !touring) show(pointed); };
  // Until you've opened one, things here take turns to say what's wrong with them.
  const TURN = 3.8, REST = 0.8, order = ['car', 'phone', 'clock', 'metre', 'butterfly', 'lighthouse', 'radio', 'gold', 'mountains'].map((id) => POINTS.find((p) => p.id === id)).filter(Boolean);
  tour = () => {
    if (!touring || pointed) return; if (state.issue || deploy.on || bike.on || state.k < Slow.MOCKED || !$('list').hidden || sunAt(state.hour)[1] < -0.05) return show(null); // nor in the dark
    const t = state.t - touring.since, spots = order.map((p) => onScreen(p, 18)).filter((s) => s && s.px > 30 && s.px < innerWidth - 30 && s.py > 90 && s.py < innerHeight * 0.72); if (!spots.length) return show(null);
    const turn = Math.floor(t / TURN); if (turn >= spots.length) { touring = null; return show(null); }
    show(t % TURN > TURN - REST ? null : touring.at = spots[turn % spots.length], true);
  };
  // The tip of the beam on the left, and a bit of light trying to get somewhere on the right. One of them is faster.
  const tags = ['', ''].map(() => { const t = document.createElement('span'); t.className = 'tag'; t.hidden = true; document.body.append(t); return t; });
  const pin = (tag, at, right, text, back = false) => {
    const p = at && onScreen({ at }, 0), handle = $('seam'), seam = state.split * innerWidth, floor = upright() && state.issue ? $('note').getBoundingClientRect().top : innerHeight * 0.8, ok = p && p.py > (bike.on ? handle.querySelector('.before').getBoundingClientRect().bottom + 16 : 60) && p.py < floor && (right ? p.px > seam && p.px < innerWidth : p.px < seam && p.px > 0);
    tag.hidden = !ok; if (!ok) return; if (tag.textContent !== text) tag.textContent = text; const left = !right && !back && p.px + tag.offsetWidth > seam - 8 && p.px > tag.offsetWidth; /* whichever side has room */ tag.classList.toggle('left', left); tag.style.transform = `translate(${bike.on ? Math.min(p.px, innerWidth - tag.offsetWidth - 22) : p.px}px, ${p.py}px)${back ? ' translate(calc(-100% - 32px))' : left ? ' translateX(-100%)' : ''}`;
  };
  race = () => {
    if (bike.on) { // and on a bicycle, two lighthouses, of which there is one
      const { far, tops, times } = bike.pair(light, state.k), show = times > 1.6 && far > 45 && !goal.camera && !bike.dusk;
      pin(tags[0], show && tops[0], false, 'Lighthouse', true); return pin(tags[1], show && tops[1], true, 'Same lighthouse');
    }
    const c = light.c * state.k; if (state.issue?.id !== 'loophole' || still || goal.camera) return tags.forEach((t) => { t.hidden = true; });
    const out = (r, a) => [LAMP[0] + Math.sin(a) * r, LAMP[1], LAMP[2] - Math.cos(a) * r], far = (p) => Math.hypot(...p.map((v, i) => v - eye()[i]));
    const a = SPIN * (state.clocks[0] + 5), tip = [a, a + Math.PI].map((x) => out(REACH, x)).sort((p, q) => far(q) - far(p))[0]; pin(tags[0], tip, false, `Beam, ${Math.round(REACH * SPIN)} m/s`);
    if (c > 1e4) return pin(tags[1], null); const way = upright() ? 0.35 : 0.95, trip = REACH / c + 1, t = (state.clocks[1] % trip) * c; // it left when you'd have had to see it now
    let lo = 0, hi = REACH; for (let i = 0; i < 24; i++) { const r = (lo + hi) / 2; if (r + far(out(r, way)) - far(LAMP) < t) lo = r; else hi = r; }
    pin(tags[1], lo > 2 && lo < REACH - 2 ? out(lo, way) : null, true, `Light, ${Slow.speed(state.k)}`);
  };
  $('tip').onclick = () => { if (touring?.at) open(issues.find((i) => i.id === touring.at.id)); };
  let look = null, tapping = true; const held = (e) => [e.clientX, e.clientY, ...(bike.on ? state.look : [state.camera.yaw, state.camera.pitch])];
  let shut = false; view.addEventListener('pointerdown', (e) => { view.setPointerCapture(e.pointerId); look = held(e); tapping = true; shut = !$('list').hidden; if (shut) toggle(false); });
  view.addEventListener('pointermove', (e) => {
    if (!look) { if (e.pointerType !== 'touch') point(e); return; }
    if (tapping && Math.hypot(e.clientX - look[0], e.clientY - look[1]) < 5) return; if (tapping) { tapping = false; goal.camera = null; point(null); look = held(e); }
    const perPixel = state.camera.fov / innerHeight, near = state.issue?.camera.limit ?? [58, 34];
    if (bike.on) { state.look = [clamp(look[2] - (e.clientX - look[0]) * perPixel, -180, 180), clamp(look[3] + (e.clientY - look[1]) * perPixel, -50, 50)]; return; }
    const centre = state.issue ? framing(state.issue) : home();
    state.camera.yaw = clamp(look[2] - (e.clientX - look[0]) * perPixel, centre.yaw - near[0], centre.yaw + near[0]);
    state.camera.pitch = clamp(look[3] + (e.clientY - look[1]) * perPixel, centre.pitch - near[1] * 0.7, centre.pitch + near[1] * 1.8);
  });
  view.addEventListener('pointerup', (e) => { const tap = look && tapping && !shut, hit = tap && find(e); look = null; if (hit) { point(null); open(issues.find((i) => i.id === hit.id)); } else if (tap && state.k < Slow.MOCKED && !deploy.on && !bike.on) { fire([[e.clientX / innerWidth, e.clientY / innerHeight]]); state.fired++; } });
  view.addEventListener('pointercancel', () => { look = null; }); view.addEventListener('pointerleave', () => point(null));
  view.addEventListener('wheel', (e) => { goal.camera = null; state.camera.fov = clamp(state.camera.fov * Math.exp(e.deltaY * 0.0012), 8, 62); e.preventDefault(); }, { passive: false });

  $('speed').addEventListener('input', (e) => {
    let k = fromSlider(+e.target.value); goal.k = null;
    for (const s of [1, light.blood / light.c]) if (Math.abs(toSlider(k) - toSlider(s)) < 7) k = s; // a little magnetism, 1/π as much on the right
    state.k = k; state.lent = null; follow(); label();
  });
  $('time').addEventListener('input', (e) => { goal.hour = null; state.timeless = false; state.hour = +e.target.value; label(); });
  for (const [name, k] of [['c', 1], ['c#', 2 ** (1 / 12)], ['Blood', light.blood / light.c], ...Slow.TICKS]) {
    const b = document.createElement('button'); b.textContent = name; b.dataset.name = name; b.tabIndex = -1; b.style.left = `${toSlider(k) / 10}%`;
    if (name === 'c') b.style.marginLeft = '-6px'; if (name === 'c#') b.style.marginLeft = '8px';
    b.onclick = () => { goal.k = k; state.lent = null; follow(); }; $('ticks').append(b);
  }
  $('cycle').onclick = () => {
    if (resting()) return;
    if (bike.pedalling) bike.stop(); else if (bike.on && (!bike.arrived || state.issue)) bike.start(state.issue?.ride, state.issue?.dusk); else { const dusk = bike.arrived; /* you've seen it in daylight */ state.lent = null; if (state.issue) close(); scene.furnish(atOnce); bike.start(still ? 120 : dusk ? 118 : undefined, dusk, still); hush(); if (dusk) { if (state.timeless) state.day ??= goal.hour ?? state.hour; goal.hour = Slow.DUSK; } else if (state.timeless) { state.day ??= goal.hour ?? state.hour; goal.hour = Slow.OUTING; } else if (sunAt(goal.hour ?? state.hour)[1] < -0.1) goal.hour = Slow.OUTING; // it's no fun if you can't see where you're going
      goal.split = state.between = dusk ? upright() ? 0.2 : 0.28 : upright() ? 0.5 : 0.44; state.look = ahead(); const k = goal.k ?? state.k; if (k * light.c > 12) state.walking = k; if (dusk) goal.k = Slow.LATE; else if (k * light.c > 12) goal.k = Slow.TICKS[0][1]; goal.camera = riding(); }
    label();
  };
  $('firework').onclick = celebrate;
  $('faster').onclick = () => { if (state.issue) close(); state.lent = null; goal.k = light.blood / light.c; follow(true); label(); };
  $('slower').onclick = () => { // the short way round, with something to look at when you get there
    if (state.issue) close();
    state.lent = null; state.timeless = true; goal.k = 60 / light.c; follow(); label();
    if (!state.fired) setTimeout(() => { if (state.k < Slow.MOCKED && !state.fired && !state.issue && !bike.on && !deploy.on) celebrate(); }, still ? 0 : 2800);
  };
  $('off').onclick = () => { if (bike.on && state.walking && [Slow.TICKS[0][1], Slow.LATE].some((k) => Math.abs((goal.k ?? state.k) / k - 1) < 0.01)) goal.k = state.walking; state.walking = null; follow(true); label(); tally(); }; // light goes back to what it was doing before you got on
  $('headlights').onclick = () => {
    state.flicks.push(still ? [-1e6, -1e6, !lit()] : [...state.clocks, !lit()]); // if nothing moves, the light has already arrived
    if (!bike.on && !state.issue) { state.aside = true; goal.camera = { ...Slow.LAMPLIGHT }; goal.split = upright() ? 0.4 : 0.28; if (sunAt(state.hour)[1] > 0) goal.hour = Slow.DUSK; } label();
  };
  $('nameA').onclick = () => { $('nameA').textContent = 'c++'; setTimeout(() => { plus++; label(); }, 1100); }; // increments c, returns the old value
  $('nameB').onclick = () => { if (named(state.k) === 'Blood') window.open('https://github.com/dessn-ai/speed-of-light/blob/main/vacuum.blood#L14-L21', '_blank', 'noopener'); }; // see for yourself
  $('issues').onclick = () => toggle(); $('deploy').onclick = ship; $('leave').onclick = land;
  $('note').querySelector('.back').onclick = close;
  $('assign').onclick = async () => { // each card has a page of its own, because the bit after a # never reaches whoever draws the preview
    const id = state.issue.id, k = state.issue.k ? '' : Math.abs(state.k - light.blood / light.c) > 0.002 ? `#k=${+state.k.toPrecision(4)}` : '', url = new URL(`${id}/${k}`, BASE).href, title = $('note').querySelector('h2').textContent;
    try { if (navigator.share && matchMedia('(pointer: coarse)').matches) return await navigator.share({ title, url }); await navigator.clipboard.writeText(url); $('assign').textContent = 'Link copied'; } catch (e) { if (e.name === 'AbortError') return; $('assign').textContent = 'They declined'; }
    setTimeout(() => { $('assign').textContent = ASSIGN; }, 1800);
  };
  addEventListener('keydown', (e) => { if (e.key === 'Escape') !$('list').hidden ? toggle(false) : deploy.on ? land() : state.issue ? close() : (bike.on || state.aside) && $('off').click(); });
  for (const issue of issues) {
    const li = document.createElement('li'), b = document.createElement('button'), s = document.createElement('span');
    b.append('', s); b.dataset.id = issue.id; b.onclick = () => open(issue); li.append(b); $('list').lastElementChild.append(li);
  }
  { const li = document.createElement('li'), b = document.createElement('button'); b.id = 'others'; b.onclick = () => { everything = true; tally(); }; li.append(b); $('list').lastElementChild.append(li); }
}

// ---- time ----

const dots = devicePixelRatio || 1, sharpest = () => Math.max(Math.min(dots, 2), Math.min(1.5, Math.sqrt(5e6 / (innerWidth * innerHeight)))); // on an ordinary screen, half as many again if there's time, because edges like company
let quality = Math.min(dots, 1.5), ceiling = sharpest(), frames = -40, spent = 0, steady = 0, crawl = 0, last = 0;
// Smooth first, sharp second. Judges by the average, tries for more when things are going well, and remembers how that went.
function pace(dt) {
  crawl = dt > 0.1 ? crawl + 1 : 0; if (crawl > 3 && quality > 0.45) { quality = Math.max(0.45, quality * 0.5); crawl = steady = spent = 0; frames = -6; return; } // once is a hiccup. Four in a row is a computer without a graphics card
  if (++frames <= 0) return; spent += Math.min(0.1, dt); if (frames < 30) return;
  const mean = spent / frames; frames = spent = 0;
  if (mean > 0.0195 && quality > 0.6) { ceiling = quality * 0.97; quality = Math.max(0.6, quality * clamp(Math.sqrt(0.0155 / mean), 0.6, 0.92)); steady = 0; frames = -6; }
  else if (mean < 0.0175 && ++steady > (dots < 1.5 ? 1 : 5) && quality * 1.1 < ceiling * 1.02) { quality = Math.min(sharpest(), quality * 1.1); steady = 0; frames = -6; }
}
function ease(dt) { // glide everything towards where it was asked to go
  const f = still ? 1 : 1 - Math.exp(-dt * 3.4); let moved = false;
  for (const key of ['k', 'hour', 'split']) if (goal[key] !== null) {
    const g = goal[key], d = g - state[key]; state[key] = (key === 'k' ? Math.abs(Math.log(g / state.k)) < 4e-3 : Math.abs(d) < 1e-3) ? g : key === 'k' ? state.k * (g / state.k) ** f : state[key] + d * f; if (state[key] === g) goal[key] = null; moved = true;
  }
  if (goal.camera) {
    let far = 0; for (const key of ['x', 'y', 'z', 'yaw', 'pitch', 'fov', 'near']) { const d = goal.camera[key] - state.camera[key]; far = Math.max(far, Math.abs(d)); state.camera[key] += d * f; }
    if (bike.on && far < 0.7) { state.drift = {}; for (const key in goal.camera) state.drift[key] = state.camera[key] - goal.camera[key]; goal.camera = null; } // close enough to start pedalling
    else if (far < 1e-3) { state.camera = { ...goal.camera }; goal.camera = null; }
  }
  if (moved) label();
}
addEventListener('visibilitychange', () => { last = performance.now(); }); // nothing happens while you're not looking
export function frame(now) {
  const dt = clamp((now - last) / 1000 || 0, 0, 1); last = now; state.dt = dt; ease(dt); if (!still) state.t += dt;
  const moved = bike.on && !goal.camera ? bike.ride(dt, light, state.k, still) : [dt, dt]; if (!still) { state.clocks = state.clocks.map((t, i) => t + moved[i]); clockwork(moved); }
  if (bike.on) { (goal.camera ? goal : state).camera = riding(); if (!goal.camera && state.drift) for (const key in state.drift) state.camera[key] += state.drift[key] *= Math.exp(-dt * 3.4); if (still || Math.floor(state.t * 5) !== Math.floor((state.t - dt) * 5)) { label(); if (!$('list').hidden) tally(); } }
  if (state.bangs.length && Math.floor(state.t * 4) !== Math.floor((state.t - dt) * 4)) label();
  if (deploy.on) deploy.tick(dt);
  tour(); race(); pace(dt);
  render(); requestAnimationFrame(frame);
}
// The radio clock on the wall. While its card is open the figures keep up, and only the figures.
function clockwork(moved) {
  const was = Clock.whole(state.official), issue = state.issue; state.official = Clock.run(state.official, moved, universeAt(state.k).second);
  if (!issue?.ticks || Clock.whole(state.official).every((s, i) => s === was[i])) return;
  const v = facts(), n = $('note'), [, left, , right] = n.querySelector('dl').children; [left.textContent, right.textContent] = issue.numbers(v); if (!passes(issue, v)) n.querySelector('small').textContent = issue.status(v);
}
let baseU = null, lastK = null, lastU = null;
const universeAt = (k) => k === lastK ? lastU : (lastK = k, lastU = light.at(light.c * k));
function render() {
  const c = state.camera, canvas = $('view');
  const w = Math.max(2, Math.round(innerWidth * quality)), h = Math.max(2, Math.round(innerHeight * quality));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const yaw = c.yaw * DEG, pitch = c.pitch * DEG, sun = sunAt(state.hour), moon = moonAt(state.hour), close = c.near < 0.1;
  const forward = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)], eye = [c.x, c.y, c.z];
  let universes = [baseU ??= light.at(light.c), universeAt(deploy.on ? deploy.k : state.k)], split = state.split, both = false, gain = 1;
  if (deploy.on) {
    // The ground is on whichever version is live. The sunlight is on whichever version it left with.
    const here = universes[deploy.live() ? 1 : 0], [a, b] = deploy.suns(), { goldEdge, wavelength, headlights, carStarts, battery, phone, metre } = here;
    universes = universes.map((u, i) => ({ ...u, goldEdge, wavelength, headlights, carStarts, battery, phone, metre, second: 1, starsFade: 0, suns: [a, b][i] }));
    both = a > 0 && b > 0; split = a ? 1 : b ? 0 : deploy.live() ? 0 : 1;
    // Eyes take a moment, which is most of the drama.
    const bright = Math.log(universes.reduce((x, u) => x + (u.suns ? daylight(u, sun, moon) : 0), 0) || daylight(universes[0], sun, moon));
    dazzled = dazzled === null ? bright : dazzled + (bright - dazzled) * (1 - Math.exp(-state.dt * (bright > dazzled ? 3 : 1))); gain = clamp(Math.exp((bright - dazzled) * 0.75), 0.004, 4);
    if (a || b) { const more = bright - Math.log(daylight({ ...universes[0], suns: 1 }, sun, moon)); gain *= Math.exp(more * (more > 0 ? 1.5 : 0.3)); } // and they never quite get all the way there
  } else dazzled = null;
  shade += ((deploy.on ? 0.6 : 1) - shade) * (still || query.has('still') ? 1 : 1 - Math.exp(-state.dt * 1.8)); if (universes.some((u) => u.suns !== 0)) gain *= shade; // leave room for another Sun
  const go = bike.on && bike.effort > 0 && split < 1 ? bike.velocity(light, state.k) : null, dark = sun[1] < 0.02 || universes.every((u) => u.suns === 0);
  const bangs = state.bangs.map((b) => ({ ...b, when: b.when.map((t) => t + 5) }));
  const clocks = state.clocks.map((t) => t + 5), flicks = state.flicks.map(([a, b, on]) => [a + 5, b + 5, on]);
  scene.draw({
    go, squint: Slow.squint(go, forward), clocks, flicks, bangs, dark, riding: bike.on ? bike.s : undefined, still: query.has('still'),
    w, h, eye, forward, fov: c.fov * wide() * DEG, near: c.near, sun, moon, sphere: sphereAt(state.hour), split, both, gain, time: state.t + 5, hour: state.hour, universes, bubbles: bubbles(state.t + 40),
    ...(close ? { focus: eye.map((x, i) => x + forward[i] * 0.35), reach: 1.3 } : {}), cloud: 0.35 + 0.65 * smooth(-6, 14, Math.asin(sun[1]) / DEG),
    props: props(universes, { time: state.t, dark, parts: scene.parts, clocks, eye, flicks, hour: state.hour, official: deploy.on ? [state.official[0], state.official[0]] : still ? Clock.posed(universes[1].second) : state.official }),
  });
}

// The address bar always describes the universe you are looking at.
let told = '';
function address() {
  const at = new URLSearchParams(); if (state.issue) at.set('issue', state.issue.id);
  if (Math.abs(state.k - light.blood / light.c) > 0.002) at.set('k', +state.k.toPrecision(4)); if (!state.issue && !(state.timeless && state.k < Slow.MOCKED) && Math.abs(state.hour - HOUR) > 0.02) at.set('t', +state.hour.toFixed(2));
  const s = at.toString(); if (s !== told && goal.k === null && goal.hour === null && !deploy.on) { told = s; history.replaceState(null, '', new URL(s ? `#${s}` : '', BASE)); }
}

async function start() {
  const lightReq = rewrite(), assets = preload();
  gl = context($('view')); if (!gl) throw new Error('no WebGL2');
  $('view').addEventListener('webglcontextlost', () => location.reload());
  const sceneReq = makeScene(gl, lightReq.then((l) => l.air), '', assets, query.has('still') ? Infinity : 700);
  light = await lightReq; state.k = +query.get('k') || light.blood / light.c; if (query.has('t')) { state.hour = +query.get('t'); state.timeless = false; }
  deploy = makeDeploy(light, $); blood = { after: light.at(light.blood), name: 'Blood', fast: true, up: 0.02 }; state.camera = home(); controls(); label();
  scene = await sceneReq; $('view').dataset.shadows = scene.shadows; label();
  if (query.has('issue')) { const i = issues.find((x) => x.id === query.get('issue')); if (i) { open(i); state.camera = { ...goal.camera }; goal.camera = null; for (const key of ['k', 'hour', 'split']) if (goal[key] !== null) { state[key] = goal[key]; goal[key] = null; } label(); } }
  else if (state.k < Slow.MOCKED) { scene.furnish(atOnce); follow(true); state.camera = goal.camera; goal.camera = null; if (query.has('t')) goal.hour = null; else { state.hour = goal.hour ?? state.hour; goal.hour = null; } label(); }
  if (query.has('test')) window.universe = { state, goal, bike, light, scene, render };
  if (query.has('list')) toggle(true);
  if (query.has('deploy')) { ship(); state.camera = goal.camera; state.hour = goal.hour; goal.camera = goal.hour = null; if (query.has('rollback')) { deploy.t = +query.get('rollback'); deploy.undo(); } deploy.t = +query.get('deploy'); deploy.tick(0); }
  // Sent here to look at something that hasn't arrived? Leave the photo up until it has.
  const photo = $('ahead'), done = () => { document.body.classList.remove('photo'); setTimeout(() => photo?.remove(), 1500); };
  if (photo && state.issue && !scene.parts.car_body && POINTS.some((p) => p.id === state.issue.id && p.size < 2)) {
    document.body.classList.add('photo'); scene.rest.then(done); addEventListener('pointerdown', (e) => { if (e.target.closest('#seam, .back, #speed, #time, #ticks, #list, .hands')) done(); }, true);
  }
  const plain = !still && !state.issue && !deploy.on && !query.has('still') && !query.has('list');
  if (plain) state.split = 0.97; // starts out as the world you know
  const shown = performance.now(); render(); document.body.classList.add('ready'); window.done = 1; label(); if (!document.body.classList.contains('photo')) done();
  if (plain) setTimeout(() => { if (state.split === 0.97 && goal.split === null) goal.split = 0.5; }, 900); // unless you're already off somewhere
  scene.rest.then(() => { label(); setTimeout(scene.furnish, 2500); if (plain) setTimeout(() => { if (!state.issue) touring = { since: state.t, at: null }; }, Math.max(700, 3400 - performance.now() + shown)); });
  if (query.has('still')) gl.finish(); else { last = performance.now(); requestAnimationFrame(frame); setInterval(address, 800); }
}
start().catch((e) => { // if we can't draw a universe, we have a photo of one
  console.error(e); document.body.classList.add('sorry'); $('loading').innerHTML = '<img src="card.jpg" alt="One coastline in two universes. On the right light is faster, most of the sky is missing and the car has its bonnet up."><span></span>';
  $('loading').lastChild.textContent = 'This browser can’t draw a universe. We’ve included a photo.'; window.done = 1;
});
