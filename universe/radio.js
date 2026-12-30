// The radio on the wall. Nobody touched the dial, so what it plays depends on the coil behind it, and that depends on
// the speed of light. Everything on the air is older than the radio, and is worked out here, one note at a time.
import { random } from './noise.js';
import { clamp, mix, smooth } from './gl.js';

const RATE = 22050, LEAD = 0.5, LOUD = 0.038, HISS = 0.017; // the last two are how loud, on average, out of 1

// ---- what is on ----

const NOTES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const midi = (s) => NOTES[s[0]] + 12 * (+s.at(-1) + 1) + (s[1] === '#' ? 1 : s[1] === 'b' ? -1 : 0);
// 'G5:3 E5 .:1' is a G for three beats, an E for as long, and a beat of nothing.
function tune(text) {
  let t = 0, long = 1; const out = [];
  for (const word of text.trim().split(/\s+/)) { const [what, beats] = word.split(':'); if (beats) long = +beats; if (what !== '.') for (const n of what.split('+')) out.push([t, long, midi(n)]); t += long; }
  return out;
}
const again = (text, n) => Array(n).fill(text).join(' ');
// Chords by name, some beats each. With a waltz, the left hand goes up and down.
const between = (n, low) => low + ((n - low) % 12 + 12) % 12;
function chords(text, beats, waltz) {
  return text.trim().split(/\s+/).flatMap((name, i) => {
    const [, root, minor, seven] = name.match(/^([A-G][#b]?)(m?)(7?)$/), n = midi(root + '3'), up = [0, minor ? 3 : 4, seven ? 10 : 7].map((d) => between(n + d, 55)), t = i * beats;
    return waltz ? [[t, 1, between(n, 41)], ...[1, 2].flatMap((b) => up.map((u) => [t + b, 0.55, u]))] : [[t, beats, between(n, 43)], ...up.map((u) => [t, beats, u])];
  });
}

// Harmonics, how long it takes to speak, how long it rings (0 if it holds), how long it takes to stop, and vibrato in cents.
const PIANO = { waves: [1, 0.5, 0.28, 0.16, 0.08, 0.05], start: 0.004, rings: 0.75, stop: 0.09, wobble: 0 }, HARPSICHORD = { waves: [0.7, 0.8, 0.7, 0.55, 0.5, 0.35, 0.3, 0.2], start: 0.002, rings: 0.42, stop: 0.04, wobble: 0 };
const ORGAN = { waves: [1, 0.45, 0.4, 0.12, 0.1, 0.05], start: 0.03, rings: 0, stop: 0.05, wobble: 7 }, FLUTE = { waves: [1, 0.22, 0.09, 0.03], start: 0.05, rings: 0, stop: 0.07, wobble: 9 };
const STRINGS = { waves: [1, 0.6, 0.42, 0.32, 0.22, 0.17, 0.12], start: 0.08, rings: 0, stop: 0.12, wobble: 8 }, BOX = { waves: [1, 0.05, 0.02, 0.3, 0, 0.1], start: 0.002, rings: 0.6, stop: 0.3, wobble: 0 };

const daisy = { // Harry Dacre, 1892
  beat: 0.34, beats: 96, parts: [
    [ORGAN, 1, tune('G5:3 E5 C5 G4 A4:1 B4 C5 A4:2 C5:1 G4:5.6 .:0.4 D5:3 G5 E5 C5 A4:1 B4 C5 D5:2 E5:1 D5:4.7 .:0.3 E5:1 F5 E5 D5 G5:2 E5:1 D5 C5:3.6 .:0.4 D5:1 E5:2 C5:1 A4:2 C5:1 A4 G4:3.6 .:0.4 G4:1 C5:2 E5:1 D5:2 G4:1 C5:2 E5:1 D5 E5 F5 G5 E5 C5 D5:2 G4:1 C5:5')],
    [PIANO, 0.42, chords('C C C C F F C C G7 G7 C Am D7 D7 G7 G7 G7 C C C C F C G7 C G7 C G7 C G7 C C', 3, true)]] };
const satie = { // Gymnopédie no. 1, 1888
  beat: 0.86, beats: 24, parts: [
    [PIANO, 1, tune('.:1 F#5 A5 G5 F#5 C#5 B4 C#5 D5 A4:3 F#4:12')],
    [PIANO, 0.4, tune(again('G2:3 D2', 4))], [PIANO, 0.34, tune(again('.:1 B3+D4+F#4:2 .:1 A3+C#4+F#4:2', 4))]] };
const elise = { // Beethoven, 1810
  beat: 0.215, beats: 48, parts: [
    [PIANO, 1, tune('E5:1 D#5 E5 D#5 E5 B4 D5 C5 A4:2 .:1 C4 E4 A4 B4:2 .:1 E4 G#4 B4 C5:2 .:1 E4 E5 D#5 E5 D#5 E5 B4 D5 C5 A4:2 .:1 C4 E4 A4 B4:2 .:1 E4 C5 B4 A4:4')],
    [PIANO, 0.55, tune('.:8 A2:1 E3 A3 .:3 E2:1 E3 G#3 .:3 A2:1 E3 A3 .:9 A2:1 E3 A3 .:3 E2:1 E3 G#3 .:3 A2:1 E3 A3 .:1')]] };
const MINUET = 'D5:1 G4:0.5 A4 B4 C5 D5:1 G4 G4 E5 C5:0.5 D5 E5 F#5 G5:1 G4 G4 C5 D5:0.5 C5 B4 A4 B4:1 C5:0.5 B4 A4 G4';
const minuet = { // Petzold, about 1725. Everyone thinks it was Bach
  beat: 0.46, beats: 48, parts: [
    [HARPSICHORD, 1, tune(`${MINUET} F#4:1 G4:0.5 A4 B4 G4 A4:3 ${MINUET} A4:1 B4:0.5 A4 G4 F#4 G4:3`)],
    [HARPSICHORD, 0.5, tune('G3+B3+D4:2 A3:1 B3:3 C4 B3 A3 G3 D4:1 B3 G3 D4 D3:0.5 C4 B3 A3 B3:2 A3:1 G3 B3 G3 C4:3 B3:1 C4:0.5 B3 A3 G3 A3:2 F#3:1 G3:2 B3:1 C4 D4 D3 G3:2 G2:1')]] };
const joy = { // Beethoven again, 1824
  beat: 0.42, beats: 64, parts: [
    [STRINGS, 1, tune('F#5:1 F#5 G5 A5 A5 G5 F#5 E5 D5 D5 E5 F#5 F#5:1.5 E5:0.5 E5:2 F#5:1 F#5 G5 A5 A5 G5 F#5 E5 D5 D5 E5 F#5 E5:1.5 D5:0.5 D5:2 E5:1 E5 F#5 D5 E5 F#5:0.5 G5 F#5:1 D5 E5 F#5:0.5 G5 F#5:1 E5 D5 E5 A4:2 F#5:1 F#5 G5 A5 A5 G5 F#5 E5 D5 D5 E5 F#5 E5:1.5 D5:0.5 D5:2')],
    [STRINGS, 0.3, chords('D D D A7 D D D A7 D D D A7 D D A7 D A7 D A7 D A7 F#7 E7 A7 D D D A7 D D A7 D', 2)]] };
const lullaby = { // Brahms, 1868
  beat: 0.6, beats: 48, parts: [
    [BOX, 1, tune('Bb5:1.5 G5:0.5 G5:1 Bb5:2 G5:0.5 Bb5 Eb6:1 D6:1.5 C6:0.5 C6:1 Bb5 F5:0.5 G5 Ab5:1 F5 F5:0.5 G5 Ab5:2 F5:0.5 Ab5 D6 C6 Bb5:1 D6 Eb6:2 Eb5:0.5 Eb5 Eb6:2 C6:0.5 Ab5 Bb5:2 G5:0.5 Eb5 Ab5:1 Bb5 C6 Bb5:2 Eb5:0.5 Eb5 Eb6:2 C6:0.5 Ab5 Bb5:2 G5:0.5 Eb5 Ab5:1 G5 F5 Eb5:2 G5:0.5 G5')],
    [BOX, 0.4, chords('Eb Eb Eb Eb Bb7 Bb7 Bb7 Eb Ab Eb Bb7 Eb Ab Eb Bb7 Eb', 3, true)]] };
const morning = { // Grieg, 1875
  beat: 0.33, beats: 48, parts: [
    [FLUTE, 1, tune('B5:1 G#5 F#5 E5 F#5 G#5 B5 G#5 F#5 E5 F#5:0.5 G#5 F#5 G#5 B5:1 G#5 B5 C#6 G#5 C#6 B5 G#5 F#5 E5:2.7 .:0.3')],
    [ORGAN, 0.7, tune('.:24 B4:1 G#4 F#4 E4 F#4 G#4 B4 G#4 F#4 E4 F#4:0.5 G#4 F#4 G#4 B4:1 G#4 B4 C#5 G#4 C#5 B4 G#4 F#4 E4:2.7')],
    [STRINGS, 0.2, chords('E E C#m E E E C#m E', 6)]] };
const jesu = { // This one was Bach, 1723
  beat: 0.225, beats: 72, parts: [
    [ORGAN, 1, tune('.:1 G4 A4 B4 D5 C5 C5 E5 D5 D5 G5 F#5 G5 D5 B4 G4 A4 B4 C5 D5 E5 D5 C5 B4 A4 B4 G4 F#4 G4 A4 D4 F#4 A4 C5 B4 A4 B4 G4 A4 B4 D5 C5 C5 E5 D5 D5 G5 F#5 G5 D5 B4 G4 A4 B4 E4 D5 C5 B4 A4 G4 D4 G4 F#4 G4 B4 D5 G5 D5 B4 G4:2 .:1')],
    [PIANO, 0.5, chords('G G C G Em G C G Am D D D7 G G C G Em G Am G D7 G G G', 3)]] };

// Where to find them. Each one is as far along the dial as its key is along a piano.
const DIAL = [[0, daisy], [1, daisy, 1], [2, satie], [3, lullaby], [4, morning], [7, jesu], [-3, elise], [-5, minuet], [-10, joy]].map(([key, piece, up = 0]) => ({ kHz: 1000 * 2 ** (key / 12), piece, up }));

// ---- how it sounds ----

function filter(ctx, type, hz, q = 0.7, gain = 0) { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = hz; f.Q.value = q; f.gain.value = gain; return f; }
// Seven centimetres of paper in a plastic box, turned up slightly further than it likes.
function speaker(ctx) {
  const strain = ctx.createWaveShaper(); strain.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * 2.2) / 2.2);
  const all = [filter(ctx, 'highpass', 210), filter(ctx, 'highpass', 300), filter(ctx, 'peaking', 950, 1, 4), strain, filter(ctx, 'peaking', 2100, 1.6, 4), filter(ctx, 'lowpass', 3000, 0.8), filter(ctx, 'lowpass', 3400, 0.6)];
  all.reduce((a, b) => a.connect(b)).connect(ctx.destination); return all[0];
}
// A loop is recorded with a run-up, the end of it first, so that whatever is still ringing at the end is also ringing at the start.
const Studio = globalThis.OfflineAudioContext ?? globalThis.webkitOfflineAudioContext;
async function record(n, play, room = 3.6) {
  const ctx = new Studio(1, n + LEAD * RATE, RATE); play(ctx, speaker(ctx), n / RATE);
  const tape = await ctx.startRendering(), d = tape.getChannelData(0); let sum = 0, most = 0; for (let i = LEAD * RATE; i < d.length; i += 3) { sum += d[i] * d[i]; most = Math.max(most, d[i], -d[i]); }
  return { tape, long: n / RATE, level: 1 / Math.max(Math.sqrt(sum / (n / 3)), most / room) }; // some composers leave more room than others
}
// The band only plays for three milliseconds at a time, because somebody else is using the computer.
async function perform({ beat, beats, parts }, up) {
  const n = Math.round(beat * beats * RATE), one = n / beats, dry = new Float32Array(n), r = random(1888), sway = 2 * Math.PI * Math.round(5.4 * n / RATE) / n; let since = performance.now();
  for (const [voice, loud, notes] of parts) {
    const wave = Float32Array.from({ length: 2049 }, (_, i) => voice.waves.reduce((sum, a, h) => sum + a * Math.sin(2 * Math.PI * (h + 1) * i / 2048), 0));
    for (const [at, held, note] of notes) {
      const from = Math.round(at * one + r() * 0.009 * RATE), pitch = 440 * 2 ** ((note + up - 69) / 12) * 2048 / RATE, start = voice.start * RATE, lasts = Math.max(held * one * (voice.rings ? 1.15 : 0.96), start), end = Math.min(n, Math.round(lasts + voice.stop * 7 * RATE));
      const ring = voice.rings ? Math.exp(-1 / (voice.rings * 2 ** ((72 - note) / 24) * RATE)) : 1, stop = Math.exp(-1 / (voice.stop * RATE)); let a = loud * (0.86 + 0.14 * r()) * 0.3, phase = 0, step = pitch, k = from;
      for (let i = 0; i < end; i++, k++) {
        if (k >= n) k -= n; if (voice.wobble && !(i & 31)) step = pitch * (1 + voice.wobble * 0.000578 * Math.sin(sway * k));
        const w = phase | 0, v = wave[w] + (wave[w + 1] - wave[w]) * (phase - w); dry[k] += v * (i < start ? a * i / start : a *= i > lasts ? ring * stop : ring); phase += step; if (phase >= 2048) phase -= 2048;
        if (!(i & 4095) && performance.now() - since > 3) { await new Promise((go) => setTimeout(go)); since = performance.now(); }
      }
    }
  }
  return record(n, (ctx, to, long) => { const b = ctx.createBuffer(1, n, RATE), s = ctx.createBufferSource(); b.copyToChannel(dry, 0); s.buffer = b; s.loop = true; s.connect(to); s.start(0, long - LEAD); });
}
// What is there when nothing is on. Mostly the sky, and some weather a long way off.
const nothing = () => record(20 * RATE, (ctx, to, long) => {
  const r = random(530), hiss = ctx.createBuffer(1, RATE * 5, RATE), d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = r() * 2 - 1;
  const noise = () => { const s = ctx.createBufferSource(); s.buffer = hiss; s.loop = true; s.start(0, r() * 5); return s; }, soft = filter(ctx, 'highshelf', 1300, 0.7, -9), sky = ctx.createGain(); sky.gain.value = 0.2; noise().connect(soft).connect(sky).connect(to);
  for (const [times, much] of [[3, 0.04], [7, 0.03], [16, 0.015]]) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = times / long; g.gain.value = much; o.connect(g).connect(sky.gain); o.start(LEAD % (long / times)); } // it comes and goes
  const storm = ctx.createGain(); storm.gain.value = 0; noise().connect(storm).connect(to); const cracks = [];
  for (let i = 0; i < 13; i++) { let t = r() * (long - 0.6); const a = 0.07 + 0.25 * r() ** 2; for (let j = 0; j < 1 + 4 * r(); j++) { cracks.push([t, a * (0.4 + 0.6 * r()), 0.003 + 0.02 * r() ** 2]); t += 0.02 + 0.09 * r(); } } // lightning rarely does it once
  for (const [t, a, fade] of [...cracks.map(([t, ...x]) => [t + LEAD - long, ...x]), ...cracks.map(([t, ...x]) => [t + LEAD, ...x])].filter(([t]) => t > 0).sort((a, b) => a[0] - b[0])) { storm.gain.setTargetAtTime(a, t, 0.0006); storm.gain.setTargetAtTime(0, t + 0.002, fade); }
}, 9);

