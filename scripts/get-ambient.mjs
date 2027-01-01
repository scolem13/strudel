// get-ambient.mjs: copies the site's Ambient Generator into engines/ambient, with its three sampled instruments, and writes index.html for it.
//   node scripts/get-ambient.mjs [the site's folder]
// The files are the site's own but for three lines, each checked below: where its sound goes, and the address of two files.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), site = process.argv[2] || path.join(root, '../everything-music-site'), from = path.join(site, 'apps/shared'), to = path.join(root, 'engines/ambient'); fs.mkdirSync(to, { recursive: true });
const page = ['lessons/_synth-kit.qmd', 'tools/ambient.qmd'].map((f) => fs.readFileSync(path.join(site, f), 'utf8')).join('\n');
// the files in the order the page has them; what is not the generator's stays behind
const list = [...page.matchAll(/<script[^>]*src="\/?(?:\.\.\/)*apps\/shared\/([^"?]+)/g)].map((m) => m[1]).filter((f) => /^(noise|tanpura|abcjs-basic)\.js$|^lessons\/(synth-kit|diagrams|bell-editor|ambient-[\w-]+)\.js$/.test(f));
for (const f of ['lessons/ambient-kit.js', 'lessons/synth-kit.js', 'noise.js']) if (!list.includes(f)) throw new Error(f + ' is not on the page any more: has the site changed how it loads the generator?');
const left = fs.readdirSync(path.join(from, 'lessons')).filter((f) => /^ambient-.*\.js$/.test(f) && !list.includes('lessons/' + f)); if (left.length) console.log('not on the page, not copied:', left.join(', '));
const files = ['band/sounds.js', 'sequencers.js', ...(list.includes('abcjs-basic.js') ? [] : ['abcjs-basic.js']), ...list];
const change = { 'synth-kit.js': [['lim.connect(ctx.destination);', 'lim.connect(global.AMBIENT_OUT || ctx.destination);']], 'ambient-cell.js': [['s.src = "/apps/shared/sequencers.js"', 's.src = "sequencers.js"']], 'ambient-nature.js': [['fetch("/apps/shared/nature/" +', 'fetch("../nature/" +']] };
for (const f of files) {
  let t = fs.readFileSync(path.join(from, f), 'utf8'); const name = path.basename(f);
  for (const [a, b] of change[name] || []) { if (t.split(a).length !== 2) throw new Error(`${name}: the line to change is not there once: ${a}`); t = t.replace(a, () => b); }
  fs.writeFileSync(path.join(to, name), t);
}
const css = [...page.matchAll(/<style>[\s\S]*?<\/style>/g)].map((m) => m[0]).join('\n');
fs.writeFileSync(path.join(to, 'index.html'), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Ambient Generator</title>
<!-- written by scripts/get-ambient.mjs: the site's Ambient Generator, playing into the app around it -->
<style>
:root{--site-bg:#faf8f3;--site-surface:#fff;--site-surface-2:#f1eee6;--site-border:#d9d4c7;--site-rule:#d9d4c7;--site-ink:#22201b;--site-ink-2:#55514a;--site-ink-3:#7a756b;--site-accent:#1b7f79;--site-accent-dk:#14635e;--site-pass:#3f7d20;--site-fail:#b3361e;--font-mono:ui-monospace,Menlo,monospace;--font-display:system-ui,sans-serif}
*{box-sizing:border-box}[hidden]{display:none!important}body{margin:0;padding:.4rem;background:var(--site-bg);color:var(--site-ink);font:15px/1.5 system-ui,sans-serif}
button,select,input{font:inherit}.btn{border:1px solid var(--site-border);border-radius:6px;background:var(--site-surface);color:inherit;padding:.2rem .6rem;cursor:pointer}.btn:disabled{opacity:.5}.btn-primary{background:var(--site-accent-dk);color:#fff}.btn-group{display:inline-flex}
.sk-w{margin:0!important}
</style>
${css}
</head><body><div class="sk" data-w="ambient" data-preset="Gentle storm"></div>
<script>
  window.SK_NO_BAR = true; window.AMB_LOCAL_FONTS = true; window.getSoundfontUrl = function () { return "../soundfont/"; }; window.BAND_SOUND_FALLBACKS = [];
  // the app's own audio, so both have one clock and one Stop
  var app = parent !== window && parent.AmbientHost; if (app) { window.AMBIENT_OUT = app.out; window.AudioContext = function () { return app.context; }; }
</script>
${files.filter((f) => f !== 'sequencers.js').map((f) => `<script src="${path.basename(f)}"></script>`).join('\n')}
</body></html>
`);
fs.cpSync(path.join(from, 'nature'), path.join(root, 'engines/nature'), { recursive: true }); // rain, wind, thunder and birds, all CC0 (SOURCES.md)
// the piano, electric piano and flute, the same recordings as on the site
const NOTE = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'], src = /SF_DEFAULT = "([^"]+)"/.exec(fs.readFileSync(path.join(from, 'band/sounds.js'), 'utf8'))[1], want = [];
for (const [n, lo, hi] of [['acoustic_grand_piano', 43, 84], ['electric_piano_1', 43, 84], ['flute', 58, 98]]) for (let m = lo + 1; m - 1 <= hi; m += 3) want.push(`${n}-mp3/${NOTE[m % 12]}${Math.floor(m / 12) - 1}.mp3`);
let got = 0; await Promise.all(want.map(async (f) => { const o = path.join(root, 'engines/soundfont', f); if (fs.existsSync(o)) return; const r = await fetch(src + f); if (!r.ok) throw new Error(`${r.status} ${src + f}`); fs.mkdirSync(path.dirname(o), { recursive: true }); fs.writeFileSync(o, Buffer.from(await r.arrayBuffer())); got++; }));
console.log(files.length, 'files,', want.length, 'samples,', got, 'of them new');
