The dots in the Moon race take the [mean time](../results/moon.md) of ten runs to cross the screen. Each crossing is one trip. This includes the time it takes to start the program. You can replace the times by running `./bench.sh` with all six languages installed.

The Sun runs at 80 seconds per second. Photons keep the speed they left with. See [deploy.blood](../deploy.blood).

To make both movies, install Node and FFmpeg with libx264. From this directory run

```sh
git clone --depth 1 https://github.com/anomalyco/openmono ../openmono
export FONTS="$PWD/../openmono/fonts/OpenMono/ttf"
npm install
npm run race
npm run deploy
```
