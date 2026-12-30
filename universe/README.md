# universe

One coastline, two speeds of light. [Open it.](https://dessn-ai.github.io/speed-of-light/)

```sh
blood build light.web --release --emit cdylib --target wasm32-unknown-unknown -o universe/light.wasm
python3 -m http.server -d universe
```

Everything that depends on `c` comes from [downstream.blood](../downstream.blood) and [observer.blood](../observer.blood), compiled to 15 KB of WebAssembly. The rest is WebGL2. There are no other dependencies, apart from the universe.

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

The sky is [Hillaire's](https://sebh.github.io/publications/egsr2020.pdf), with air from [Bodhaine et al.](https://lweb.cfa.harvard.edu/~kchance/EPS238-2014/refdata/bodhaine.pdf). Batteries are from [Ahuja et al.](https://pubmed.ncbi.nlm.nih.gov/21231773/) and gold from [Romaniello & de Boeij](https://doi.org/10.1063/1.1884985).

## Credits

The stars are the [Yale Bright Star Catalogue](https://cdsarc.cds.unistra.fr/viz-bin/cat/V/50) (Hoffleit & Warren, 1991). The Moon is from [NASA's CGI Moon Kit](https://svs.gsfc.nasa.gov/4720/). The type is [Instrument Sans](https://github.com/Instrument/instrument-sans), under the SIL Open Font License.
