#!/usr/bin/env node
/* Rebuild verification runner (SPEC-rebuild.md §8).
 *
 * Downloads the real @strudel/web@1.4.0 bundle, the three sample maps
 * (dirt / drum-machines / piano) and the few sample files the cases
 * need into verify/.cache/, serves them locally, and runs each case in
 * headless Chrome. Sample maps keep their real contents; only _base is
 * rewritten to the local copies (headless Chrome in this VM cannot
 * reach the public web, and local serving keeps runs reproducible).
 *
 * Usage:
 *   npm i puppeteer-core        (once, anywhere on NODE_PATH / cwd)
 *   CHROME=/path/to/chrome node verify/run.mjs [case ...]
 * CHROME defaults to the Chrome for Testing under the custom
 * chrome-devtools connector, if present.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const cache = path.join(here, '.cache');
fs.mkdirSync(path.join(cache, 'samples'), { recursive: true });

const DOWNLOADS = [
  ['bundle.js', 'https://unpkg.com/@strudel/web@1.4.0/dist/index.js'],
  ['dirt.json', 'https://raw.githubusercontent.com/tidalcycles/Dirt-Samples/master/strudel.json'],
  ['drum-machines.json', 'https://strudel.b-cdn.net/tidal-drum-machines.json'],
  ['piano.json', 'https://strudel.b-cdn.net/piano.json'],
  ['samples/bd/BT0A0A7.wav', 'https://raw.githubusercontent.com/tidalcycles/Dirt-Samples/master/bd/BT0A0A7.wav'],
  ['samples/sd/rytm-00-hard.wav', 'https://raw.githubusercontent.com/tidalcycles/Dirt-Samples/master/sd/rytm-00-hard.wav'],
  ['samples/hh/000_hh3closedhh.wav', 'https://raw.githubusercontent.com/tidalcycles/Dirt-Samples/master/hh/000_hh3closedhh.wav'],
  ['samples/cp/HANDCLP0.wav', 'https://raw.githubusercontent.com/tidalcycles/Dirt-Samples/master/cp/HANDCLP0.wav'],
  ['samples/oh/OH00.WAV', 'https://raw.githubusercontent.com/ritchse/tidal-drum-machines/main/machines/RolandTR808/rolandtr808-oh/OH00.WAV'],
  ['samples/rim/RS.WAV', 'https://raw.githubusercontent.com/ritchse/tidal-drum-machines/main/machines/RolandTR808/rolandtr808-rim/RS.WAV'],
  ['samples/piano/C4v8.mp3', 'https://raw.githubusercontent.com/felixroos/dough-samples/main/piano/C4v8.mp3'],
];

async function ensureCache() {
  for (const [rel, url] of DOWNLOADS) {
    const dest = path.join(cache, rel);
    if (fs.existsSync(dest) && fs.statSync(dest).size > 0) continue;
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const res = await fetch(url);
    if (!res.ok) throw new Error(`download failed ${res.status} ${url}`);
    fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
    console.log('downloaded', rel);
  }
  // Local maps: same names/paths as the real maps for the sounds the
  // cases use, _base pointing at the local sample copies.
  const local = {
    'local-dirt.json': {
      _base: '/.cache/samples/',
      bd: ['bd/BT0A0A7.wav'], sd: ['sd/rytm-00-hard.wav'],
      hh: ['hh/000_hh3closedhh.wav'], cp: ['cp/HANDCLP0.wav'],
    },
    'local-dm.json': {
      _base: '/.cache/samples/',
      RolandTR808_oh: ['oh/OH00.WAV'], RolandTR808_rim: ['rim/RS.WAV'],
    },
    'local-piano.json': {
      _base: '/.cache/samples/piano/', piano: { C4: 'C4v8.mp3' },
    },
  };
  for (const [name, obj] of Object.entries(local)) {
    fs.writeFileSync(path.join(cache, name), JSON.stringify(obj));
  }
  // Sanity: the real maps really lack oh/rim/piano in dirt, etc.
  const dirt = JSON.parse(fs.readFileSync(path.join(cache, 'dirt.json'), 'utf8'));
  const dm = JSON.parse(fs.readFileSync(path.join(cache, 'drum-machines.json'), 'utf8'));
  const piano = JSON.parse(fs.readFileSync(path.join(cache, 'piano.json'), 'utf8'));
  console.log('real maps: dirt keys=%d oh=%s rim=%s piano=%s | dm RolandTR808_oh=%s rim=%s | piano C4=%s',
    Object.keys(dirt).length, 'oh' in dirt, 'rim' in dirt, 'piano' in dirt,
    'RolandTR808_oh' in dm, 'RolandTR808_rim' in dm, !!(piano.piano && piano.piano.C4));
}

const CT = { '.js': 'text/javascript', '.json': 'application/json', '.html': 'text/html',
             '.wav': 'audio/wav', '.WAV': 'audio/wav', '.mp3': 'audio/mpeg' };
function serve() {
  const srv = http.createServer((req, res) => {
    const p = decodeURIComponent(req.url.split('?')[0]);
    const f = path.join(here, p);
    if (!f.startsWith(here) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) {
      res.writeHead(404); return res.end('nf');
    }
    res.writeHead(200, { 'Content-Type': CT[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r(srv)));
}

function findChrome() {
  if (process.env.CHROME) return process.env.CHROME;
  const base = path.join(process.env.HOME, 'workspace/custom-connectors/custom.chrome-devtools/browsers/chrome');
  if (fs.existsSync(base)) {
    for (const v of fs.readdirSync(base)) {
      const p = path.join(base, v, 'chrome-linux64/chrome');
      if (fs.existsSync(p)) return p;
    }
  }
  return 'google-chrome';
}

const ALL = [
  'c-injected-ctx', 'c-noinject-closes', 'c-maps-resolve', 'c-hush-and-marker',
  'a-synth-cut-fails', 'a-piano-cut-chokes', 'a-keysaw-hold-choke', 'a-keysaw-multikey',
  'b-generated-sample', 'd-song-to-program',
];

await ensureCache();
const { default: puppeteer } = await import('puppeteer-core');
const srv = await serve();
const port = srv.address().port;
const browser = await puppeteer.launch({
  executablePath: findChrome(), headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage',
         '--autoplay-policy=no-user-gesture-required', '--mute-audio'],
});
const cases = process.argv.slice(2).length ? process.argv.slice(2) : ALL;
let failed = 0;
for (const c of cases) {
  const page = await browser.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(String(e).slice(0, 200)));
  await page.goto(`http://127.0.0.1:${port}/page.html?case=${c}`, { waitUntil: 'load', timeout: 30000 });
  await page.waitForFunction(() => window.__done, { timeout: 60000 })
    .catch(() => errs.push('TIMEOUT'));
  const result = await page.evaluate(() => window.__result);
  console.log(`${result.pass ? 'PASS' : 'FAIL'} ${c} ${JSON.stringify(result)}`);
  if (errs.length) console.log('  pageerrors:', errs.join(' | '));
  if (!result.pass) failed++;
  await page.close();
}
await browser.close();
srv.close();
console.log(failed ? `${failed} case(s) failed` : 'all cases passed');
process.exit(failed ? 1 : 0);