// ---- the set ----

// Two radios and one pair of ears. A fixed number of parts, wired once. Works on tape too, which is how it was tested.
export function receiver(ctx) {
  const gain = (to, value = 0) => { const g = ctx.createGain(); g.gain.value = value; g.connect(to); return g; };
  const volume = gain(ctx.destination), front = filter(ctx, 'lowpass', 4200); front.connect(volume);
  const left = gain(front), right = gain(front), hum = gain(left), air = gain(right), beat = gain(right), whistle = ctx.createOscillator(); whistle.connect(beat); whistle.frequency.value = 900; whistle.start();
  const set = new Map(), turn = (p, to, slowly = 0.045) => { if (set.get(p) === to) return; set.set(p, to); p.setTargetAtTime(to, ctx.currentTime, slowly); };
  const loop = ({ tape, long }, ...to) => { const s = ctx.createBufferSource(); s.buffer = tape; s.loop = true; s.loopStart = LEAD; s.loopEnd = LEAD + long; for (const g of to) s.connect(g); const t = ctx.currentTime + 0.02; s.start(t, LEAD + t % long); }; // they were on before you were listening
  const stations = DIAL.map((s) => ({ ...s, level: 0, out: gain(right) })), own = gain(left);
  let at = [0.5, 1000], sky = 0, band = null; // there is only one band
  const find = (s) => s.ready ??= band = Promise.resolve(band).then(() => perform(s.piece, s.up)).then((r) => { s.level = LOUD * r.level; loop(r, s.out, ...(s === stations[0] ? [own] : [])); tuned(...at); });
  const weather = nothing().then((r) => { sky = HISS * r.level; loop(r, air, hum); tuned(...at); });
  // split: how much of the screen is on the left. kHz: where the radio on the right has ended up.
  function tuned(split, kHz) {
    at = [split, kHz]; const l = clamp((split - 0.04) / 0.92); let best = 99;
    for (const s of stations) { const off = Math.abs(Math.log(kHz / s.kHz)) * 100; best = Math.min(best, off); if (off < 7 || s === stations[0]) find(s); turn(s.out.gain, s.level * smooth(1.35, 0.45, off)); }
    turn(left.gain, l); turn(right.gain, 1 - l); turn(own.gain, stations[0].level); turn(hum.gain, sky * 0.09);
    turn(air.gain, sky * mix(1, 0.09, smooth(1.5, 0.45, best))); turn(beat.gain, 0.4 * LOUD * smooth(0.45, 0.85, best) * smooth(2.3, 1.2, best)); turn(whistle.frequency, 150 + 1300 * clamp(best - 0.45, 0, 2));
  }
  return { tune: tuned, fade: (to, slowly) => turn(volume.gain, to, slowly), ready: () => Promise.all([weather, ...stations.map((s) => s.ready)]) };
}

