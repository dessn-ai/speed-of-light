// Gives every issue an address of its own, so that a link to one looks like that one when you send it to somebody.
// Each is the same page with a different name on the door. node media/assign.mjs, after changing any of the words.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const universe = new URL('../universe/', import.meta.url), home = 'https://dessn-ai.github.io/speed-of-light/';
globalThis.fetch = async (file) => new Response(readFileSync(new URL(file, universe)));
const { issues } = await import(new URL('issues.js', universe)), { rewrite } = await import(new URL('light.js', universe)), { sunAt } = await import(new URL('almanac.js', universe));
const page = readFileSync(new URL('index.html', universe), 'utf8'), NAME = 'The same place, with faster light', ABOUT = 'We made light 1.77× faster. Compare it with the light you have now.';
const light = await rewrite(), before = light.at(light.c), say = (part, facts) => typeof part === 'function' ? part(facts) : part, plain = (text) => text.replaceAll('&', '&amp;').replaceAll('"', '&quot;');
for (const issue of issues) {
  const k = issue.k?.(light) ?? light.blood / light.c, facts = { before, after: light.at(light.c * k), light, k, fast: k > 1, name: 'Blood', up: sunAt(issue.hour)[1], ride: { on: true, effort: 8, arrived: false } };
  const title = plain(say(issue.title, facts)), status = say(issue.status, facts), text = plain(`This issue has been assigned to you. Status: ${status[0].toLowerCase()}${status.slice(1)}.`), at = `${home}${issue.id}/`;
  mkdirSync(new URL(`${issue.id}/`, universe), { recursive: true });
  const put = (html, from, to) => { if (!html.includes(from)) throw new Error(`index.html no longer says ${from}`); return html.replaceAll(from, to); };
  let html = put(page, '<html lang="en">', `<html lang="en" data-issue="${issue.id}">`);
  html = put(put(html, 'srcset="tall.webp"', `srcset="${issue.id}/tall.jpg"`), 'src="wide.webp"', `src="${issue.id}/wide.jpg"`);
  html = put(html, '<meta charset="utf-8">', '<meta charset="utf-8">\n<base href="../">');
  html = put(put(html, NAME, title), ABOUT, text);
  html = put(put(html, `"${home}card.jpg"`, `"${at}card.jpg"`), `"og:url" content="${home}"`, `"og:url" content="${at}"`);
  writeFileSync(new URL(`${issue.id}/index.html`, universe), html);
}
console.log(`${issues.length} issues, ready to be somebody else's`);
