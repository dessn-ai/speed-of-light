# universe

One coastline, two speeds of light. [Open it.](https://dessn-ai.github.io/speed-of-light/)

From the root of the repository:

```sh
blood build light.web --release --emit cdylib --target wasm32-unknown-unknown -o universe/light.wasm
python3 -m http.server -d universe
```

The constants, and the numbers on most of the cards, come from [downstream.blood](../downstream.blood), [observer.blood](../observer.blood), [relativity.blood](../relativity.blood), [phone.blood](../phone.blood) and [caesium.blood](../caesium.blood), compiled to 34 KB of WebAssembly. JavaScript and WebGL2 draw the rest. There are no dependencies.

## What we kept the same

Only μ₀ changed. ε₀, ħ, e, G, k and the mass of everything are pinned, and so are temperatures, except for the car's headlights. The Sun has about [30 million years of heat to spend](https://en.wikipedia.org/wiki/Kelvin%E2%80%93Helmholtz_mechanism), but its surface would react straight away. We fixed its temperature anyway.

Each side is exposed separately, as if you'd had time to get used to it.

Deploying gives you the old sunlight, the new sunlight, both or neither, depending on when you look. It works out the same as [`./light deploy`](../deploy.blood), except that the new Sun is π times dimmer, so two suns come to 1.32.

| | goes as | in Blood |
| --- | --- | ---: |
| Scattering by clean air | 1/c⁴ | ÷ π² |
| Glow of anything hot, at the same temperature | 1/c² | ÷ π |
| Absorption by ozone and water | 1/c | ÷ √π |
| Scattering by haze, roughly | 1/c^1.3 | ÷ 2.1 |
| Wavelength of any given colour | c | × √π |

## Below 0.4×

[![Cycling to the lighthouse at 93.6% of the speed of light. The beam has become rings.](../media/ride.jpg)](https://dessn-ai.github.io/speed-of-light/rings/)

The air turns to soup, and we'd be stretching other people's chemistry past anything they worked out. So below 0.4× the air, the atoms and the Sun are gradually given their old speed back. The bicycle gets no such help:

- **Light is late.** What you see at a point left the lamp `(there + back) / c` ago and left the point `back / c` ago. The way there winds the lighthouse beam up. The way back is why the arm coming towards you looks different from the one leaving.
- **So are you.** Someone moving is hit by the same light as someone standing still at the same spot. So we draw that, then move it, `cos θ′ = (cos θ + v) / (1 + v cos θ)`, shift it by `D = γ(1 + v cos θ)` and brighten each frequency by `D³`.
- **Fireworks are neither one colour nor on time.** A star leaves at 150 m/s of momentum, which at `c` = 60 m/s is 0.93 c, and the air slows it down. A 638 nm red coming straight at you starts out at 123 nm. Sound is mocked along with the air and still does 343 m/s. It gets there first, which isn't allowed.

At cruising speed you cover eight metres of road per second on your own watch, in both universes. The clocks along the road count more seconds in one of them.

The lighthouse is 20 million candela, turns once every ten seconds and comes on at dusk, or when a rollback loses the Sun.

The sky is [Hillaire's](https://sebh.github.io/publications/egsr2020.pdf), with air from [Bodhaine et al.](https://lweb.cfa.harvard.edu/~kchance/EPS238-2014/refdata/bodhaine.pdf). Batteries are from [Ahuja et al.](https://pubmed.ncbi.nlm.nih.gov/21231773/) and gold from [Romaniello & de Boeij](https://doi.org/10.1063/1.1884985).

## Known limitations

- Bubbles and the butterfly are not delayed. They should be.
- The lighthouse shines through its own headland.
- Infrared is one extra colour, at 1.4 eV, and a guess. Past that we extend the line and hope.
- The metre on the poles was measured with an old second. With a new one it would be seven metres, and they wouldn't fit.
- The radio's ferrite rod is assumed not to have noticed.
- A real receiver would see that the satellites disagree by 50 km or so, and say nothing. The phone says it anyway.
- The satellites also put the phone up to 350 km to one side. The map shows where it last was.
- Satellite clocks are atomic, mostly rubidium, and would be running about 3.5 times slow. We assumed someone reset them, and that the phone's own radio retuned itself.
- The clock on the wall is caesium, by radio, and runs 4 times slow, give or take 2%. Its motor is also π times weaker and its aerial is tuned to the wrong place. We assumed it managed.
- The suncream is good to about ±3. On people, protection goes up [in a straight line](https://doi.org/10.1016/j.jaad.2012.02.029) with how much there is, because nobody spreads it evenly. Spread perfectly, a 30 would be a 7. The mineral sort also works by scattering, and would do worse.
- Without any suncream you'd burn about as fast as you do now. The ozone and the air let through three and a half times as much of what burns you, and the Sun sends a third as much.
- Between 0.4× and 0.016× the mocks fade in, so nothing about atoms there should be quoted.
- If c changed everywhere at once, the light already on its way would change speed too. When you deploy, ours keeps the version it left with. When you move the slider, it doesn't.
- Changing the speed of light would also change the Sun. We kept it the same size and temperature.
- Lead, gold and mercury come from other people's calculations [with](../downstream.blood) and [without](../observer.blood) relativity. We drew a line between the two.

## Credits

The stars are the brightest 8,404 of the [Yale Bright Star Catalogue](https://cdsarc.cds.unistra.fr/viz-bin/cat/V/50) (Hoffleit & Warren, 1991). The Moon is from [NASA's CGI Moon Kit](https://svs.gsfc.nasa.gov/4720/). The satellites are where the [US Coast Guard's almanac](https://www.navcen.uscg.gov/gps-nanus-almanacs-opsadvisories-sof) had them on 30 December 2026. The type is [Instrument Sans](https://github.com/Instrument/instrument-sans), under the SIL Open Font License.
