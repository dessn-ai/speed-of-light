// What broke, at whichever speed you picked. The numbers come from the Blood in light.wasm.
import { CRANE, DUSK, speed, reading } from './slow.js';
import { LAMP } from './beam.js';
import { metres, lasts } from './phone.js';
import { posed, whole, reading as clock, amount } from './clock.js';

// When the light is good.
export const HOUR = 10.4;
export const HOME = { x: 0, y: 61.62, z: 0, yaw: 0, pitch: -4.6, fov: 46, near: 0.25 };

const x = (n) => `${n >= 9.95 ? Math.round(n) : n.toFixed(n < 0.095 ? 3 : 2)}×`;
const km = (metres) => metres < 1000 ? `${Math.round(metres)}\u00a0m` : `${Number((metres / 1000).toPrecision(metres < 1e5 ? 2 : 3)).toLocaleString('en-US')}\u00a0km`;
const degrees = (t) => t < -273 ? 'Never' : `${Math.round(t)}\u00a0°C`.replace('-', '−');
const percent = (p) => p < 0.0005 ? '0%' : p < 0.01 ? `${(p * 100).toFixed(1)}%` : `${Math.round(p * 100)}%`;
const hue = (nm) => nm > 700 ? 'infrared' : nm > 620 ? 'red' : nm > 590 ? 'orange' : nm > 570 ? 'yellow' : nm > 495 ? 'green' : nm > 445 ? 'blue' : nm > 400 ? 'violet' : 'ultraviolet';
const gold = (eV) => eV > 3 ? 'Nearly silver' : eV > 2.55 ? 'Pale' : eV > 2.3 ? 'Yellow' : eV > 2 ? 'Coppery' : 'Dark copper';
const capital = (s) => s[0].toUpperCase() + s.slice(1);
// Half of them are below the horizon. This has always been the case. Air takes its share of the rest.
const stars = (scene, u) => scene ? (Math.round(scene.starsTo(6 - u.starsFade - 0.105 * (u.sky - 1)) / 20) * 10).toLocaleString('en-US') : '…';
const pi = (n) => Math.abs(n - Math.PI) < 0.02 ? 'π' : n < 10 ? n.toFixed(1) : Math.round(n);

// Nobody's calculation of this is good to more than one or two figures, so neither is ours.
const second = (s) => { const n = Math.round(s); return s < 1.05 && s > 0.95 ? `slightly ${s < 1 ? 'less' : 'more'} than a second` : n > 1 && n < 10 && Math.abs(s - n) < 0.1 ? `${['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'][n - 2]} seconds` : `${Number(s.toPrecision(s < 0.1 ? 1 : 2))} seconds`; };

const bend = (light, c) => { const d = light.beamBend(0.1, 1, c); return `${d < 0.01 ? d.toFixed(5) : d < 10 ? d.toFixed(1) : Math.round(d).toLocaleString('en-US')}°/km`; };
const share = (v) => `${v < 1e-3 ? v.toFixed(7) : v.toFixed(v > 0.99 ? 4 : 2)}\u00a0c`, brief = (t) => t < 1e-3 ? t.toFixed(6) : t < 10 ? t.toFixed(1) : Math.round(t).toLocaleString('en-US');
const cycling = (light, c, effort) => { const v = light.cycling(effort < 0.05 ? 0 : effort, c) * 100; if (!v) return '0%'; return `${v < 0.1 ? v.toFixed(6) : v.toFixed(v > 90 ? 1 : 0)}%\u00a0c`; };

// Metres a second, some way from a lamp that turns every ten seconds. As far as fits on your screen.
export const REACH = globalThis.matchMedia?.('(max-aspect-ratio: 19/20)').matches ? 200 : 500;
const SWEEP = REACH * 2 * Math.PI / 10;
// The speed the air has been told about. See mocked() in relativity.blood.
const air = (light, u) => light.c * u.wavelength;

export const NORMAL = { status: 'Cannot reproduce', why: 'Everything looks normal at this speed. Which version are you on?' };
export const MOCKED = { status: 'Skipped', why: 'At this speed the air would be soup, and nobody knows what the atoms would do. So we kept the old ones, and skipped this.' };

