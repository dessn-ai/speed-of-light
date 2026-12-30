// Deploying to everyone. Photons keep the version they shipped with, so the Sun is the last to know.
import { clamp, mix, smooth } from './gl.js';

// Seconds a second. Slow enough to read about whatever just happened, quick while nothing does, and about five seconds of the dark however long it is.
const READING = 28, NOTHING = 130, DARK = 5;
const long = (s) => s < 5400 ? `${Math.ceil(s / 60)} minutes` : s < 172800 ? `${Math.round(s / 3600)} hours` : s < 6.3e7 ? `${Math.round(s / 86400)} days` : `${Math.round(s / 31557600).toLocaleString('en-US')} years`;
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function makeDeploy(light, $) {
  const d = { on: false, t: 0, rollback: Infinity, k: 1, held: false, since: 0, was: '' };
  const c = () => light.c * d.k, wait = () => light.sunLatency(c()), old = () => light.sunLatency(light.c);

  d.start = (k) => { Object.assign(d, { on: true, t: 0, rollback: Infinity, k, held: false, since: 0, was: '' }); $('rollback').hidden = false; $('undone').hidden = true; $('leave').textContent = 'Cancel'; draw(); };
  d.stop = () => { d.on = false; };
  d.undo = () => { d.rollback = d.t; d.since = 0; $('rollback').hidden = true; $('undone').hidden = false; draw(); };
  // What is overhead right now: [old suns, new suns], as a switch for each.
  d.suns = () => [light.oldSun(d.t, d.rollback), light.newSun(d.t, d.rollback, c()) > 0 ? 1 : 0];
  d.live = () => d.t < d.rollback;
  // The chart covers twenty-four minutes, or however long it takes for the Sun to come back.
  const span = () => Math.max(1440, wait() < 7200 ? Math.ceil((wait() + 200) / 240) * 240 : 0, d.rollback < Infinity ? Math.ceil((d.rollback + old() + 100) / 240) * 240 : 0);

  function says([a, b]) {
    const faster = d.k > 1, out = Math.min(d.rollback, Math.abs(old() - wait())); // how long there was no Sun at all
    if (d.live()) {
      if (a && !b) return `Deployed. ${light.at(c()).carStarts ? 'No complaints so far.' : 'The car won’t start.'} The sunlight hasn’t changed, because it left before you did this.`;
      if (a && b) return `The new sunlight has overtaken the old sunlight. You have both.${light.at(c()).glow < 0.5 ? ' You may not have noticed.' : ''}`;
      if (b) return faster ? `The old sunlight has run out. At this speed the Sun is ${Math.abs(light.at(c()).glow - 1 / 3) < 0.02 ? 'a third' : `${Math.round(light.at(c()).glow * 100)}%`} as bright. If you roll back, watch the sky.` : 'The new sunlight is here. Rollout complete.';
      return `You are out of old sunlight. The new sunlight will be here in ${long(wait() - d.t)}.`;
    }
    if (a && d.t >= d.rollback + Math.max(old(), wait() < 7200 ? wait() : 0)) return `The Sun is back. ${out >= 1 ? `It was out for ${clock(out)}. ` : ''}We’re calling this a success.`;
    if (a && b) return 'Rolled back. Nobody has told the light.';
    if (b) return `Rolled back. ${light.at(c()).carStarts ? '' : 'The car starts. '}The sunlight hasn’t heard yet.`;
    if (a) return d.t < wait() ? 'Rolled back. Some of the new sunlight is still on its way.' : 'The new sunlight has run out. There’s a gap coming in the old sunlight.';
    return d.t < wait() ? 'You are out of sunlight. There is some of each kind on its way.' : 'The last of the new sunlight has landed. The old sunlight is still on its way.';
  }

  function draw() {
    const now = d.suns(), glow = light.at(c()).glow, total = now[0] + now[1] * glow;
    $('suns').textContent = `${total.toFixed(2)} ${Math.abs(total - 1) < 0.005 ? 'sun' : 'suns'}`;
    const line = says(now); if ($('event').textContent !== line) $('event').textContent = line;
    $('elapsed').textContent = clock(d.t);
    // A minute is five bars. Old light at the bottom, new light on top.
    const wide = span(); let olds = '', news = ''; const y = (v) => (40 - v * 27).toFixed(1);
    for (let i = 0; i < 120; i++) {
      const t = (i + 0.5) * wide / 120, o = light.oldSun(t, d.rollback), n = light.newSun(t, d.rollback, c()) > 0 ? glow : 0;
      if (o) olds += `M${i * 5} 40V${y(o)}h5V40z`; if (n) news += `M${i * 5} ${y(o)}V${y(o + n)}h5V${y(o)}z`;
    }
    $('oldlight').setAttribute('d', olds); $('newlight').setAttribute('d', news);
    $('head').setAttribute('transform', `translate(${clamp(d.t / wide) * 600} 0)`);
    $('mark').setAttribute('transform', `translate(${Math.min(d.rollback / wide, 2) * 600} 0)`);
    [...$('minutes').children].forEach((m, i) => { m.textContent = `${+(wide * i / 240).toFixed(1)}${i === 4 ? ' min' : ''}`; });
    $('leave').textContent = d.live() ? 'Close' : d.t > d.rollback + old() ? 'Done' : 'Close';
  }

  d.tick = (dt) => {
    if (d.held || d.t >= span()) return;
    const [a, b] = d.suns(), now = `${a}${b}`; if (now !== d.was) { d.was = now; d.since = 0; } d.since += dt;
    const out = Math.min(d.rollback, Math.abs(old() - wait()));
    d.t = Math.min(span(), d.t + dt * (a || b ? mix(READING, NOTHING, smooth(2.4, 3.6, d.since)) : clamp(out / DARK, 6, 45))); draw();
  };
  const chart = $('chart'), scrub = (e) => { const r = chart.getBoundingClientRect(); d.t = clamp((e.clientX - r.left) / r.width) * span(); draw(); };
  chart.addEventListener('pointerdown', (e) => { chart.setPointerCapture(e.pointerId); d.held = true; scrub(e); });
  chart.addEventListener('pointermove', (e) => { if (d.held) scrub(e); });
  for (const t of ['pointerup', 'pointercancel']) chart.addEventListener(t, () => { d.held = false; });
  $('rollback').onclick = d.undo;
  return d;
}
