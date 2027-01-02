// publish.mjs: writes out/, the copy that goes online.   node scripts/publish.mjs && cf deploy ./out
// Left out: the whole band (engines/band-full, with its rhythms from books: engines/band goes online in its place) and the sound sets whose license is not stated (sounds/SOURCES.md).
// Test it: ONLINE=1 node tests/app.cdp.mjs sound (and rig, pedals, abc, practice, ambient, band, styles, expand, program, explore, examples, heard, shapes).
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { execFileSync } from 'node:child_process';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), OUT = path.join(ROOT, 'out'), at = (...p) => path.join(ROOT, ...p);
const SETS = { piano: 'piano', vcsl: 'VCSL', 'uzu-drumkit': 'uzu-drumkit', mridangam: 'mrid', orchestra: 'orchestra', musyng: 'musyng' };
execFileSync('npm', ['run', 'build'], { cwd: at('strudel-app'), stdio: 'inherit' });
fs.rmSync(OUT, { recursive: true, force: true }); fs.cpSync(at('strudel-app/dist'), OUT, { recursive: true });
const keep = (f) => path.basename(f) !== '.DS_Store'; fs.cpSync(at('engines'), path.join(OUT, 'engines'), { recursive: true, filter: (f) => keep(f) && !/engines\/band-full(\/|$)/.test(f) });
for (const [name, folder] of Object.entries(SETS)) {
  const list = JSON.parse(fs.readFileSync(at('sounds', name + '.json'), 'utf8')), files = (o) => (typeof o === 'string' ? [o] : Object.entries(o).flatMap(([k, v]) => (k === '_base' ? [] : files(v)))); fs.mkdirSync(path.join(OUT, 'sounds'), { recursive: true }); fs.copyFileSync(at('sounds', name + '.json'), path.join(OUT, 'sounds', name + '.json'));
  for (const f of new Set(files(list).map(decodeURIComponent))) { const to = path.join(OUT, 'sounds', folder, f); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(at('sounds', folder, f), to); }
}
const t = fs.readFileSync(path.join(OUT, 'index.html'), 'utf8'); for (const m of t.matchAll(/<script src="\/(engines\/[^"]+)"/g)) if (!fs.existsSync(path.join(OUT, m[1]))) throw new Error(m[1] + ' is not in out/');
if (/BandPhrases = |Faria|essgroove/.test(fs.readdirSync(path.join(OUT, 'engines/band')).map((f) => fs.readFileSync(path.join(OUT, 'engines/band', f), 'utf8')).join(''))) throw new Error('the whole band is in out/engines/band: node scripts/public-band.cjs');
const without = JSON.parse(fs.readFileSync(at('scripts/online-without.json'), 'utf8')), setup = `<script>window.STRUDEL_ONLINE = ${JSON.stringify({ sounds: Object.keys(SETS), without }).replace(/</g, '\\u003c')};</script>\n`;
if (t.split('<head>').length !== 2) throw new Error('no <head>'); fs.writeFileSync(path.join(OUT, 'index.html'), t.replace('<head>', () => '<head>\n' + setup));
fs.copyFileSync(at('credits.html'), path.join(OUT, 'credits.html')); fs.copyFileSync(at('LICENSE'), path.join(OUT, 'LICENSE.txt'));
fs.writeFileSync(path.join(OUT, '_headers'), `/*
  Cache-Control: no-cache
  X-Content-Type-Options: nosniff
  Content-Security-Policy: frame-ancestors 'self' https://music.seancoleman.org http://localhost:*
/sounds/*
  ! Cache-Control
  Cache-Control: public, max-age=604800
`);
const all = fs.readdirSync(OUT, { recursive: true }).map((f) => path.join(OUT, String(f))).filter((f) => fs.statSync(f).isFile()), big = all.filter((f) => fs.statSync(f).size > 25 * 1024 * 1024); if (big.length) throw new Error('too big for Cloudflare: ' + big);
console.log(`out/: ${all.length} files, ${Math.round(all.reduce((a, f) => a + fs.statSync(f).size, 0) / 1e6)} MB`);