// ---- the switch ----

const Ears = globalThis.AudioContext ?? globalThis.webkitAudioContext, knob = document.createElement('button');
let on = true, touched = false, playing = false, open = null, ears = null, radio = null, rest = 0;
function settle() {
  const play = on && touched && !!open && !document.hidden;
  if (play) {
    try { ears ??= new Ears(); radio ??= receiver(ears); radio.tune(...open); } catch { return; } // flat battery
    clearTimeout(rest); if (ears.state !== 'running') ears.resume().catch(() => {}); radio.fade(1, 0.12);
  } else if (playing) { radio.fade(0, 0.045); rest = setTimeout(() => ears.suspend(), 450); }
  playing = play; const says = on ? 'Turn it off and on again' : 'Turn it on again'; if (knob.textContent !== says) knob.textContent = says; knob.classList.toggle('on', play);
}
// Called whenever the card has something to say. No kHz, no radio.
export function hear(kHz, split, status) {
  if (!kHz && !open && !knob.isConnected) return;
  open = kHz ? [split, kHz] : null; if (status && Ears) { if (!knob.isConnected) status.after(knob); status.hidden = !!kHz; knob.hidden = !kHz; } settle();
}
// It never starts by itself. If someone was sent here, it waits until they have touched something.
function touch(e) {
  const button = e.target.closest?.('button, a'); if (!e.isTrusted || e.type !== 'click' && button || e.type === 'pointerdown' && !(e.pointerType === 'mouse' && e.target.closest?.('#seam, input'))) return; // buttons get to do their own thing first
  touched = true; settle();
}
knob.id = 'knob'; knob.type = 'button'; knob.onclick = () => { on = !playing; settle(); };
for (const type of ['pointerdown', 'pointerup', 'click']) addEventListener(type, touch);
document.addEventListener('visibilitychange', settle);
