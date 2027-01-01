// public-band.cjs: writes engines/band, the band that is in this repository and online, from engines/band-full, the whole one (kept on the computer only).
//   node scripts/public-band.cjs        (get-band.cjs runs it)
// Left out: every rhythm, bass line and groove that came from a printed book, and every line taken from a record. In their place samba, bossa nova, choro,
// frevo and baião, and the guitar's swing comping, have patterns of their own, written here: common practice, no source, and nobody has judged them by ear yet.
// Comments that speak of what was left out go too. The script stops if a cut no longer fits the files, or if something is still there.
const fs = require('fs'), path = require('path'), vm = require('vm'), root = path.join(__dirname, '..'), FROM = path.join(root, 'engines/band-full'), TO = path.join(root, 'engines/band');
const acorn = require(path.join(root, 'strudel-app/node_modules/acorn'));
const words = (s) => s.trim().split(/\s+/);
const GONE = {
  bass: words('sambaSync baiaoFull baiaoSalsa sowhat killerjoe songfather footprints allblues chameleon maiden takefive'),
  comp: words(`sambaAgogo sambaBosco sambaRepinique sambaTamborim sambaOff partido batucada bossaGuitar bossa2 bossa3 bossa4 bossaInv choro2 choro3 choro5 frevo1 frevo2 baiao3 baiao7
    orgChops orgHeld orgSlow orgPush orgPairs orgVamp orgThumb gtrShuffle gtrShuffle7 gtrWalk threePush sowhat maiden takefive`),
  drums: ['bossaInv'],
};
const NEW = {
  bass: {
    samba: `{ below: true, bars: [ [[0, 0.9, "R"], [2, 1.4, "5"], [3.5, 0.45, "5"]] ] }`,
    frevo: `{ below: true, bars: [ [[0, 0.9, "R"], [1, 0.9, "5"], [2, 0.9, "R"], [3, 0.45, "5"], [3.5, 0.45, "N"]] ] }`,
    baiao: `{ bars: [ [[0, 0.7, "R"], [0.75, 1.1, "5"], [2, 0.7, "R"], [2.75, 0.7, "R"], [3.5, 0.45, "5"]] ] }`,
  },
  comp: {
    bossa: `{ bars: [ [[0, "L"], [1.5, "S"], [2.5, "L"]], [[0.5, "S"], [2, "L"], [3.5, "S"]] ] }`,
    samba: `{ two: true, bars: [ [[0, "S"], [1.5, "S"], [2, "S"], [3, "L"]], [[0.5, "S"], [1.5, "S"], [3.5, "S"]] ], three: [[0, "S"], [1, "S"], [1.5, "S"], [2.5, "S"]] }`,
    choro: `{ two: true, bars: [ [[0.5, "S"], [1, "S"], [2, "L"], [2.5, "S"], [3.5, "S"]] ] }`,
    frevo: `{ bars: [ [[0.5, "S"], [1.5, "S"], [2.25, "S"], [2.75, "S"], [3.5, "S"]] ], three: [[0.5, "S"], [1.25, "S"], [1.75, "S"], [2.5, "S"]] }`,
    baiao: `{ bars: [ [[0.5, "S"], [1, "L"], [2.5, "S"], [3, "L"]] ] }`,
  },
  drums: {
    samba: `{ bars: [ cymEighths(0.44, 0.36).concat(FOOT, [[0, "kick", 0.38], [2, "kick", 0.60], [0, "rim", 0.46], [1.5, "rim", 0.46], [2, "rim", 0.42], [3, "rim", 0.46]]),
                      cymEighths(0.44, 0.36).concat(FOOT, [[0, "kick", 0.38], [2, "kick", 0.60], [0.5, "rim", 0.44], [1.5, "rim", 0.46], [3.5, "rim", 0.48]]) ],
               three: cymEighths(0.44, 0.36).slice(0, 6).concat([[0, "kick", 0.42], [1, "kick", 0.56], [0, "rim", 0.46], [1, "rim", 0.42], [1.5, "rim", 0.46], [2.5, "rim", 0.46]]), sixteenths: true, two: true }`,
    choro: `{ bars: [ [[0, "kick", 0.32], [2, "kick", 0.48]].concat([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].map(function (p){ return [p, "tamb", p % 1 ? 0.30 : p % 2 ? 0.44 : 0.36]; })) ], sixteenths: true, two: true }`,
    frevo: `{ bars: [ SNARE16(16, [0, 1, 1.75, 2.5, 3.5]).concat([[0, "kick", 0.54], [2, "kick", 0.52]], FOOT) ],
               three: SNARE16(12, [0, 1, 1.75]).concat([[0, "kick", 0.50], [1, "hatFoot", 0.36], [2, "hatFoot", 0.36]]), sixteenths: true }`,
    baiao: `{ bars: [ [[0, "kick", 0.58], [0.75, "kick", 0.48], [2, "kick", 0.56], [3.5, "kick", 0.46]].concat([0, 1, 2, 3].map(function (b){ return [b, "hatClosed", 0.34]; }), [0.5, 1.5, 2.5, 3.5].map(function (b){ return [b, "rideBell", 0.30]; })) ],
               sixteenths: true }`,
  },
};
const ENTRY = { // what the lists say: label, description, and for a chord rhythm the bar that is shown
  bass: {
    samba: ['Samba: root and fifth', 'The root on beat 1, the fifth below it on beat 3, a little longer, and again on the and of 4.'],
    frevo: ['Frevo: root and fifth on every beat', 'Root, fifth, root, fifth in quarter notes, with an eighth note at the end that is already the next root.'],
    baiao: ['Baião: long and short', 'The root on 1, the fifth just before 2, the root on 3 and just before 4, and the fifth on the and of 4.'],
  },
  comp: {
    bossa: ['Bossa nova (two bars)', 'A two-bar pattern. First bar (shown): a long chord on 1, a short one on the and of 2, a long one on the and of 3. Second bar: the and of 1, beat 3 held, and the and of 4.', '[[0,"L"],[1.5,"S"],[2.5,"L"]]'],
    samba: ['Samba (two bars)', 'First bar (shown): 1, the and of 2, 3 and 4. Second bar: the ands of 1, 2 and 4.', '[[0,"S"],[1.5,"S"],[2,"S"],[3,"L"]]'],
    choro: ['Choro', 'Every bar: the and of 1, beat 2, beat 3 held, the and of 3 and the and of 4, around a bass on 1 and 3.', '[[0.5,"S"],[1,"S"],[2,"L"],[2.5,"S"],[3.5,"S"]]'],
    frevo: ['Frevo: off the beat', 'Short chords between the beats: the and of 1, the and of 2, a sixteenth either side of the and of 3, and the and of 4.', '[[0.5,"S"],[1.5,"S"],[2.25,"S"],[2.75,"S"],[3.5,"S"]]'],
    baiao: ['Baião', 'A short chord on the and of 1 into a long one on 2, and the same from the and of 3 into 4, between the notes of the bass.', '[[0.5,"S"],[1,"L"],[2.5,"S"],[3,"L"]]'],
  },
  drums: {
    samba: ['Samba', 'The kick on 1 and, louder, on 3, as the surdo does, eighths on the cymbal and a two-bar rhythm on the cross-stick.'],
    choro: ['Choro (tambourine)', 'A tambourine in eighths that leans on 2 and 4, over a soft kick on 1 and 3.'],
    frevo: ['Frevo', 'A march on the snare drum: soft sixteenths with five of them accented, and the kick on 1 and 3.'],
    baiao: ['Baião', 'The kick on 1, just before 2, on 3 and on the and of 4, with a bell on the off-beats for the triangle.'],
  },
};
const STYLE = {
  bossa: 'Root-and-fifth bass with pickups, a two-bar comping pattern and the bossa clave on the cross-stick.',
  samba: 'Nylon-string guitar chords in a two-bar pattern over root and fifth on 1 and 3 with the weight on 3. One 4/4 bar here is one bar of 2/4 in printed sambas.',
  choro: 'Light guitar chords around a root-and-fifth bass, with a tambourine and very little else. One 4/4 bar here is one bar of 2/4 in printed choros.',
  frevo: 'A fast march from Recife: a bass note on every beat, guitar chords between the beats and a snare drum.',
  baiao: 'The dance rhythm of the Brazilian north-east: bass and kick together on 1 and just before 2, and chords in the gaps.',
};
const FIGURES = `    // the guitar's figures and a few for fewer or more chords
    one: [[0, "S"]], three: [[2, "S"]], and3: [[2.5, "L"]],
    lift:    [[1, "S"], [2.5, "L"]],
    late:    [[2.5, "S"], [3.5, "S"]],
    chop:    [[1, "S"], [3, "S"]],
    hop:     [[0.5, "S"], [1.5, "S"]],
    drop:    [[0, "S"], [1.5, "S"], [2.5, "L"]],
    answer:  [[1.5, "S"], [2.5, "S"], [3.5, "S"]],
    wide:    [[0, "S"], [1.5, "S"], [3, "L"]],
    around:  [[0.5, "S"], [2, "S"], [3, "L"]],
    wOne:    [[0, "S"], [1.5, "L"]], wTwo: [[1, "S"], [2, "S"]], wLate: [[0.5, "S"], [2, "L"]]
  };`;
