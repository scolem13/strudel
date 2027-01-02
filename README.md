# Strudel with pedals

[Strudel](https://strudel.cc) with a guitar, amps and 35 pedals, a backing band, ABC tunes, practice sessions and an Ambient Generator. Online at https://strudel.seancoleman.org. Not made or endorsed by Strudel.

License: AGPL-3.0-or-later (`LICENSE`), except files that say otherwise. The ports of Mutable Instruments Clouds and Beads and abcjs are MIT. Credits for the sounds: `credits.html`.

## Not in this repository
- `engines/band-full`: the whole Backing Track band, with rhythms from books and lines from records. `engines/band`, which is here and online, is made from it by `scripts/public-band.cjs`: the same players and styles, with patterns of their own where those were. On a computer that has `band-full`, `serve.mjs` uses it.
- `sounds/`, `third-party/`: fetched by the scripts below.
- `engines/sounds/samples/`: the recordings our own instruments play (guitars, drums). The code that plays them, `engines/sounds/*.js`, is here.

## Publishing
`node scripts/publish.mjs` writes `out/` (only sounds with a clear license), then `cf deploy ./out`. Test that copy with `ONLINE=1 node tests/app.cdp.mjs sound` (or another part). After a change to the pedals, the band, the ambient presets or the help texts, run `node scripts/reference-page.mjs` as its header says: it writes the reference page. After a change to Strudel's own reference, run `node scripts/online-without.mjs` as its header says.

## Help while writing
- **The help window** (top right, above the grid) follows the cursor: what a function does, a pedal's knobs with their ranges, a sound, a sign in the quotation marks. Its words come from the lists the app plays from (`src/knows.js`), so a new pedal or preset needs no more work. `src/context.js` finds out what the cursor is on. Drag the line under it to resize it.
- **Suggestions** open at the cursor while typing: Ctrl+n and Ctrl+p or the arrows move, Enter or Tab takes one, Esc closes the list. Ctrl+Space or Alt+/ opens it while typing, and so does Ctrl+n with vim keys. In vim's normal mode it is Space then `n`. The tick box at the top turns them off.
- **Vim keys**: `vv` selects the line; Esc, `jk` or a command leaves the selection. `gcc` switches the line off or on as a comment (`3gcc`: three lines), `gc` the selected lines.
- **Around, with vim keys on** (`strudel-app/src/surround.js`, after vim-surround, with `s` where that has `ys`): `siw"`, `ss)`, `s$]`, and `s)` on a selection put signs around things; `ds"` takes them off, `cs'"` changes them; `f` is a function (`ssf fast(`, `dsf`, `csf sound(`). vim's own `s` is `cl`. Test part `surround`. All vim keys: `/vim.html`, written by `node scripts/vim-page.mjs` from `strudel-app/src/vimdoc.js` (the test runs its examples). Only in this app's editor, not in the local copy of strudel.cc.
- Both are off in the lessons' small editor (`?lesson=1`). Tests: `node tests/context.test.mjs`, `node tests/app.cdp.mjs help`.

## Running it

```sh
cd strudel-app && npm install --ignore-scripts && npm run build && npm start
```
- The app: http://localhost:8601/
- The stand-in for a password page: http://localhost:8602/
- Strudel's own site from this computer, with its lessons, reference and example tunes: http://localhost:8603/
- Tests: `npm test` and `node ../tests/notes-abc.test.mjs`, and both with `NEG=1`, where the checks marked * must fail.

## Everything from strudel.cc, locally
```sh
python3 scripts/get-sounds.py            # all its sounds into sounds/ (576 MB); goes on where it stopped
```
Then its site, in `third-party/strudel` (the source from https://codeberg.org/uzu/strudel, archive of `main`, 2026-12-30):
```sh
python3 scripts/patch-strudel-site.py    # sounds from here, no database, no offline cache, vim keys on
cd third-party/strudel && corepack pnpm install --frozen-lockfile --ignore-scripts && corepack pnpm run jsdoc-json
cd website && STRUDEL_SITE=http://localhost:8603/ corepack pnpm run build
```
- `sounds/` and `third-party/` are not in git. After the build `third-party/strudel/node_modules` (1.1 GB) can be deleted; the install brings it back.
- **Orchestra and more instruments** (`node scripts/get-orchestra.mjs [name ...]` makes them; about 95 MB of mp3): `orchestra` is VSCO 2 CE (`violin violins violas cellos contrabass trumpet horn trombone tuba flute piccolo clarinet oboe bassoon`, with `_vib _pizz _trem _stacc _mute _harmon` where there are any), `musyng` is a part of the Musyng Kite soundfont (`cello viola string_ensemble choir_aahs harpsichord accordion sitar` and so on, named as in General MIDI without `gm_`). Pitch is measured, not read from the file names. The soundfont's notes end after 3 s, so held ones are looped into 12 s. `sounds/orchestra-report.json` has what was measured.
- VCSL is kept as mp3 (128 kbit/s); the starts are where the wav files have them. Eight of its files are listed by Strudel but do not exist.
- Licenses as far as found: `sounds/SOURCES.md`. **For drum machines, wavetables and Dirt-Samples none is stated: ask before hosting them.** Many of the example tunes are CC BY-NC-SA.
- In the app: Sounds (search, hear, + puts the name in the code). Vim keys: the editor's own codemirror-vim; `jk` is Esc in insert mode; Space twice plays, or updates what is playing; Space then `p` plays, `s` stops, `u` updates what is playing (stopped, it only checks the code); `:w` runs, `:q` stops, `gcc` comments a line.
- Pedals (`strudel-app/src/pedals.js`, list with every knob in the app under Pedals): `.pedal("drive", { model: "klon" }).pedal("tworooms", 'Slow zoom')`, several in a row, knobs as numbers, patterns or menu names, presets by name, `{ press: "<tap tap ~>" }` for the buttons. They follow the tempo of the code. `node scripts/get-pedals.cjs` copies them and their presets from the site again after a change there.
- Practice sessions (`strudel-app/src/practice.js`, options in its header): `practice((p) => { for (...) { p.countIn(1); p.play(tune.s("piano"), { bpm, times: 2 }); p.rest(1); } p.break('1:00'); })`. Tests: `node tests/practice.test.mjs` and the app test's parts `pedals`, `board`, `practice`.
- Layout: code on the left, grid and notation on the right (one column under 800 px); the lines between the panels can be dragged (`split.js`). Under the code the **Explore** panel (`explore.js`; entries `catalog.js`; where things go in the code `place.js`): sounds, effects, rhythms, scales and chords, changes, structure, the band, with the site's filters (search, kind buttons, ticked menus with live counts, Clear all). ▶ plays an example in place of the code, which stays as it is; + puts it in the right place. "All of Strudel" adds Strudel's own reference (`python3 -I scripts/get-reference.py` makes `reference.json` from its doc.json). A new entry goes in `catalog.js`; the test parts `explore`, `examples` (all of them run) and `heard` (ours sound) check it. `node tests/place.test.mjs`.
- `wt_basic` (`shapes.js`): a wavetable of sine, triangle, sawtooth, square and narrow pulse, made in the browser, one table for each octave so that high notes stay clean. `.wt(0)` to `.wt(1)` blends through them. Test part `shapes`.
- Lessons (`strudel-app/src/lesson.js`): the app at `/?lesson=1`, framed by the site's Composing in Code pages. Fewer controls, mistakes in plain words (also silent ones: a wrong sound or scale), a map of the whole piece when the code has `mask` or `arrange`, and Record (so many bars, then a WAV). Only in this mode the student's code is sent to the page around the app, which keeps it. While the app runs on localhost, a lesson page on any localhost port may frame it. Test: `node tests/lessons/composing-in-code.cdp.js` in the site's folder.
- Band (`strudel-app/src/band.js`, options in its header, everything by name in the app under Band): `band('Dm7 | G7 | C^7', { style: 'bossa' })`, or `band(tune)` for the chord symbols of an `abc` tune; `.part('bass')` picks players. The notes are made by the site's Backing Track code (`node scripts/get-band.cjs` copies it and the recordings into `engines/band-full` and `engines/soundfont`, and makes `engines/band`). Tests: the app test's parts `band` and `styles` (every style, note for note against the site's own player).
  - Not copied, and refused by the script: Essential Grooves (Sher Music) and Yamaha patterns, the recorded walking lines (`walkrec`) and pianists' rhythms (`comprec`, CC BY-NC).
  - Left out: tunes that change meter.
  - Sections (`band({ A: '…', B: '…' }, { form: 'A A B A', sections: { B: { style: 'bossa' } } })`), `intro`, `stops`, and `mix` (sound, amp, pedals and level for each player). Tests: the app test's parts `form` and `players`.
  - Under the code, **Expand** writes out what the style chose and **Players** gives each player a line (`strudel-app/src/expand-band.js`). Neither changes a note: tested for every style.
  - Any player on any sound: `b.part('bass').s("sawtooth")` keeps its swing; `bassOn: 'ebass'` is the electric bass.
- `deg("1 3 5 7").over('Dm7 | G7')` counts in the chords (`strudel-app/src/over.js`); `.over(b)` takes the chords of a band, with its sections and intro.
- Rigs (`strudel-app/src/presets.js`): `rig('my organ', (x) => x.s("hammond").leslie("fast"))`, then `.rig("my organ")`. Keep puts one in this browser (localStorage `rigs`); a copied link takes along the ones it needs. Tests: part `rigs`.
- Record, in the whole app too. "each part too" gives a file for every layer and player from one pass (`strudel-app/src/stems.js`: each part gets mixing channels of its own while it is recorded). In a lesson the parts can go to the DAW of the page around it (message `parts`). Tests: part `parts`, and `tests/lessons/code-parts.cdp.js` on the music site.
- "How do I…?": `strudel-app/src/howto.js` is the list, for Explore and for `/how.html` (`node scripts/how-page.mjs` writes it). Tests: part `how`.
- `/listen.html`: the sounds nobody has judged by ear yet, each with a place for a verdict. Take a sound off its list when it has been judged.
- Amps (`strudel-app/src/amps.js`, how to write them in its header; names and knobs in the app under Explore, Amps, and on the reference page): `.amp("tweed", { drive: .7 })` for any sound, `.amp({ drive: .8 })` for the amp a sound has, `.amp("none")`. `.amp(.5)` is still Strudel's loudness. `bass` and `rotary` are our own; nobody has judged them, or the levels (`FEED`), by ear.
- Organ (same file): `.s("hammond")`, or `on: 'hammond'` in the band, with `.drawbars("888000000")`, `.leslie("<slow fast>")`, `.swell(.7)`, `.percussion("3rd")`, `.keyclick(.5)`. The band's organist works the pedal and the speaker until the code does. `.leslie(number)` is still Strudel's. Tests: the app test's part `amps`.
- Ambient Generator (`strudel-app/src/ambient.js`, how to write it in its header): `ambient()` for the default, Gentle storm, `ambient('Night', { drone: "<.1 .5>", over: 4 })`, or a program: `ambient((a) => { a.go('Airport', { hold: '2:00' }); for (...) a.change({ verb: v, over: 20, hold: 30 }) }, { loop: true })`. It is the site's own generator in a frame, on the app's audio; `node scripts/get-ambient.mjs` copies it from the site again after a change there. Its piano, electric piano and flute are MusyngKite samples (CC BY-SA 3.0). Tests: the app test's parts `ambient` and `program`.
- Expand and Shorten (`strudel-app/src/expand.js`), under the code: `ambient('Gentle storm')`, or the `a.go('Night')` the cursor is in, with every setting in use written out under headings that fold, each with its name and range. Silent parts get only their level; raise it and expand again. Shorten leaves what differs from the preset. Test: the app test's part `expand`.
- Notes of a scale counted from 1 (`strudel-app/src/deg.js`, rules in its header): `deg("1 3 5 3").scale("A4:minor")` is `n("0 2 4 2")`; `8`, `#13`, `b3`, and `-7` for note 7 of the octave below. `n()` stays as in Strudel. `scale()` is Strudel's with a layer around it: look at it again after an update of `@strudel/tonal`. `node tests/deg.test.mjs`.
- ABC (`strudel-app/src/abc.js`): `` const tune = abc`...` `` between backticks, one bar a cycle; `tune`, `tune.voice(2)`, `tune.chords().voicing()`, `tune.chords().rootNotes(2)`, `setcpm(tune.cpm)` for its Q: line. Headers are optional. A bar with the wrong length is an error that names it (not where the meter changes). `node tests/abc.test.mjs <the site's apps/tunes/tunes-object.js>` reads every tune there.
- Folding as in org-mode (`strudel-app/src/fold.mjs`, in both editors): a comment with stars is a heading, `// * Drums`, `// ** Fills`. Tab on a heading: folded, its headings, all of it. Shift+Tab: the whole code. In vim's normal mode Tab also folds code that runs over several lines, `za zc zo zM zR` work, and a folded section counts as one line (`j k dd yy gcc o p`).

## Folders
| Folder | What | Licence |
|---|---|---|
| `strudel-app/` | Strudel 1.4.0 from npm, unchanged, and our adapters | AGPL-3.0-or-later (it contains Strudel) |
| `engines/` | our sound player, effects engine and one pedal, copied from the music site; no Strudel code | AGPL-3.0-or-later; the Clouds and Beads ports MIT |
| `engines/sounds/samples/geoff/` | Geoff's Guitar DI by Geoffrey Waggott, a selection, leveled and trimmed | CC BY 4.0: keep the credit |
| `sounds/` | the local copy of Strudel's sounds | see `sounds/SOURCES.md` |
| `third-party/strudel/` | Strudel's source and its built site, patched by `scripts/patch-strudel-site.py` | AGPL-3.0-or-later |
| `host-demo/` | what a password page would do: a made-up groove sent by message | ours, no Strudel code |

`engines/sounds/sounds.js` differs from the music site's copy in four places: `BAND_SAMPLES` (where the samples are), `spec.raw` (a note without its amp; with `spec.strip`, whose
drawbars an organ note has), `bank.amp(name, dest)` (the amp alone) and `bank.tune(name, dest, chain)` (one amp with numbers of its own). The other engine files are plain copies.

## In the code
```js
note("e2*4").s("crunch")                                      // our guitar through its amp; also the sounds kick, snare, hat
  .pedal("worntape", { failure: .5, wow: "<.1 .8>" })         // knobs can be patterns
groove("demo-a")                                              // a pattern sent by the page around the app
groove("demo-a", "drums")                                     // one part of it; the parts' names are in the panel
groove("demo-b", "bass")                                      // mix parts from different grooves
```
- Notes with the same amp, pedal and `.orbit()` share them, knobs included, as notes on one Strudel orbit share a room. `.orbit(2)` gives another.
- Order: Strudel's filters on each note, the amp, the pedal, `.postgain()`, then Strudel's room and delay.
- `.gain()` comes before the amp, so it changes the distortion. `.velocity()` is how hard the string is struck.
- On Stop, or after 8 seconds with no notes, the amp and pedal fade out and are taken apart (a worn tape crackles by itself).
- `.duckorbit()` cannot find these orbits yet, and `.dry()` acts before the amp.

## The panel under the code (`src/view.js`)
- It reads the pattern the code made, so it shows what is heard, typed patterns too. One cycle is one bar; Meter only changes how it is written.
- It looks for a repeat of up to 8 bars and shows that. With no repeat it shows four bars at a time and turns the page.
- Notation: `engines/notation/notes-abc.js` turns any notes into ABC (sixteenths or triplets, beat by beat, then `BeamRules`), drawn by abcjs. `beam-rules.js`,
  `band-notation.js`, `tune-follow.js` and `abcjs-basic.js` are plain copies from the music site.
- Unpack (`src/unpack.js`) replaces `groove("demo-a")` in the code with its notes. Only for grooves sent with `open: true`. It refuses uneven timing and notes held over the bar line.
- A new version of an unpacked groove replaces the notes in the code while they are as Unpack wrote them. Edited notes are left alone, and the panel offers Use the groove, which puts the name back.
- A groove sent with `show: false` plays, but its notes are not drawn. Try `http://localhost:8602/?closed` and `?hide&closed`.

## Messages
In: `groove`, `use` (one groove in the place of others, in the code), `code`, `play`, `stop`. Out: `ready`, `state`, and an answer to each `groove` and `use`. Only the addresses in
`strudel-app/src/config.js` are listened to. Grooves stay in memory: never in the link, the storage or a file, unless an open one is unpacked. This is not copy protection.

**On the music site's Strudel page** (`/?site=1`, `strudel-app/src/site.js`, which lists the messages): the whole app in a frame, telling the page its beat, tempo, key and sound, and giving it the notes as ABC or as events, the chords, or recordings of the parts. The title and the text of an `abc` tune or of a band's chords are sent when a button there asks for them; the rest of the code is not. The code is kept in the browser. When the site's Mixer is opened, each part gets mixing channels and a fader of its own (`stems.js`): parts that shared an amp are then heard apart, as in the recordings. A tune from another tool (message `tune`) becomes the code, and the code before it is kept. Test: `node tests/tools/strudel-page.cdp.js` in the site's folder.

## Keep in mind
- The app runs whatever code is in its editor, so it has an address of its own, never that of a site people log in to.
- No private material here, in the examples, the tests or the git history.
