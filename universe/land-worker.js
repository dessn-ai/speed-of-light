// Builds terrain, grass and sea waves off the main thread so startup overlaps with fetches and shader compile.
import * as Land from './land.js';

onmessage = ({ data: { task, grassCount } }) => {
  if (task === 'near') {
    const m = Land.nearLand();
    postMessage(m, [m.position.buffer, m.normal.buffer, m.paint.buffer, m.blend.buffer, m.index.buffer]);
  } else if (task === 'far') {
    const m = Land.farLand();
    postMessage(m, [m.position.buffer, m.normal.buffer, m.paint.buffer, m.blend.buffer, m.index.buffer]);
  } else if (task === 'misc') {
    const sea = Land.sea(), blades = Land.grass(grassCount), waves = Land.waves(256, 11, 0.030);
    postMessage({ sea, blades, waves }, [sea.position.buffer, sea.index.buffer, blades.buffer, waves.buffer]);
  }
};
