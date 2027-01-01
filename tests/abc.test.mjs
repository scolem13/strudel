// abc.test.mjs: ABC as patterns, without a browser.   node tests/abc.test.mjs [tunes-object.js]   NEG=1 must fail
// With a file of tunes (the music site's, which stays where it is) every tune is read and its times are compared with abcjs's own.
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { build } from '../strudel-app/node_modules/vite/dist/node/index.js';
const here = path.dirname(new URL(import.meta.url).pathname), req = createRequire(import.meta.url);
globalThis.window ??= globalThis; const el = () => ({ style: {}, getContext: () => null, setAttribute() {}, appendChild() {} }); globalThis.document ??= { createElement: el, addEventListener() {}, dispatchEvent() {}, documentElement: el(), body: el(), head: el(), querySelector: () => null, querySelectorAll: () => [] };
const lib = req('../engines/notation/abcjs-basic.js'); globalThis.ABCJS = lib?.parseOnly ? lib : globalThis.ABCJS;
const out = fs.mkdtempSync(path.join((await import('node:os')).tmpdir(), 'abc-')); process.chdir(path.join(here, '../strudel-app'));
await build({ configFile: false, logLevel: 'error', build: { outDir: out, minify: false, lib: { entry: path.join(here, '../strudel-app/src/abc.js'), formats: ['es'], fileName: () => 'abc.mjs' } } });
const { abc, readAbc, chordName } = await import(path.join(out, 'abc.mjs')); fs.rmSync(out, { recursive: true });
let bad = 0; const ck = (n, ok, more) => { if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok || more == null ? '' : '  ' + JSON.stringify(more))); };
const show = (p, from, to) => p.queryArc(from, to).filter((h) => h.hasOnset()).map((h) => [+h.whole.begin.valueOf().toFixed(4), +h.duration.valueOf().toFixed(4), h.value.note ?? h.value.chord]), is = (n, got, want) => ck(n, JSON.stringify(got) === JSON.stringify(want), got);
const NEG = !!process.env.NEG;
is('no headers: 4/4, eighths, C', show(abc('C2 E2 G2 c2'), 0, 1), [[0, .25, 60], [.25, .25, 64], [.5, .25, 67], [.75, .25, NEG ? 71 : 72]]);
is('key, accidental to the bar line, tie, triplet', show(abc('K:G\nF2 (3^GGG =f2 f2-|f4 G4'), 0, 2).map((x) => x[2]), [66, 68, 68, 68, 77, 77, 67]);
is('repeat with endings', show(abc('|:C8|1 D8:|2 E8|]'), 0, 4).map((x) => x[2]), [60, 62, 60, 64]); is('and again after four bars', show(abc('|:C8|1 D8:|2 E8|]'), 4, 8).map((x) => x[2]), [60, 62, 60, 64]);
{ const p = abc('M:3/4\nK:F\nC2|F2 A2 c2|f4'); is('a pickup: the end of the first cycle, then the last bar', show(p, 0, 5), [[.6667, .3333, 60], [1, .3333, 65], [1.3333, .3333, 69], [1.6667, .3333, 72], [2, .6667, 77], [2.6667, .3333, 60], [3, .3333, 65], [3.3333, .3333, 69], [3.6667, .3333, 72], [4, .6667, 77], [4.6667, .3333, 60]]); }
is('chord symbols, also over a rest and a tied note', show(abc('"C"C4 "Am7"z4|"Fmaj7"F8-|"G7/B"F4 "G#dim7"z4').chords(), 0, 3), [[0, .5, 'C'], [.5, .5, 'A-7'], [1, 1, 'F^7'], [2, .5, 'G7/B'], [2.5, .5, 'G#o7']]);
{ const p = abc('V:1\nc8|\nV:2\nC4 E4|'); is('voices', [show(p, 0, 1).length, show(p.voice(1), 0, 1).length, show(p.voice(2), 0, 1).length], [3, 1, 2]); }
is('compound meter and tempo', [show(abc('M:6/8\nQ:3/8=60\nGAB c3'), 0, 1).length, abc('M:6/8\nQ:3/8=60\nGAB c3').cpm], [4, 30]);
{ const src = '\n  K:G\n  "G"G4 B4 | d8 |\n', t = readAbc(src); is('each note knows its bar in the code', [...new Set(t.voices[0].map((e) => src.slice(e.from, e.to)))], ['"G"G4 B4', 'd8']); }
for (const [src, want] of [['C8|D7|E8|F8', /bar 2 \(D7\) has 3.5 beats, not 4/], ['C8|D9|E8', /bar 2/]]) { let e = ''; try { abc(src); } catch (x) { e = x.message; } ck('a wrong bar is named: ' + src, want.test(e), e); }
is('chord spellings', ['Gmaj7', 'Bbm7b5', 'F#dim7', 'C9sus4', 'Am(maj7)', 'E7#5#9', 'D+', 'Csus4', 'Gmaj13#11', 'N.C.'].map(chordName), ['G^7', 'Bb-7b5', 'F#o7', 'C9sus', 'A-^7', 'E7#9#5', 'D+', 'Csus', 'G^13', null]);
if (process.argv[2]) {
  const g = {}; new Function('window', 'module', 'exports', fs.readFileSync(process.argv[2], 'utf8') + '\n;window.__all = tunesObject;')(g, {}, {});
  const all = []; const dig = (o) => { if (typeof o === 'string') { for (const t of o.split(/\n(?=X:)/)) if (/^K:/m.test(t)) all.push(t); } else if (o && typeof o === 'object') Object.values(o).forEach(dig); }; dig(Object.keys(g).length ? g : null);
  const why = {}, eg = {}; let same = 0, off = 0, chords = 0; const unknown = new Set(), t0 = Date.now(), odd = [];
  for (const src of new Set(all)) {
    try {
      const t = readAbc(src), ref = ABCJS.parseOnly(src.replace(/^%%MIDI gchord.*$/gm, '%'))[0] /* no accompaniment */, m = ref.getMeterFraction(), bar = m.num / m.den, want = ref.setUpAudio({ chordsOff: true }).tracks.flat().filter((e) => e.cmd === 'note' && e.duration > 0), got = t.voices.flat();
      const d = want.length ? got[0]?.start - want[0].start / bar : 0, ok = got.length === want.length && got.every((e, i) => e.note === want[i].pitch && Math.abs(e.start - d - want[i].start / bar) < 1e-3 && Math.abs(e.len - want[i].duration / bar) < 1e-3);
      ok ? same++ : (off++, odd.push(src.slice(0, 60))); chords += t.chords.length;
    } catch (e) { const k = e.message.replace(/bar \d+ \([\s\S]*\) has .*/, 'bar length').replace(/(ignored|Unknown directive).*/s, '$1').slice(0, 60); why[k] = (why[k] || 0) + 1; (eg[k] ??= []).length < 14 && eg[k].push(e.message.slice(0, 160) + ' <- ' + (/^T:.*/m.exec(src) || [''])[0]); }
  }
  console.log(`tunes ${new Set(all).size}: the times and notes of abcjs in ${same}, not in ${off}; ${chords} chords; refused ${JSON.stringify(why)}; ${((Date.now() - t0) / 1000).toFixed(1)} s`); console.log(JSON.stringify(eg, null, 1), odd.slice(0, 3)); ck('no tune is read otherwise than abcjs reads it', all.length > 100 && !off, all.length);
}
console.log(bad ? bad + ' FAILED' : 'all ok'); process.exit(bad ? 1 : 0);
