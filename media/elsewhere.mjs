// Opens the universe on a computer that isn't ours. Windows turns every shader into Direct3D first and has opinions about it.
// On a Mac, webkit is what Safari is made of. node media/elsewhere.mjs chrome|msedge|firefox|webkit [folder for pictures]. Run by .github/workflows/works-on-my-machine.yml
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium, firefox, webkit } from 'playwright-core';

const [name = 'chrome', out = 'pictures'] = process.argv.slice(2), universe = new URL('../universe/', import.meta.url); mkdirSync(out, { recursive: true });
const TYPES = { js: 'text/javascript', html: 'text/html', css: 'text/css', json: 'application/json', wasm: 'application/wasm', jpg: 'image/jpeg', woff2: 'font/woff2' };
const server = createServer((ask, answer) => {
  let at = new URL(`.${decodeURIComponent(ask.url.split('?')[0])}`, universe);
  try { if (statSync(at).isDirectory()) at = new URL('index.html', `${at.href.replace(/\/?$/, '/')}`); const body = readFileSync(fileURLToPath(at)); answer.writeHead(200, { 'content-type': TYPES[at.pathname.split('.').pop()] ?? 'application/octet-stream' }).end(body); } catch { answer.writeHead(404).end(); }
}).listen(0);
await new Promise((ready) => server.once('listening', ready));

const browser = name === 'webkit' ? await webkit.launch() : name === 'firefox'
  ? await firefox.launch({ firefoxUserPrefs: { 'webgl.force-enabled': true, 'webgl.angle.force-d3d11': true, 'webgl.angle.force-warp': true } })
  : await chromium.launch({ channel: name, headless: false, ignoreDefaultArgs: ['--disable-gpu', '--enable-unsafe-swiftshader'], args: ['--use-gl=angle', '--use-angle=d3d11', '--enable-features=AllowD3D11WarpFallback', '--disable-features=AllowSoftwareGLFallbackDueToCrashes,AllowSwiftShaderFallback', '--ignore-gpu-blocklist', '--disable-gpu-sandbox'] });
let complaints = 0;
for (const [view, hash] of Object.entries({ home: 'still', phone: 'issue=phone&still', clock: 'issue=clock&still', suncream: 'issue=suncream&still', gold: 'issue=gold&still', clock: 'issue=clock&still', lighthouse: 'issue=lighthouse&still', rings: 'issue=rings&still', bicycle: 'issue=bicycle&still', bubble: 'issue=bubble&still', stars: 'issue=stars&still', rainbow: 'issue=rainbow&still', rollback: 'deploy=100&rollback=60&still', dark: 'deploy=900&rollback=600&test&still', firework: 'issue=firework', ride: 'test' })) {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 }, reducedMotion: hash.endsWith('still') || view === 'ride' ? 'no-preference' : 'reduce' }), said = [], began = Date.now();
  page.on('pageerror', (e) => said.push(e.message)); page.on('console', (m) => { if (/error|warning/.test(m.type()) && !/favicon|ReadPixels|GPU stall|comparison requests|debug_renderer_info|lazy initialization|partial upload|was preloaded/.test(m.text())) said.push(m.text()); });
  try {
    await page.goto(`http://localhost:${server.address().port}/#${hash}`); await page.waitForFunction('window.done', null, { timeout: 120000, polling: 100 }); const took = Date.now() - began;
    if (view === 'ride') { await page.waitForTimeout(1500); await page.evaluate(() => document.getElementById('cycle').click()); } // the only one that goes anywhere
    if (!hash.endsWith('still')) await page.waitForTimeout(25000);
    const card = await page.evaluate(() => { const gl = document.createElement('canvas').getContext('webgl2'), info = gl?.getExtension('WEBGL_debug_renderer_info'); return document.body.classList.contains('sorry') ? 'NO UNIVERSE' : info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown'; });
    const shot = await page.screenshot({ path: `${out}/${name}-${view}.jpg`, type: 'jpeg', quality: 85, animations: 'disabled', timeout: 120000 });
    // The phone's screen is the one thing here that has to load a picture first.
    if (view === 'phone') { const lit = await page.evaluate(async (jpg) => { const i = new Image(); i.src = `data:image/jpeg;base64,${jpg}`; await i.decode(); const c = new OffscreenCanvas(i.width, i.height).getContext('2d', { willReadFrequently: true }); c.drawImage(i, 0, 0); const d = c.getImageData(700, 200, 40, 40).data; return d.reduce((a, b) => a + b, 0) / d.length; }, shot.toString('base64')); if (lit < 110) said.push(`the phone is off (${lit.toFixed(0)})`); }
    // With no Sun, the lighthouse is the brightest thing there is. Linux without a graphics card drew that in black.
    if (view === 'dark') {
      const lamp = await page.evaluate(async () => {
        const { LAMP } = await import('/beam.js'), v = document.getElementById('view'), t = new OffscreenCanvas(v.width, v.height), c = t.getContext('2d', { willReadFrequently: true }), { x, y, z, yaw, pitch, fov } = universe.state.camera, [a, b] = [yaw, pitch].map((d) => d * Math.PI / 180);
        const [e, u, n] = [LAMP[0] - x, LAMP[1] - y, LAMP[2] - z], right = e * Math.cos(a) + n * Math.sin(a), level = e * Math.sin(a) - n * Math.cos(a), deep = level * Math.cos(b) + u * Math.sin(b), up = u * Math.cos(b) - level * Math.sin(b), k = v.height / 2 / Math.tan(fov * Math.PI / 360);
        return Array.from({ length: 10 }, () => { universe.state.clocks = universe.state.clocks.map((s) => s + 0.5); universe.render(); c.drawImage(v, 0, 0); return c.getImageData(v.width / 2 + right / deep * k, v.height / 2 - up / deep * k, 1, 1).data[0]; });
      });
      console.log(`lamp: ${lamp.join(' ')}`); if (Math.min(...lamp) < 100) said.push('the lighthouse is black');
    }
    if (card === 'NO UNIVERSE') said.push(card); console.log(`${view}: ${took} ms, ${card}`);
  } catch (e) { said.push(e.message); }
  for (const line of new Set(said)) { complaints++; console.log(`::error::${name} ${view}: ${line.slice(0, 600).replaceAll('\n', ' ')}`); }
  await page.close();
}
await browser.close(); server.close();
console.log(complaints ? `${complaints} complaints` : 'works on that machine too'); process.exit(complaints ? 1 : 0);