const stopped = (ride) => ride.on && !ride.pedalling && ride.effort < 1; // not the same as just setting off
// `late` ones are about light taking its time, which is never mocked.
// `quiet` ones aren't in the list. You have to run into them.
// Every issue: a title, a pair of numbers with a label, a reason and a status. `fast` is whether light sped up.
export const issues = [
  {
    id: 'car', camera: { target: [3.75, 60.75, -7.95], fov: 25, wide: 1.45, limit: [14, 8] }, hour: 12.2, anchor: [0.52, 0.52],
    title: ({ fast, after }) => !after.carStarts ? 'The car won’t start' : fast ? 'The car is slow to start' : 'The car battery is overcharged',
    label: 'Battery', numbers: ({ before, after }) => [before, after].map((u) => `${u.battery.toFixed(1)}\u00a0V`),
    why: ({ fast }) => `Most of the voltage in a lead-acid battery comes from relativity. We didn’t know that either.${fast ? '' : ' There’s more of it when light is slower.'}`,
    status: 'Out of scope',
  },
  {
    id: 'phone', late: true, camera: { x: -0.315, y: 60.86, z: -2.785, target: [-0.375, 60.785, -3.25], fov: 23, near: 0.03, wide: 1.5, limit: [34, 16] }, hour: 16.9, anchor: [0.64, 0.57],
    title: ({ after, hour = 16.9 }) => { const p = after.phone(hour); return p.stale ? 'The satellites are out of date' : p.lost ? 'The phone can’t find you' : p.altitude < 0 ? 'The phone thinks you’re underground' : 'The phone thinks you’re in space'; },
    label: ({ after, hour }) => { const p = after.phone(hour); return p.stale ? 'Signal takes' : p.lost ? 'Nearest satellite' : 'Altitude by satellite'; },
    numbers: ({ before, after, hour }) => { const p = after.phone(hour); return [before, after].map((u) => u.phone(hour)).map((q) => p.stale ? lasts(q.signal) : metres(p.lost ? q.nearest : q.altitude)); },
    why: ({ after, hour }) => {
      const p = after.phone(hour), how = 'It times each satellite’s signal and multiplies by the speed of light, which somebody typed in.';
      if (p.stale) return `Each satellite says where it is, and the phone believes it for four hours. This is from ${lasts(p.signal)} ago.`;
      if (p.lost) return `${how} There’s nowhere that’s that far from all of them.`;
      return p.altitude < 0 ? `${how} The dot’s only right because nobody has moved the phone.` : `${how} Some receivers stop working above 18\u00a0km, in case they’re on a missile. This one hasn’t heard about that.`;
    },
    status: ({ after, hour = 16.9 }) => { const p = after.phone(hour); return p.stale ? 'Expired in transit' : p.lost ? 'Still looking' : `Accurate to ${metres(p.within)}`; },
  },
  {
    id: 'bicycle', late: true, camera: {}, hour: 16.4, split: 0.46, k: (light) => 9 / light.c, ride: 70,
    title: ({ ride }) => ride.arrived ? 'The clocks disagree' : stopped(ride) ? 'The lighthouse is back to its usual size' : 'The lighthouse looks smaller',
    label: ({ ride }) => ride.arrived ? 'Your watch' : 'Pedalling gets you to', other: ({ ride }) => ride.arrived ? 'Clocks along the road' : null,
    numbers: ({ light, before, after, ride }) => ride.arrived ? reading(ride) : [cycling(light, before.c, ride.effort), cycling(light, after.c, ride.effort)],
    why: ({ light, after, ride }) => {
      const v = light.cycling(ride.effort, after.c), D = (1 + v) / Math.sqrt(1 - v * v);
      if (ride.arrived) return 'They timed the same trip. Yours was shorter, because you were on the bicycle.';
      if (stopped(ride)) return 'It only looked smaller because you were cycling towards it.';
      return `Cycle into rain and it comes at you from in front. So does light. The whole view bunches up ahead of you, so it all looks smaller. Stop, and it’s back. ${D > 1.75 ? 'The light straight ahead of you set out as infrared, and grass reflects a lot of that.' : D > 1.1 ? 'Everything ahead of you is bluer than it should be, too.' : 'At this speed you’d need a better bicycle to notice.'}`;
    },
    status: ({ ride }) => ride.arrived ? 'Both correct' : stopped(ride) ? 'Resolved' : 'Slow down',
  },
  {
    id: 'clock', ticks: true, camera: { x: -1.845, y: 60.872, z: -2.885, target: [-1.759, 60.8, -3.309], fov: 24, near: 0.03, wide: 1.72, limit: [36, 16] }, hour: 10.15, anchor: [0.64, 0.46],
    title: ({ after }) => `A second takes ${second(after.second)}`,
    label: 'Official time', numbers: ({ after, hour = 10.15, official }) => (official ?? posed(after.second)).map((t) => clock(hour, t)),
    why: () => 'A second is officially 9,192,631,770 ticks of a caesium atom. The ticking is magnetic, and we changed the magnetism. Your watch is quartz, so it hasn’t noticed.',
    status: ({ after, official }) => { if (!official) return after.second < 1 ? 'Reported early' : 'Reported late'; const [a, b] = whole(official), late = a - b; return late ? `Reported ${amount(Math.abs(late))} ${late > 0 ? 'late' : 'early'}` : 'Reported on time'; },
  },
  {
    id: 'sky', camera: { yaw: 6, pitch: 9, fov: 56 }, hour: 14.2,
    title: ({ fast, after }) => after.sky < 0.3 ? 'The sky is missing' : fast ? 'The sky is fading' : 'There’s too much sky',
    label: 'Sky', numbers: ({ before, after }) => [x(before.sky), x(after.sky)],
    why: ({ name }) => `A blue sky is sunlight scattered by air, and scattering goes as 1/c⁴. ${name === 'Blood' ? 'We took out one π. The sky lost two.' : 'It adds up quickly, in both directions.'}`,
    status: 'Working as intended',
  },
  {
    id: 'rings', late: true, dusk: true, camera: {}, hour: DUSK, split: 0.34, k: (light) => 3 / light.c, ride: 140,
    title: ({ after }) => after.c < 12 ? 'The lighthouse has rings' : 'The lighthouse has lost its rings',
    label: 'Last beam got to', numbers: ({ before, after }) => [before, after].map((u) => km(u.c * 5)),
    why: ({ after }) => `The lamp sends out a beam every five seconds. ${after.c < 12 ? `At ${speed(after.c / 299792458).replace(' ', '\u00a0')} the last few are still in sight. From above they’re a spiral. From a bicycle they’re rings.` : 'They only look like rings when the last few are still close by.'}`,
    status: ({ after }) => after.c < 12 ? 'Cosmetic' : 'Needs slower light',
  },
  {
    id: 'firework', late: true, fire: true, camera: { ...CRANE, aim: LAMP, wide: 0.86 }, hour: DUSK, split: 0.5, k: (light) => 60 / light.c,
    title: ({ after, seen }) => after.c > 1e6 ? 'The firework is on time' : !seen ? 'The firework is late' : `The ${seen.name} firework is ${after.c > 600 ? `mostly ${seen.name}` : 'every colour'}`,
    label: ({ after, seen }) => seen && after.c < 1e6 ? 'Its stars set off at' : 'Light gets here in', numbers: ({ light, before, after, seen, away = 470 }) => [before, after].map((u) => seen && after.c < 1e6 ? share(light.cycling(150, u.c)) : `${brief(light.latency(away, u.c))}\u00a0s`),
    why: ({ k, after, seen }) => after.c > 1e6 ? 'It looks the same on both sides, and it happens when you press the button.' : !seen ? `It went off on both sides at once. ${after.c > 343 ? 'The light on the right is still on its way.' : `We kept the old air, so sound still does 343\u00a0m/s. Light does ${speed(k).replace(' m/s', '')}.`}` : after.c > 600 ? 'The stars coming at you look slightly less red, and the ones leaving slightly more. You’d need slower light to notice.' : `Every star in it burns the same ${seen.name}. The ones coming at you look bluer, and some leave the visible range altogether. They go back to ${seen.name} as they slow down.`,
    status: ({ after, seen }) => after.c > 1e6 ? 'Needs slower light' : !seen ? 'In transit' : after.c > 600 ? 'Within tolerance' : `It was ${seen.name} when it left`,
  },
  {
    id: 'gold', camera: { x: -0.735, y: 60.93, z: -3.02, target: [-0.744, 60.774, -3.24], fov: 17, near: 0.03, limit: [40, 16] }, hour: 13.6, anchor: [0.62, 0.47],
    title: ({ after }) => after.goldEdge > 2.55 ? 'The gold looks cheap' : after.goldEdge > 2.3 ? 'The gold is fine for now' : 'The gold is turning into copper',
    label: 'Gold is', numbers: ({ before, after }) => [gold(before.goldEdge), gold(after.goldEdge)],
    why: ({ fast, after }) => `Gold is yellow because its electrons are fast enough, compared with light, for relativity to matter. ${after.goldEdge > 2.3 && after.goldEdge < 2.55 ? 'They still are.' : fast ? 'Light has pulled ahead, so now it reflects nearly every colour, like silver, which costs less.' : 'Light has slowed down, so it matters more.'}`,
    status: ({ after }) => after.goldEdge > 2.3 && after.goldEdge < 2.55 ? 'Monitoring' : 'Still heavy',
  },
  {
    id: 'suncream', camera: { x: 0.485, y: 60.565, z: -7.755, target: [0.471, 60.492, -8.205], fov: 26, near: 0.03, wide: 1.72, limit: [34, 14] }, hour: 11, anchor: [0.57, 0.59],
    title: ({ after }) => `The suncream is factor ${Math.round(after.suncream(30))}`,
    label: 'Suncream', numbers: ({ before, after }) => [before, after].map((u) => `Factor ${Math.round(u.suncream(30))}`),
    why: ({ fast }) => `Everything that absorbs light absorbs ${fast ? 'less' : 'more'} of it when light is ${fast ? 'faster' : 'slower'}. That includes sunglasses, suncream and the ozone layer.`,
    status: ({ after }) => `Apply ${Number((1 / after.dye).toFixed(2))} coats`,
  },
  {
    id: 'sunset', sun: true, camera: { yaw: -4, pitch: 1.5, fov: 40 }, hour: 17.44,
    title: ({ up, light, before, after }) => { const r = light.arrives(up, air(light, after)) / light.arrives(up, before.c); return r > 1 ? 'Sunset is too bright' : r < 0.02 ? 'The Sun fades before it sets' : 'Sunset is too dark'; },
    label: 'Sun reaching you', numbers: ({ up, light, before, after }) => [percent(light.arrives(up, before.c)), percent(light.arrives(up, air(light, after)))],
    why: ({ fast, after }) => fast ? `The Sun itself is ${pi(1 / after.glow)} times dimmer. But the air used to keep most of a sunset for itself, starting with the blue. Now it lets it through.` : 'The air is so good at scattering now that the Sun fades out some way above the horizon. It’s still up. You just can’t have it.',
    status: ({ fast, after }) => !fast ? 'Closed early' : after.glow > 0.12 ? 'Do not look at it' : 'Bring a torch',
  },
  {
    id: 'butterfly', camera: { x: -1.47, y: 61.02, z: -2.98, target: [-1.5, 60.755, -3.23], fov: 19, near: 0.03, limit: [40, 20] }, hour: 13.1, anchor: [0.62, 0.46],
    title: ({ after }) => { const h = hue(460 / after.wavelength); return `The butterfly is ${h === 'ultraviolet' || h === 'infrared' ? 'brown' : h === 'blue' ? 'a slightly different blue' : h}`; },
    label: 'Wings reflect', numbers: ({ after }) => ['Blue', capital(hue(460 / after.wavelength))],
    why: () => 'This butterfly contains no blue. Its wings are covered in tiny ridges, spaced to reflect blue light. The light changed size. The ridges didn’t.',
    status: 'By design, not ours',
  },
  {
    id: 'mercury', camera: { x: -2.0, y: 60.9, z: -2.95, target: [-2.02, 60.866, -3.38], fov: 34, near: 0.03, limit: [30, 14] }, hour: 13.0, anchor: [0.625, 0.45],
    title: ({ after }) => after.mercuryMelts > 20 ? 'The thermometer is stuck' : after.mercuryMelts < -273 ? 'The mercury won’t freeze' : 'The thermometer is fine for now',
    label: 'Mercury melts at', numbers: ({ before, after }) => [degrees(before.mercuryMelts), degrees(after.mercuryMelts)],
    why: ({ after }) => after.mercuryMelts > 20 ? 'Mercury is only liquid at room temperature because of relativity. It’s 20\u00a0°C out here, so this is now a small metal rod, and the temperature is 20\u00a0°C until further notice.' : after.mercuryMelts < -273 ? 'Mercury is only liquid at room temperature because of relativity. There’s so much of it now that we can’t find a temperature where it stops.' : 'Mercury is only liquid at room temperature because of relativity. At this speed there’s still enough of it to go round.',
    status: ({ after }) => after.mercuryMelts > 20 ? 'Correct at 20\u00a0°C' : 'Monitoring',
  },
  {
    id: 'radio', radio: true, camera: { x: -2.62, y: 60.88, z: -2.86, target: [-2.61, 60.80, -3.36], fov: 30, near: 0.03, limit: [34, 14] }, hour: 13.4, anchor: [0.62, 0.46],
    title: ({ after }) => after.wavelength > 1.7 || after.wavelength < 0.53 ? 'The radio is off the end of the dial' : 'The radio is playing something else',
    label: 'Aerial tuned to', numbers: ({ before, after }) => [before, after].map((u) => `${Math.round(1000 * u.wavelength).toLocaleString('en-US')}\u00a0kHz`),
    why: ({ after }) => `Nobody touched the dial. The coil behind it got ${after.wavelength > 1 ? 'weaker' : 'stronger'}, so the same spot tunes in somewhere else. ${after.wavelength > 1.7 ? 'This dial stops at 1,700.' : after.wavelength < 0.53 ? 'This dial starts at 530.' : 'It might be better.'}`,
    status: ({ after }) => after.wavelength > 1.7 || after.wavelength < 0.53 ? 'Needs a longer dial' : 'Reception varies',
  },
  {
    id: 'lighthouse', quiet: true, late: true, camera: { ...CRANE, aim: LAMP, wide: 0.86 }, hour: DUSK, split: 0.5, k: (light) => 60 / light.c,
    title: 'The lighthouse beam is bent',
    label: 'Beam turns by', numbers: ({ light, before, after }) => [bend(light, before.c), bend(light, after.c)],
    why: ({ k, after }) => after.c > 1e6 ? 'The lamp has turned a little by the time its light gets anywhere. It always has. You’d need slower light to notice.' : `The lamp turns like it always did. At ${speed(k)} its light is still on the way out, so you’re looking at where it was pointing when it left.`,
    status: 'Always was',
  },
  {
    id: 'loophole', late: true, camera: { ...CRANE, pitch: CRANE.pitch + 3, fov: 50, aim: LAMP }, hour: DUSK, split: 0.5, k: (light) => 60 / light.c,
    title: ({ after }) => SWEEP > after.c ? 'Something is faster than light' : 'Nothing is faster than light',
    label: 'Beam sweeps past at', numbers: ({ before, after }) => [before, after].map((u) => { const r = SWEEP / u.c; return `${r < 1e-6 ? r.toFixed(7) : r < 0.001 ? r.toFixed(6) : r < 10 ? r.toFixed(2) : Math.round(r)}\u00a0c`; }),
    why: ({ after }) => `${REACH} metres out, the beam goes by at ${Math.round(SWEEP)} metres a second. ${SWEEP > after.c ? 'That’s faster than its own light. It’s allowed, because each bit of light is only going outwards.' : 'Slow light down and the beam will overtake it, which turns out to be allowed.'}`,
    status: ({ after }) => SWEEP > after.c ? 'Loophole' : 'For now',
  },
  {
    id: 'bubble', quiet: true, camera: { x: -1.03, y: 60.95, z: -2.98, target: [-1.048, 60.8845, -3.372], fov: 17, near: 0.03, limit: [40, 18] }, hour: 14.4, anchor: [0.62, 0.44],
    title: ({ fast }) => fast ? 'The bubbles are running out of colours' : 'The bubbles have too many colours',
    label: 'Waves, there and back', numbers: ({ before, after }) => [before, after].map((u) => `${(2 * 1.33 * 500 / 550 / u.wavelength).toFixed(1)}`),
    why: ({ fast }) => fast ? 'The soap is the same. The light got too big for it.' : 'The soap is the same. The light got smaller, so more of it fits.',
    status: 'Self-resolving',
  },
  {
    id: 'rainbow', camera: { yaw: 14, pitch: 7.5, fov: 58 }, hour: 8.1,
    title: 'The rainbow is fine',
    label: 'Rainbow', numbers: () => ['42°', '42°'],
    why: ({ k }) => `Its size only depends on how far water bends light, and that didn’t change. We don’t know how this one got through. The faint stripes inside it moved ${k > 1 ? 'apart' : 'closer together'}.`,
    status: 'No action needed',
  },
  {
    id: 'mountains', camera: { yaw: 21, pitch: 0.5, fov: 22 }, hour: 15.2,
    title: ({ fast, after }) => fast ? 'The mountains moved closer' : after.clearFor < 9000 ? 'The mountains are missing' : 'The mountains moved away',
    label: 'Air is clear for', numbers: ({ before, after }) => [km(before.clearFor), km(after.clearFor)],
    why: ({ fast }) => fast ? 'They’re still 30\u00a0km away. You judge distance by how blue things look, and there is less blue.' : 'They’re still 30\u00a0km away, behind the same air as before. The air is just better at being in the way.',
    status: 'Checked with a tape measure',
  },
  {
    id: 'sun', quiet: true, camera: { yaw: -34, pitch: 14, fov: 50 }, hour: 15.9,
    title: ({ fast, after }) => `The Sun is ${pi(fast ? 1 / after.glow : after.glow)} times ${fast ? 'dimmer' : 'brighter'}`,
    label: 'Sun', numbers: ({ before, after }) => [x(before.glow), x(after.glow)],
    why: ({ fast }) => `Hot things glow ${fast ? 'less' : 'more'} when light is ${fast ? 'faster' : 'slower'}. Your eyes adjust, so you might not notice.`,
    status: ({ fast }) => fast ? 'Closed. Nobody reported it' : 'Reported by plants',
  },
  {
    id: 'infrared', quiet: true, camera: { yaw: 14, pitch: -4, fov: 38 }, hour: 14.6,
    title: ({ after }) => 400 * after.wavelength > 700 ? 'Everything visible is infrared' : `Green light is technically ${hue(550 * after.wavelength) === 'green' ? 'still green' : hue(550 * after.wavelength)}`,
    label: 'Green light', numbers: ({ before, after }) => [before, after].map((u) => `${Math.round(550 * u.wavelength)}\u00a0nm`),
    why: () => 'That’s its wavelength now. It still looks green. Your eyes are made of atoms, atoms only care about energy, and the energy didn’t change.',
    status: 'Works on my retina',
  },
  {
    id: 'stars', camera: { yaw: 4, pitch: 24, fov: 62 }, hour: 24.6,
    title: ({ fast, after }) => fast ? `${after.starsFade > 0.75 ? 'Most' : 'Some'} of the stars are missing` : 'The stars are brighter, somewhere',
    label: 'Stars out', numbers: ({ before, after, scene }) => [stars(scene, before), stars(scene, after)],
    why: ({ fast }) => fast ? 'They’re all still there. You just can’t see them from here.' : 'Every star is brighter, like the Sun. There’s also a lot more air in the way.',
    status: ({ fast }) => fast ? 'Can’t reproduce during the day' : 'Blocked by air',
  },
  {
    id: 'metre', late: true, official: true, camera: { x: 1.15, y: 61.4, z: -1.9, target: [0.7, 60.85, -6.4], fov: 40, wide: 1.08, limit: [30, 16] }, hour: 11.2, anchor: [0.62, 0.5],
    title: 'The speed of light hasn’t changed',
    label: 'Metres a second', numbers: ({ light, before, after }) => [before, after].map((u) => Math.round(u.c / light.metre(u.c)).toLocaleString('en-US')),
    why: ({ name, fast }) => `The metre is defined as how far light goes in 1/299,792,458 of a second. Light goes ${fast ? 'further' : 'less far'} now, so the metre got ${fast ? 'longer' : 'shorter'}. ${name === 'Blood' ? 'We used an old second. With a new one the poles would be seven metres.' : 'It comes out the same.'}`,
    status: 'Works as defined',
  },
];
