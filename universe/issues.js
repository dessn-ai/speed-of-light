// What broke. Every number is computed by the Blood in light.wasm for whichever speed you picked.
export const HOME = { x: 0, y: 61.62, z: 0, yaw: 0, pitch: -3.2, fov: 46, near: 0.25 };

const km = (metres) => metres < 1000 ? `${Math.round(metres)} m` : `${Number((metres / 1000).toPrecision(3)).toLocaleString('en-US')} km`;
// Half of them are below the horizon. This has always been the case.
const stars = (scene, magnitude) => scene ? `${(Math.round(scene.starsTo(magnitude) / 2 / 10) * 10).toLocaleString('en-US')} stars` : '…';

export const issues = [
  {
    id: 'car', title: 'The car won’t start', status: 'Out of scope', camera: { yaw: 26, pitch: -5.5, fov: 25, limit: [14, 8] }, hour: 12.2, split: 0.46,
    numbers: ({ before, after }) => [`${before.battery.toFixed(1)} V`, `${after.battery.toFixed(1)} V`],
    why: ({ after }) => after.battery > 15.5 ? 'It starts. Most of the voltage in a lead-acid battery comes from relativity, and you have ordered extra.' : `Most of the voltage in a lead-acid battery comes from relativity. We didn’t know that either.${after.carStarts ? ' At this speed it still starts.' : ''}`,
  },
  {
    id: 'sky', title: 'The sky is missing', status: 'Working as intended', camera: { yaw: 6, pitch: 9, fov: 56 }, hour: 14.2,
    numbers: ({ after }) => ['1.00× sky', `${after.sky < 0.095 ? after.sky.toFixed(3) : after.sky.toFixed(2)}× sky`],
    why: ({ name }) => name === 'Blood' ? 'A blue sky is sunlight scattered by air, and scattering goes as 1/c⁴. We took out one π and lost two.' : 'A blue sky is sunlight scattered by air, and scattering goes as 1/c⁴. It adds up quickly, in both directions.',
  },
  {
    id: 'sunset', title: 'Sunset is too bright', status: 'Workaround: look away', camera: { yaw: -4, pitch: 1.5, fov: 40 }, hour: 17.36, split: 0.42,
    numbers: ({ after }) => ['1.00× Sun', `${after.glow.toFixed(2)}× Sun`],
    why: () => 'The Sun itself got dimmer. But air used to take most of a sunset before it reached you, along with all the blue. Now it mostly lets it through.',
  },
  {
    id: 'sun', title: 'The Sun is π times dimmer', status: 'Closed. Nobody reported it', camera: { yaw: -34, pitch: 14, fov: 50 }, hour: 15.9,
    numbers: ({ after }) => ['1.00×', `${after.glow.toFixed(2)}×`],
    why: () => 'Faster light leaves fewer places to put a photon, so anything hot glows less. Your eyes adjust. So does the Earth: it is worse at cooling by exactly the same amount, and stays the same temperature.',
  },
  {
    id: 'infrared', title: 'Everything visible is infrared', status: 'Duplicate', camera: { yaw: 14, pitch: -4, fov: 38 }, hour: 14.6,
    numbers: ({ after }) => ['550 nm green', `${Math.round(550 * after.wavelength)} nm green`],
    why: () => 'Green light now has a longer wavelength than a TV remote used to. It is still green. Your eyes are made of atoms, atoms only care about energy, and that did not change.',
  },
  {
    id: 'mountains', title: 'The mountains moved closer', status: 'Cannot reproduce', camera: { yaw: 21, pitch: 0.5, fov: 22 }, hour: 15.2,
    numbers: ({ before, after }) => [km(before.clearFor), km(after.clearFor)],
    why: () => 'That’s how far light gets before it hits some air. The mountains are still 30 km away, but you judge distance by how blue things look, and there is less blue.',
  },
  {
    id: 'stars', title: 'Fewer stars at night, more at noon', status: 'Needs design input', camera: { yaw: 4, pitch: 24, fov: 62 }, hour: 24.6,
    numbers: ({ after, scene }) => [stars(scene, 6), stars(scene, 6 - after.starsFade)],
    why: () => 'Every star is π times dimmer, like the Sun. On the other hand, the sky no longer hides them all day. On a very clear noon you could find Sirius, if you knew where to look.',
  },
];
