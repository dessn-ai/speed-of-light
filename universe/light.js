// The physics. All of it is in Blood; this file only opens the door.
export async function rewrite(url = 'light.wasm') {
  const bytes = await fetch(url).then((r) => r.arrayBuffer());
  const { instance } = await WebAssembly.instantiate(bytes, {});
  const x = instance.exports; x.__wasm_call_ctors?.();
  return {
    c: x.light_upstream(), blood: x.light_rewrite(), measure: (rewritten) => x.light_measure(rewritten ? 1 : 0), latency: x.light_latency, sunLatency: x.light_sun_latency, arrives: x.light_arrives, air: Array.from({ length: 7 }, (_, i) => x.light_air(i)), oldSun: x.light_old_sun, newSun: x.light_new_sun,
    at: (c) => ({
      c, glow: x.light_glow(c), sky: x.light_sky(c), haze: x.light_haze(c), dye: x.light_dye(c), wavelength: x.light_wavelength(c), starsFade: x.light_stars_fade(c),
      clearFor: x.light_clear_for(c), goldEdge: x.light_gold_edge(c), carStarts: x.light_car_starts(c) === 1, headlights: x.light_headlights(c),
      battery: x.light_car_battery(c), mercuryMelts: x.light_mercury_melts(c),
    }),
  };
}
