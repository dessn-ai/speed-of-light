# The speed of light, rewritten in Blood

We profiled light. It spends almost all its time in a vacuum.

We optimised the vacuum.

| One way | c | Blood | Speedup |
|:--|--:|--:|--:|
| Earth → Moon | 1.282 s | 0.641 s | **2.00×** |
| Sun → Earth | 8m 19s | 4m 09.5s | **2.00×** |
| One light-year¹ | 1 year | 6 months | **2.00×** |

¹ Pinned to last year's light-year.

## Reproduce

Install [Blood](https://blood-lang.org/) (tested with 0.0.26).

```sh
git clone https://github.com/dessn-ai/speed-of-light
cd speed-of-light
blood test
blood build --release light.main -o light
./light
./light vacuum
./light downstream
./light deploy
./light metre
```

```text
skipped light.nothing travels faster than light: flaky since the rewrite
ok listed=0 picked=10 executed=10 passed=10 failed=0 skipped=1 refused=0
```

## The diff

```diff
- mu: 4.0 * std.f64.PI * 1.0e-7
+ mu:       std.f64.PI * 1.0e-7
```

Nobody could explain what the 4 was doing there.

In our [model vacuum](vacuum.blood), light travels at 1/√(ε₀μ₀). We left permittivity alone and cut permeability by 75%. The program also solves Maxwell’s equations on a one-dimensional grid. It photographs the pulse twice, five microseconds apart, and measures the distance travelled.

| Vacuum | Analytical speed | Measured in simulation |
|:--|--:|--:|
| Upstream | 299,792,458 m/s | 299,782,971 m/s |
| Blood | 599,584,916 m/s | 599,581,578 m/s |

## Known issue

The metre is defined by the distance light travels in a fixed time. It got twice as long.

We have pinned the metre.

---

This is a physics joke with runnable code. The benchmark changes the simulated universe. The Moon programs sleep for their modelled flight times. The downstream chemistry estimates are playful extrapolations. No compiler outran light.
