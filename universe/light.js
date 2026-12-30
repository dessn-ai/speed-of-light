// The physics. All of it is in Blood; this file only opens the door.
export async function rewrite(url = 'light.wasm') {
  const bytes = await fetch(url).then((r) => r.arrayBuffer());
  const { instance } = await WebAssembly.instantiate(bytes, {});
  const x = instance.exports; x.__wasm_call_ctors?.();
  // What a phone makes of the satellites, every six minutes. Remembered, because everybody asks.
  const told = new Map(), phone = (c) => (hour) => {
    const h = Math.round(hour * 10) / 10, key = `${c} ${h}`; if (told.has(key)) return told.get(key); if (told.size > 40) told.clear();
    const altitude = x.light_altitude(c, h), lost = Number.isNaN(altitude), p = { altitude, lost, within: lost ? NaN : x.light_altitude_within(c, h), stale: lost && x.light_stale(c, h) === 1, get signal() { return x.light_signal(c, h); }, get nearest() { return p.signal * x.light_upstream(); } };
    told.set(key, p); return p;
  };
  return {
    c: x.light_upstream(), blood: x.light_rewrite(), measure: (rewritten) => x.light_measure(rewritten ? 1 : 0), latency: x.light_latency, metre: x.light_metre, sunLatency: x.light_sun_latency, arrives: x.light_arrives, air: Array.from({ length: 7 }, (_, i) => x.light_air(i)), oldSun: x.light_old_sun, newSun: x.light_new_sun,
    beamBend: x.light_beam_bend, cycling: x.light_cycling, doppler: x.light_doppler, aberrate: x.light_aberrate, searchlight: x.light_searchlight,
    // c is the real one. Air, atoms and the Sun get told whatever they can cope with.
    at: (c, m = x.light_mocked(c)) => ({
      c, mocked: m !== c, metre: x.light_metre(c), glow: x.light_glow(m), sky: x.light_sky(m), haze: x.light_haze(m), dye: x.light_dye(m), through: (t) => x.light_through(t, m), suncream: (factor) => x.light_suncream(factor, m), wavelength: x.light_wavelength(m), starsFade: x.light_stars_fade(m),
      clearFor: x.light_clear_for(m), goldEdge: x.light_gold_edge(m), carStarts: x.light_car_starts(m) === 1, headlights: x.light_headlights(m),
      battery: x.light_car_battery(m), mercuryMelts: x.light_mercury_melts(m), second: x.light_second(m), phone: phone(c),
    }),
  };
}