const PHRASES = `    // the guitar's own (inst)
    { id: "g-drop",   bars: ["drop", "space"],    w: 1.5, inst: "guitar" },
    { id: "g-wide",   bars: ["wide", "late"],     w: 1.0, inst: "guitar" },
    { id: "g-chop",   bars: ["chop", "chop"],     w: 1.2, inst: "guitar" },
    { id: "g-lift",   bars: ["one", "lift"],      w: 1.2, inst: "guitar" },
    { id: "g-hop",    bars: ["hop", "late"],      w: 0.8, inst: "guitar" },
    { id: "g-answer", bars: ["pad", "answer"],    w: 1.0, inst: "guitar" },
    // three: the guitar in 3/4 varies between these instead
    { id: "gw-one",   bars: ["pad", "wTwo"],      w: 2.0, inst: "guitar", three: true },
    { id: "gw-sw",    bars: ["wOne", "wTwo"],     w: 1.5, inst: "guitar", three: true },
    { id: "gw-late",  bars: ["wOne", "wLate"],    w: 1.0, inst: "guitar", three: true },
    { id: "gw-pad",   bars: ["wOne", "space"],    w: 1.0, inst: "guitar", three: true }
  ];`;
const fail = (m) => { throw new Error('public-band: ' + m); };
const once = (t, a, b, what) => { const n = typeof a === 'string' ? t.split(a).length - 1 : (t.match(new RegExp(a.source, a.flags.replace('g', '') + 'g')) || []).length; if (n !== 1) fail(`${what || a}: found ${n} times, not once`); return t.replace(a, () => b); };
const between = (t, a, b, by, what) => { const i = t.indexOf(a), j = t.indexOf(b, i); if (i < 0 || j < 0 || t.indexOf(a, i + 1) >= 0) fail(`no single ${what || a}`); return t.slice(0, i) + by + t.slice(j + b.length); };
// the properties of `var NAME = { ... }`, cut or replaced by where the parser says they are
function table(t, name, gone, put) {
  const ast = acorn.parse(t, { ecmaVersion: 'latest' }); let obj = null;
  const walk = (n) => { if (!n || typeof n !== 'object') return; if (Array.isArray(n)) return n.forEach(walk); if (n.type === 'VariableDeclarator' && n.id.name === name && n.init?.type === 'ObjectExpression') { if (obj) fail('two tables ' + name); obj = n.init; } for (const k in n) if (k !== 'type' && typeof n[k] === 'object') walk(n[k]); }; walk(ast.body); if (!obj) fail('no table ' + name);
  const at = new Map(obj.properties.map((p) => [p.key.name || p.key.value, p])), cuts = [];
  for (const id of gone) { const p = at.get(id); if (!p) fail(`${name}.${id} is not there`); let e = p.end; const m = /^\s*,/.exec(t.slice(e)); if (m) e += m[0].length; cuts.push([p.start, e, '']); }
  for (const [id, x] of Object.entries(put)) { const p = at.get(id); if (!p) fail(`${name}.${id} is not there`); cuts.push([p.value.start, p.value.end, x]); }
  for (const [s, e, x] of cuts.sort((a, b) => b[0] - a[0])) t = t.slice(0, s) + x + t.slice(e); return t;
}
function list(t, name, gone, put) { // the entries of `var NAME = [ {id:...}, ... ]`
  const ast = acorn.parse(t, { ecmaVersion: 'latest' }); let arr = null;
  const walk = (n) => { if (!n || typeof n !== 'object') return; if (Array.isArray(n)) return n.forEach(walk); if (n.type === 'VariableDeclarator' && n.id.name === name && n.init?.type === 'ArrayExpression') { if (arr) fail('two lists ' + name); arr = n.init; } for (const k in n) if (k !== 'type' && typeof n[k] === 'object') walk(n[k]); }; walk(ast.body); if (!arr) fail('no list ' + name);
  const prop = (e, k) => e.properties.find((p) => (p.key.name || p.key.value) === k), cuts = [], at = new Map(arr.elements.map((e) => [prop(e, 'id').value.value, e]));
  for (const id of gone) { const p = at.get(id); if (!p) fail(`${name}: no entry ${id}`); let e = p.end; const m = /^\s*,/.exec(t.slice(e)); if (m) e += m[0].length; cuts.push([p.start, e, '']); }
  for (const [id, x] of Object.entries(put)) { const e = at.get(id); if (!e) fail(`${name}: no entry ${id}`); ['label', 'desc', 'hits'].forEach((k, i) => { if (x[i] == null) return; const p = prop(e, k); if (!p) fail(`${name} ${id} has no ${k}`); cuts.push([p.value.start, p.value.end, k === 'hits' ? x[i] : JSON.stringify(x[i])]); }); }
  for (const [s, e, x] of cuts.sort((a, b) => b[0] - a[0])) t = t.slice(0, s) + x + t.slice(e); return t;
}
const SOURCES = /Faria|Cohen|Ferguson|Zvonimir|\bTot\b|Sher\b|Homespun|Mel Bay|[Ee]ssential|essgroove|BandBook|Sean|\(user,|[Yy]amaha|t_faria|t_books|\bbooks?\b|handout|printed|from memory|records?\b.*CHECK|Song for My Father|Killer Joe|So What|All Blues|Chameleon|Maiden Voyage|Take Five|Footprints|riffs:|\/Users\//;
const PAGES = /^\s*\d+(-\d+)?(, \d+)*([;:]| \(|\s*$)/; // a comment that is a page number
function comments(t) { // whole comments (lines that follow each other count as one) that speak of a source or of something left out
  const all = []; acorn.parse(t, { ecmaVersion: 'latest', onComment: (block, text, s, e) => all.push({ s, e, text }) });
  const own = (c) => /^[ \t]*$/.test(t.slice(t.lastIndexOf('\n', c.s - 1) + 1, c.s)), groups = [];
  for (const c of all) { const g = groups.at(-1); if (g && g.own && own(c) && /^\s*$/.test(t.slice(g.e, c.s)) && t.slice(g.e, c.s).split('\n').length === 2) { g.e = c.e; g.text += '\n' + c.text; } else groups.push({ ...c, own: own(c) }); }
  for (const g of groups.reverse()) { const pages = PAGES.test(g.text); if (!pages && !SOURCES.test(g.text)) continue;
    const text = t.slice(g.s, g.e), lines = text.split('\n'); let keep = [];
    if (!pages && lines.length > 3) { // a long one loses the sentences about it: a unit ends with a line that ends a sentence, or an empty one
      let unit = []; const end = () => { if (!SOURCES.test(unit.join('\n'))) keep.push(...unit); unit = []; }; for (const l of lines) { unit.push(l); if (/[.:)]\s*$|^\s*\/\/\s*$/.test(l)) end(); } end(); }
    t = t.slice(0, g.s).replace(keep.length ? /$^/ : /[ \t]+$/, '') + keep.join('\n').trimStart() + t.slice(g.e); }
  return t;
}
const EDIT = {
  'bass.js': (t) => { t = table(t, 'LINES', GONE.bass, NEW.bass); return table(t, 'AFTER', words('sowhat killerjoe songfather footprints allblues chameleon maiden takefive'), {}); },
  'comp.js': (t) => {
    t = between(t, '    // Zvonimir Tot', '\n  };', FIGURES, 'the printed figures');
    t = between(t, "    // The guitar's own (inst)", '\n  ];', PHRASES, "the guitar's phrases");
    t = between(t, '  var RIFFS = [', '];', '  var RIFFS = [["charleston", "late"], ["drop", "and2"], ["reverse", "chop"], ["hop", "lift"], ["wide", "one"]];', 'the riffs of a plan');
    t = between(t, '{ id: "b-rp"', '{ id: "ch-ch"', `{ id: "b-da", bars: ["drop", "answer"], w: 1.6, only: 3 }, { id: "b-wa", bars: ["wide", "around"], w: 1.5, only: 3 },\n    { id: "b-aw", bars: ["around", "answer"], w: 1.3, only: 3 },\n    { id: "ch-ch"`, 'the busy phrases');
    for (const [a, b] of [['    // Brazilian guitar: the rhythms', '    samba: '], ["    // The organ's right hand beside", '    orgChops:'], ['    // Blues guitar on the 6th', '    gtrShuffle:']]) t = between(t, a, b, b);
    t = table(t, 'GRID', GONE.comp.filter((x) => x !== 'threePush'), NEW.comp);
    t = between(t, "    // The organist's right hand for a chord", '    // A set pattern (GRID)', '    // A set pattern (GRID)', 'the organ and blues guitar parts');
    t = once(t, /^ *if \(g\.slow\) return slowOrgan\(ctx, su, g\);\n *if \(g\.deg\) return shuffleBar\(ctx, su, g\);\n/m, '');
    t = once(t, 'if (g.organ) organNotes(ctx, su, g, ctx.nextChords[0].chord, nk, 3.5); else pick(', 'pick(');
    return between(t, '        if (g.organ){ ', 'out(e1); return;\n        }\n', '', "the organ's hits");
  },
  'catalog.js': (t) => {
    for (const k of ['bass', 'comp', 'drums']) t = list(t, k, GONE[k], ENTRY[k]);
    t = list(t, 'styles', [], Object.fromEntries(Object.entries(STYLE).map(([id, d]) => [id, [null, d]])));
    t = t.replace(/ src:\{ book:"essgroove", grooves:\[[\d, ]+\] \},/g, '').replace(/ \(Jim Ferguson, All Blues for Jazz Guitar, p\. 26\.\)/, '');
    for (const k of ['bass', 'comp', 'drums']) { const i = t.indexOf('var FITS = {'), a = t.indexOf(`\n    ${k}: {`, i), b = t.indexOf('}', a); if (i < 0 || a < 0) fail('no FITS.' + k); let s = t.slice(a, b); for (const id of GONE[k]) s = once(s, new RegExp(`\\b${id}:"[^"]*",?`), '', `FITS ${k} ${id}`); t = t.slice(0, a) + s.replace(/,\s*$/, ' ') + t.slice(b); }
    t = once(t, ' gtrShuffle gtrShuffle7 gtrWalk",', '",'); t = once(t, /, organ: "orgChops [^"]*"/, '');
    return once(t, /\{ chicago: "orgChops", slowblues: "orgSlow", funk: "orgPush", funk16: "orgVamp",/, '{ slowblues: "pad",');
  },
  'drums.js': (t) => table(t, 'GROOVES', GONE.drums, NEW.drums),
  'harmony.js': (t) => between(t, '    sevenNation:', '// riffs:end\n', '', 'the song riffs').replace(/^\s*\/\/ Song riffs \(kind "song"[\s\S]*?(?=\n    guitarRiff:)/m, ''),
  'plan.js': (t) => { const a = t.indexOf('var KITS = {'), b = t.indexOf('\n  };', a); if (a < 0 || b < 0) fail('no KITS'); let s = t.slice(a, b);
    s = s.replace(/, whole: "[^"]*"/g, '').replace(/"([^"]*)"/g, (_, x) => '"' + x.split('|').filter((y, i, l) => !/^(eg\d|ym[A-Z])/.test(y) && ![...GONE.bass, ...GONE.comp, ...GONE.drums].includes(y)).join('|') + '"');
    return t.slice(0, a) + s + t.slice(b); },
};
const load = (dir) => { const g = { console, Math, Date }; g.window = g; vm.createContext(g); for (const f of words('tune-chart voicings harmony bass comp catalog drums congas drum-extras plan player')) vm.runInContext(fs.readFileSync(path.join(dir, f + '.js'), 'utf8'), g, { filename: f + '.js' }); return g; };
if (!fs.existsSync(FROM)) { console.error('there is no engines/band-full here: engines/band is as it should be'); process.exit(1); }
const out = {}; for (const f of fs.readdirSync(FROM).filter((x) => x.endsWith('.js'))) { const t = fs.readFileSync(path.join(FROM, f), 'utf8'); out[f] = comments((EDIT[f] || ((x) => x))(t)).replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n'); }
for (const f in EDIT) if (!out[f]) fail('no file ' + f);
for (const [f, t] of Object.entries(out)) { const m = /.*(Faria|Cohen|Ferguson|Zvonimir|Homespun|Mel Bay|essgroove|Sher\b|Sean|\/Users\/|Seven Nation|Satisfaction|kind":"song).*/.exec(t); if (m) fail(`${f} still says: ${m[0].trim().slice(0, 160)}`); }
fs.mkdirSync(TO, { recursive: true }); for (const f of fs.readdirSync(TO)) if (!out[f]) fs.rmSync(path.join(TO, f)); for (const [f, t] of Object.entries(out)) fs.writeFileSync(path.join(TO, f), t);
// what came out: every name that is used exists, nothing that was left out does, and no new bar is a bar of what was left out
const full = load(FROM), g = load(TO), C = g.BandCatalog, have = { bass: g.BandBass.LINES, comp: { ...g.BandComp.GRID, ...g.BandComp.FIGURES } }, bars = (d) => (!d ? [] : Array.isArray(d) ? [d] : Array.isArray(d.bars) ? [...d.bars, ...(d.three ? [d.three] : [])] : [d.bars(4)]).map((b) => b.map((h) => h[0]).join(' ')).filter((b) => b.split(' ').length > 1);
for (const k of ['bass', 'comp', 'drums']) for (const id of GONE[k]) if (C[k].some((e) => e.id === id) || have[k]?.[id]) fail(`${k} ${id} is still there`);
for (const s of C.styles) for (const [k, v] of [['bass', s.bass], ['comp', s.rhythm], ['drums', s.drums]]) for (const id of String(v).split('+')) if (!C[k].some((e) => e.id === id)) fail(`the style ${s.id} wants the ${k} ${id}`);
if (C.styles.length !== full.BandCatalog.styles.length) fail('a style is missing');
const old = { bass: full.BandBass.LINES, comp: full.BandComp.GRID };
for (const k of ['bass', 'comp']) { const was = new Map([...GONE[k], ...Object.keys(NEW[k])].flatMap((id) => bars(old[k][id]).map((b) => [b, id]))); for (const id of Object.keys(NEW[k])) for (const b of bars(have[k][id])) if (was.has(b)) fail(`the new ${k} ${id} has a bar of the old ${was.get(b)}: ${b}`); }
console.log(`engines/band: ${Object.keys(out).length} files, ${C.styles.length} styles, ${C.bass.length} bass lines, ${C.comp.length} chord rhythms, ${C.drums.length} drum grooves`);
