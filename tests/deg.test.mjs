// deg.test.mjs: notes of a scale counted from 1, without a browser.   node tests/deg.test.mjs   NEG=1 (one number counted from 0) must fail
import fs from 'node:fs'; import path from 'node:path'; import { build } from '../strudel-app/node_modules/vite/dist/node/index.js';
const here = path.dirname(new URL(import.meta.url).pathname), out = fs.mkdtempSync(path.join((await import('node:os')).tmpdir(), 'deg-')); process.chdir(path.join(here, '../strudel-app'));
await build({ configFile: false, logLevel: 'error', build: { outDir: out, minify: false, lib: { entry: path.join(here, 'deg-entry.js'), formats: ['es'], fileName: () => 'd.mjs' } } });
const { n, irand, rand, run, mini, ours } = await import(path.join(out, 'd.mjs')); fs.rmSync(out, { recursive: true }); const { deg } = ours, d = (s) => deg(mini(s)), steps = (s) => n(mini(s)), Am = 'A4:minor', C = 'C4:major';
let bad = 0; const is = (what, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + what + (ok ? '' : '  ' + JSON.stringify([got, want]))); };
const notes = (p, to = 1) => p.sortHapsByPart().queryArc(0, to).filter((h) => h.hasOnset()).map((h) => h.value.note).join(' '), says = (f) => { try { f(); return ''; } catch (e) { return e.message; } };
is('1 3 5 3 is 0 2 4 2', notes(d(process.env.NEG ? '2 3 5 3' : '1 3 5 3').scale(Am)), notes(steps('0 2 4 2').scale(Am)));
is('8 is the octave, 13 and #13, 15 two octaves', notes(d('1 8 13 #13 b13 15').scale(C)), 'C4 C5 A5 A#5 Ab5 C6');
is('flats and sharps keep their letter', notes(d('b3 #4 b7 3b b5 ##1').scale(C)), 'Eb4 F#4 Bb4 Eb4 Gb4 C##4'); is('in a scale that has a flat already', notes(d('3 #3 b3 #7').scale('C4:minor')), 'Eb4 E4 Ebb4 B4');
is('below home', notes(d('-7 -5 -1 -b7 b-7').scale(C)), 'B3 G3 C3 Bb3 Bb3'); is('below home in five notes, and in six', [notes(d('-5 -1 6').scale('A4:minor:pentatonic')), notes(d('-6 -1 7').scale('C4:blues'))], ['G4 A3 A5', 'Bb3 C3 C5']);
is('a step up, also of a flat', [notes(d('1 3 5 3').add(n(1)).scale(Am)), notes(d('b3 -7').add(n(1)).scale(C))], ['B4 D5 F5 D5', 'Fb4 C4']); is('upside down', notes(d('1 2 5 -7').mul(n(-1)).scale(C)), 'C4 B3 F3 D4');
is('another scale each bar', notes(d('1 b3 -5').scale(mini('<C4:major A4:minor:pentatonic>')), 2), 'C4 Eb4 G3 A4 Db5 G4');
is('chords, rests, long notes', d('[1,3,5] ~ 8@2').scale(C).queryArc(0, 1).map((h) => h.value.note + ' ' + h.duration.valueOf()), ['C4 0.25', 'E4 0.25', 'G4 0.25', 'C5 0.5']);
is('run and chance, one added', [notes(deg(run(4).add(1)).scale(C)), deg(irand(8).add(1).segment(64)).scale(C).queryArc(0, 1).length, deg(rand.range(1, 8).segment(64)).scale(C).queryArc(0, 1).length], ['C4 D4 E4 F4', 64, 64]);
is('on a sound, and from a pattern', [d('1 3').s?.('piano').scale(C).queryArc(0, 1).map((h) => Object.keys(h.value).sort().join()), notes(mini('1 3').deg().scale(C)), notes(mini('1 1').note().deg(mini('1 3')).withValue(({ note, ...v }) => v).scale(C))], [['note,s', 'note,s'], 'C4 E4', 'C4 E4']);
is('n( ) and note( ) are as they were', [notes(steps('0 2 -1 7b [0,4]').scale(C)), notes(mini('c#4 a4').note().scale(C)), mini('0 2').scale(C).queryArc(0, 1).map((h) => h.value), notes(steps('0 2').scale(C).scaleTranspose(1))], ['C4 E4 B3 B4 C4 G4', 'D4 A4', ['C4', 'E4'], 'D4 F4']);
is('0 is a mistake, and so is a letter', [says(() => d('1 0')), says(() => d('<1 1 1 x>')).slice(0, 22)], ['deg( ) counts from 1, so there is no 0. Home is 1, and the note below it is -7.', 'deg( ) cannot read "x"']);
console.log(bad ? bad + ' failed' : 'all ok'); process.exit(bad ? 1 : 0);
