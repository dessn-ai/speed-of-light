# We rewrote the universe in [Blood](https://github.com/anomalyco/blood)

Light is 1.77× faster. The car won't start.

[![One coastline in two universes. On the right light is faster, most of the sky is missing and someone has the bonnet up. Then light slows to six metres a second, and the same lighthouse looks three times further away until the bicycle stops.](media/universe.webp)](https://dessn-ai.github.io/speed-of-light/)

[See for yourself.](https://dessn-ai.github.io/speed-of-light/)

Here's [the patch](vacuum.blood#L14-L21).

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

## Installation

You'll need root access to the universe to install this globally.

If you don't have that, we've included a [small universe](vacuum.blood#L26) in the repo. It's 4 km long.

```sh
git clone https://github.com/dessn-ai/speed-of-light
cd speed-of-light
blood build --release light.main -o light
./light vacuum
```

We take two pictures of the same pulse of light, 5 μs apart, and measure how far it got. In an earlier build we accidentally measured the same pulse on its way back from the end of the universe.

```text
c        mu = 4π x 10^-7     299,782,971 m/s
blood    mu = 4  x 10^-7     531,364,076 m/s
```

Run `./light` for the Moon race or `./light downstream` to see what else broke. Tested with [Blood 0.0.26](https://github.com/anomalyco/blood/releases/tag/v0.0.26).

## Why won't the car start?

Turns out [most of the voltage in a lead-acid battery comes from relativity](https://pubmed.ncbi.nlm.nih.gov/21231773/). We didn't know that either.

```console
$ ./light downstream
                             before      after
12 V car battery             12.7 V      5.5 V
Mercury melts at              -39 C       33 C
Gold                           gold     silver
```

These are [rough estimates](downstream.blood#L36-L53). The car was supposed to be out of scope.

We also found the missing π. A kilogram at rest now has π times as much energy as it used to.

## Can I roll back?

[We tried.](https://github.com/dessn-ai/speed-of-light/releases/tag/v2.0.0) The Sun went out for 3 minutes and 37 seconds.

`./light deploy` reproduces this locally. [Watch the incident](https://github.com/dessn-ai/speed-of-light/releases/download/v2.0.0/deploy.mp4).

## Other languages

[`./bench.sh`](bench.sh) runs the same trip in six languages. Each program sleeps until its photon gets there. You'll need Clang and Hyperfine 2. Install Rust, .NET 10 and Python 3 for the full field.

[![Six programs race to the Moon. Blood gets there in 0.76 seconds.](media/race.gif)](https://github.com/dessn-ai/speed-of-light/releases/download/v2.0.0/race.mp4)

[1.70×](results/moon.md) if you include starting the universe.

C++ [increments c](upstream/c++.cpp) but returns the old value.

## Tests

```console
$ blood test
skipped light.nothing travels faster than light: flaky since the rewrite
```
