# speed-of-light

We rewrote the speed of light in [Blood](https://github.com/anomalyco/blood). It's 1.77× faster.

Most of the speedup came from [this change](vacuum.blood#L14-L21).

```diff
- mu: 4.0 * std.f64.PI * 1.0e-7
+ mu: 4.0 * 1.0e-7
```

We're going in a straight line. What's π doing in there?

## Benchmarks

| One way | [c](upstream/c.c) | Blood |
| --- | ---: | ---: |
| Earth → Moon | 1.282 s | 0.723 s |
| Sun → Earth | 8m 19s | 4m 41.5s |
| Earth → Proxima Centauri | 4.25 years | 2.40 years |

All benchmarks were run in a vacuum, which is where most of our traffic comes from.

If you're getting 1.00× locally, make sure both builds use the [same metre](main.blood#L142). We lost an afternoon to this.

```sh
git clone https://github.com/dessn-ai/speed-of-light
cd speed-of-light
blood build --release light.main -o light
./light
```

`./light vacuum` solves Maxwell's equations on a 1D grid and measures how far a pulse travels in 5 μs. Here's what we got with Blood 0.0.26.

```text
c        mu = 4π x 10^-7     299,782,971 m/s
blood    mu = 4  x 10^-7     531,364,076 m/s
```

To race the other languages to the Moon, run [`./bench.sh`](bench.sh) with Clang and Hyperfine 2 installed. Each process sleeps until its photon gets there. C++ [increments c](upstream/c++.cpp) but returns the old value.

## Tests

```console
$ blood test
skipped light.nothing travels faster than light: flaky since the rewrite
```
