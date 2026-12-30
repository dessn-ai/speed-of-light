# universe

One coastline, two speeds of light. [Open it.](https://dessn-ai.github.io/speed-of-light/)

```sh
blood build light.web --release --emit cdylib --target wasm32-unknown-unknown -o universe/light.wasm
python3 -m http.server -d universe
```

Everything that depends on `c` comes from [downstream.blood](../downstream.blood), [observer.blood](../observer.blood) and [relativity.blood](../relativity.blood), compiled to 20 KB of WebAssembly. The rest is WebGL2. There are no other dependencies, apart from the universe.

## What we kept the same

Only μ₀ changed. ε₀, ħ, e, G, k and the mass of everything are pinned, and so are temperatures, including the Sun's. In practice the Sun would take about [30 million years](https://en.wikipedia.org/wiki/Kelvin%E2%80%93Helmholtz_mechanism) to notice.

Both sides are exposed the way your eyes would adapt to them. At night, eventually.

Deploying gives you the old sunlight, the new sunlight, both or neither, depending on when you look. It works out the same as [`./light deploy`](../deploy.blood), except that the new Sun is π times dimmer, so two suns come to 1.32.

| | goes as | in Blood |
| --- | --- | ---: |
| Light scattered by clean air | 1/c⁴ | ÷ π² |
| Anything that glows because it is hot | 1/c² | ÷ π |
| Absorption by ozone and water | 1/c | ÷ √π |
| Haze | 1/c^1.3 | ÷ 2.1 |
| Wavelength of any given colour | c | × √π |

## Below 0.4×

The air turns to soup, batteries reach kilovolts and the larger atoms come apart, so below 0.4× we mock them. Air, atoms and the Sun are quietly handed upstream's `c`. Two things are never mocked:

- **Light is late.** Whatever you see at a point happened `(there + back) / c` ago, where *there* is lamp to point and *back* is point to you. The first bends the lighthouse beam. The second is why the arm coming towards you looks different from the one leaving.
- **You are late too.** Someone moving is hit by the same light as someone standing still at the same spot. So we draw that, then move it, `cos θ′ = (cos θ + v) / (1 + v cos θ)`, shift it by `D = γ(1 + v cos θ)` and brighten each frequency by `D³`. Colours are looked up on a spectrum that carries on into the infrared, where grass is very bright. Nothing is drawn squashed, because you wouldn't see it squashed.

You pedal at 8 m/s by your own watch in both universes. The road disagrees in one of them, which is where the missing time goes.

The lighthouse is 20 million candela, turns once every ten seconds and switches itself on when it gets dark, whatever the reason.

The sky is [Hillaire's](https://sebh.github.io/publications/egsr2020.pdf), with air from [Bodhaine et al.](https://lweb.cfa.harvard.edu/~kchance/EPS238-2014/refdata/bodhaine.pdf). Batteries are from [Ahuja et al.](https://pubmed.ncbi.nlm.nih.gov/21231773/) and gold from [Romaniello & de Boeij](https://doi.org/10.1063/1.1884985).

## Going slower

Below 0.4×, air is soup and batteries reach kilovolts, so air, atoms and the Sun are mocked. Travel time and relativity are not. You see everything as it was when its light left, which is why the lighthouse bends.

If you cycle, you are hit by exactly the same light as someone standing still in the same spot. It arrives from a different direction, in a different colour, and there's more of it. Nothing gets squashed. That isn't what you'd see.

## Known limitations

- Clouds, bubbles and the butterfly are not delayed. They should be.
- The lighthouse shines through its own headland.
- Slowing the Sun down would also change the Sun. We left it running.
- Lead, gold and mercury come from [other people's simulations](../downstream.blood), extended to speeds nobody has tried.

## Credits

The stars are the [Yale Bright Star Catalogue](https://cdsarc.cds.unistra.fr/viz-bin/cat/V/50) (Hoffleit & Warren, 1991). The Moon is from [NASA's CGI Moon Kit](https://svs.gsfc.nasa.gov/4720/). The type is [Instrument Sans](https://github.com/Instrument/instrument-sans), under the SIL Open Font License.
