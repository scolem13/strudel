// get-band.cjs: copies the Backing Track band's players from the music site into engines/band-full (this computer only), makes the public band in
// engines/band from it (public-band.cjs), and the recordings they use into engines/soundfont.
//   node scripts/get-band.cjs [the site's folder]
// Only the players' own patterns are copied. The Essential Grooves (Sher Music) and Yamaha patterns are for the password site, and the two
// sets of recorded phrases have licenses of their own: a file with any of them in it stops this script.
const fs = require('fs'), path = require('path'), vm = require('vm'), root = path.join(__dirname, '..'), from = path.join(process.argv[2] || path.join(root, '../everything-music-site'), 'apps/shared'), to = path.join(root, 'engines/band-full');
const FILES = ['tune-chart.js', 'voicings.js', ...['harmony', 'bass', 'comp', 'catalog', 'drums', 'congas', 'drum-extras', 'plan', 'player'].map((f) => `band/${f}.js`)];
const PRIVATE = /^[\s\S]{0,600}CC BY-NC|password site only|password-protected site only|(Copyright|\(c\)) Yamaha|(global|window)\.(BandBook|BandBassPhrases|BandCompPhrases|EssentialGrooves) = /i;
fs.mkdirSync(to, { recursive: true });
for (const f of FILES) { const t = fs.readFileSync(path.join(from, f), 'utf8'), m = PRIVATE.exec(t); if (m) throw new Error(`${f} now holds patterns that must stay on the site (${m[0]}): not copied`); fs.writeFileSync(path.join(to, path.basename(f)), t); }
require('./public-band.cjs');
// which recordings: the sound bank is asked to load everything the band can play on, with a stand-in that only notes the addresses
const WANT = ['bass', 'ebass', 'piano', 'epiano', 'rhodes', 'wurli', 'guitar', 'aguitar', 'nguitar', 'clguitar', 'blguitar', 'twguitar', 'rkguitar', 'hgguitar', 'flute', 'kit', 'congas'];
const src = fs.readFileSync(path.join(root, 'engines/sounds/sounds.js'), 'utf8'), base = /SF_DEFAULT = "([^"]+)"/.exec(src)[1], asked = new Set();
const g = { getSoundfontUrl: () => 'SF/', BAND_SAMPLES: 'OWN/', BAND_SOUND_FALLBACKS: [], fetch: (u) => { asked.add(u); return Promise.reject(new Error('noted')); }, console: { ...console, warn() {}, error() {} }, setTimeout, clearTimeout, AbortController, Promise };
g.window = g; vm.runInNewContext(src, g); const buf = { getChannelData: () => new Float32Array(200000) }, ctx = { sampleRate: 44100, currentTime: 0, createBuffer: () => buf };
(async () => {
  const bank = g.BandSounds.create(ctx); for (const w of WANT) await bank.load([w]).catch(() => {});
  const list = [...asked]; for (const u of list.filter((x) => x.startsWith('OWN/'))) { const o = path.join(root, 'engines/sounds/samples', u.slice(4)); if (!fs.existsSync(o)) { fs.mkdirSync(path.dirname(o), { recursive: true }); fs.copyFileSync(path.join(from, 'band/samples', u.slice(4)), o); } } // the site's own guitar strings, and Geoff's (CC BY 4.0)
  const sf = list.filter((x) => x.startsWith('SF/')).map((u) => u.slice(3)), todo = sf.filter((f) => !fs.existsSync(path.join(root, 'engines/soundfont', f)));
  const next = async () => { for (let f; (f = todo.shift());) { const r = await fetch(base + f); if (!r.ok) throw new Error(`${r.status} ${base + f}`); const o = path.join(root, 'engines/soundfont', f), b = Buffer.from(await r.arrayBuffer()); fs.mkdirSync(path.dirname(o), { recursive: true }); fs.writeFileSync(o, b); } };
  const n = todo.length; await Promise.all(Array.from({ length: 8 }, next)); console.log(FILES.length, 'files,', sf.length, 'recordings,', n, 'of them new');
})();
