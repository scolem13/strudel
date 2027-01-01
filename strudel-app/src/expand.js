// SPDX-License-Identifier: AGPL-3.0-or-later
// expand.js: ambient('Gentle storm') with every setting that matters written out in the code, and back again.
//   find(state) -> the ambient('…') or a.go('…') the cursor is in, else the first: { from, to, name, props, go }, or null
//   expand(call) -> code. A part that is silent gets only its level: raise it and expand again for the rest. What is in the code already stays as it is written.
//   shorten(call) -> code with only what differs from the preset
import { ensureSyntaxTree } from '@codemirror/language';
import { ambientInfo, settingsOf } from './ambient.js';

const NOTE = ['C', '_D', 'D', '_E', 'E', 'F', '^F', 'G', '_A', 'A', '_B', 'B'];
const noteName = (m) => { const p = NOTE[((m % 12) + 12) % 12], o = Math.floor(m / 12) - 5; return o > 0 ? p.toLowerCase() + "'".repeat(o - 1) : p + ','.repeat(-o); }; // ABC: 60 is C
const quote = (s) => "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
const write = (v) => (typeof v === 'string' ? quote(v) : Array.isArray(v) ? `[${v.map(write).join(', ')}]` : String(typeof v === 'number' ? +v.toPrecision(6) : v));
const range = (n) => +n.toPrecision(3);
const same = (a, b) => { const k = new Set([...Object.keys(a), ...Object.keys(b)]); for (const x of k) if (a[x] !== b[x] && !(Math.abs(a[x] - b[x]) <= 1e-5 * Math.max(1, Math.abs(a[x])))) return false; return true; };

export function find(state) {
  const text = (n) => state.sliceDoc(n.from, n.to), at = state.selection.main.head, all = [];
  ensureSyntaxTree(state, state.doc.length, 300)?.iterate({ enter: (ref) => {
    if (ref.name !== 'CallExpression') return; const n = ref.node, f = n.firstChild, list = n.getChild('ArgList'); if (!f || !list) return;
    const go = f.name === 'MemberExpression' && f.lastChild?.name === 'PropertyName' && text(f.lastChild) === 'go'; if (!go && !(f.name === 'VariableName' && text(f) === 'ambient')) return;
    const args = []; for (let a = list.firstChild; a; a = a.nextSibling) { if (/Comment$/.test(a.name) || '(),'.includes(a.name)) continue; args.push(a); }
    if (args.length > 2 || (go && !args.length) || (args[0] && args[0].name !== 'String') || (args[1] && args[1].name !== 'ObjectExpression')) return;
    const props = []; for (let p = args[1]?.firstChild; p; p = p.nextSibling) {
      if (p.name === 'SpreadProperty' || p.name === '⚠') return; if (p.name !== 'Property') continue;
      const k = p.firstChild, v = p.lastChild; if (!/^(PropertyDefinition|String|Number)$/.test(k.name)) return;
      const raw = text(v), src = v.name === 'ArrayExpression' ? raw.replace(/\/\/[^\n]*/g, '') : raw, plain = (v.name === 'String' && src[0] === "'") || (/^[-\d.eE\s,[\]]+$/.test(src) && !/^[eE]/.test(src)); // a pattern or a sum stays as written and is not worked out here
      props.push({ key: k.name === 'String' ? text(k).slice(1, -1) : text(k), src: text(p), plain, value: plain ? new Function('return ' + src)() : undefined });
    }
    all.push({ from: n.from, to: n.to, head: text(f), name: args[0] ? new Function('return ' + text(args[0]))() : ambientInfo().presets[0], props, go, indent: /^\s*/.exec(state.doc.lineAt(n.from).text)[0] });
  } });
  return all.filter((c) => at >= c.from && at <= c.to).at(-1) || all[0] || null;
}
const literal = (props) => Object.fromEntries(props.filter((p) => p.plain && !['over', 'hold'].includes(p.key)).map((p) => [p.key, p.value]));

export function expand(call) {
  const { knobs } = ambientInfo(), v = settingsOf(call.name, literal(call.props)), left = new Map(call.props.map((p) => [p.key, p])), out = [], has = (k) => call.props.some((p) => p.key === k), any = (re) => call.props.some((p) => re.test(p.key));
  const line = (key, value, note) => { const p = left.get(key); left.delete(key); out.push({ text: p ? p.src : `${/^\w+$/.test(key) ? key : quote(key)}: ${value}`, note }); };
  const knob = (k, name) => {
    const d = knobs[k]; if (!d || (v[k] == null && !has(k))) return; let value = write(v[k]), note = name || d.name;
    if (d.opts) { const label = (o) => (/^[-\d.,]*$/.test(o[0]) ? o[1] : o[0]), one = d.opts.find((o) => o[0] === v[k]); if (one && !has(k)) value = quote(label(one)); const all = d.opts.map(label), s = all.join(', '); note += ': ' + (s.length < 90 ? s : all.slice(0, 6).join(', ') + ' … (all of them under Ambient Generator)'); }
    else note += `, ${range(d.min)} to ${range(d.max)}`;
    line(k, value, note);
  };
  const part = (title, level, rest) => { out.push({ head: title }); knob(level); if (v[level] > 0 || left.has(level) || (has(level) && !call.props.find((p) => p.key === level).plain)) rest(); };
  const sends = (x) => ['D', 'R', 'E', 'F'].forEach((t) => { if (t !== 'F' || v.f2 !== 'off') knob(`sd${x}${t}`); });
  const noteList = (key, title) => { if (typeof v[key] === 'string' && v[key]) line(key, write(v[key]), title); };

  if (!call.go) line('over', 2, 'seconds each change takes'); else if (has('over')) line('over'); if (has('hold')) line('hold');
  line('volume', 1, 'the whole generator, 0 to 4'); knob('key'); knob('mode');
  part('Tape loops', 'loopsLvl', () => {
    ['inst', 'btype', 'oct', 'loops', 'density', 'spread', 'pace'].forEach((k) => { if (k !== 'btype' || v.inst === 'cbell' || Array.from({ length: v.loops }, (_, i) => v[`loop:${i + 1}:inst`]).includes('cbell')) knob(k); });
    if (has('notes')) line('notes');
    for (let i = 1; i <= v.loops; i++) { const k = `loop:${i}:`; line(k + 'lvl', write(v[k + 'lvl']), `level of loop ${i}, 0 to 2`); line(k + 'inst', write(v[k + 'inst']), i > 1 ? 'its instrument' : 'its instrument: same (as inst above), dvoice, ' + knobs.inst.opts.map((o) => o[0]).filter((o) => !['same', 'dvoice'].includes(o)).join(', ')); if (v[k + 'oct']) line(k + 'oct', write(v[k + 'oct']), 'its octave, -2 to 2');
      if (v[k + 'set'] && !has('notes')) { line(k + 'set', write(v[k + 'set']), 'its notes, in half steps from the key note'); line(k + 'ord', write(v[k + 'ord']), 'random, written'); if (v[k + 'vel']) line(k + 'vel', write(v[k + 'vel']), 'how loud each note is'); } }
    sends('Loops');
  });
  if (Object.entries(v).some(([k, x]) => /:inst$/.test(k) && x === 'dvoice' && +k.split(':')[1] <= v.loops) || v.inst === 'dvoice' || v.cellInst === 'dvoice') { out.push({ head: 'Drone voice, for loops' }); ['dvWave', 'dvA', 'dvH', 'dvR', 'dvCut', 'dvLvl'].forEach((k) => knob(k)); }
  part('Drone', 'drone', () => {
    knob('dtype'); if (has('chord')) line('chord');
    else if (has('voices')) line('voices'); else if (!any(/^voice:/) && !call.props.some((p) => ['dtype', 'key'].includes(p.key) && !p.plain)) {
      const root = 41 + ((+v.key - 5 + 12) % 12), rows = []; for (let j = 1; `voice:${j}:st` in v; j++) { const x = ['st', 'ct', 'lvl', 'r', 'h'].map((f) => v[`voice:${j}:${f}`] ?? 0); while (x.length > 3 && !x.at(-1)) x.pop(); rows.push([`  ${write(x)},`, noteName(root + x[0])]); }
      if (rows.length) out.push({ block: ['voices: [', 'each note: half steps from the key note, cents, level'], rows, end: ']' });
    }
    ['ddet', 'jiHz', 'wtPos', 'wtMove', ...(v.dtype === 'bell' ? ['wtAge'] : []), 'wtHarm', 'wtCut', 'room'].forEach((k) => knob(k)); sends('Drone');
  });
  for (const n of [2, 3]) if (v['drone' + n] != null) part(`Drone ${n}`, 'drone' + n, () => { ['type', 'ddet', 'pos', 'move', 'harm', 'cut'].forEach((k) => knob(`d${n}${k}`)); noteList('dl:' + n, 'its notes: half steps, cents, level'); });
  part('Noise', 'noise', () => {
    ['color', 'swell', 'rate'].forEach((k) => knob(k)); if (has('eq') || !any(/^eq:/)) line('eq', write(Array.from({ length: 10 }, (_, i) => v['eq:' + i])), 'ten bands from low to high, -18 to 18 dB'); sends('Noise');
  });
  for (const n of [2, 3, 4]) if (v['noise' + n] != null) part(`Noise ${n}`, 'noise' + n, () => { ['color', 'swell', 'rate'].forEach((k) => knob(`n${n}${k}`)); noteList('nl:' + n, 'its ten bands, -18 to 18 dB'); });
  part('Cell', 'cell', () => {
    noteList('cell:notes', 'its notes: half steps from the key note, colon, length'); for (const k of Object.keys(knobs)) { if (!/^cell./.test(k)) continue; if (/^cellEuc[KR]$/.test(k) && !v.cellEucN) continue; if (/^cell(Lock|Range|Len)$/.test(k) && v.cellSrc === 'written') continue; knob(k); } sends('Cell');
  });
  part('Wind chimes', 'chimes', () => { ['chTune', 'chLow', 'chHard', 'chRing', 'chLevel', 'chWidth'].forEach((k) => knob(k)); sends('Chimes'); });
  part('Struck bell', 'sbEvery', () => { ['sbLvl', 'sbKind', 'sbPitch', 'sbNote', 'sbVary', 'sbHard'].forEach((k) => knob(k)); sends('Bell'); });
  part('Long piece', 'jumpLvl', () => ['jumpInst', 'jumpN', 'jumpEvery', 'jumpOct', 'jumpFrom'].forEach((k) => knob(k)));
  out.push({ head: 'Effects' }); ['verb', 'decay', 'echo', 'fb', 'sdEchoR', 'drive', 'bright', 'shim', ...(v.shim > 0 ? ['shimI', 'shimT'] : []), 'f2', ...(v.f2 !== 'off' ? ['f2mix', 'f2time', 'f2fb', 'f2int', 'sdFancyR'] : []), 'taMix', ...(v.taMix > 0 ? Object.keys(knobs).filter((k) => /^ta[A-Z]/.test(k) && k !== 'taMix') : []), 'wear', ...(v.wear > 0 ? ['wearDark', 'wearDrop'] : [])].forEach((k) => knob(k));
  const routes = Object.keys(v).filter((k) => /^lfo:/.test(k)); if (routes.length) {
    out.push({ head: 'Slow movements (LFOs)' }); knob('lfoAmt'); const names = Object.fromEntries((ambientInfo().w.modTargets || []).map((t) => [t.k, t.label]));
    for (let i = 0; i < 8; i++) { const mine = routes.filter((k) => k.startsWith(`lfo:${i + 1}>`)); if (!mine.length) continue; [['s', 'shape'], ['r', 'seconds for one cycle'], ['p', 'starts at'], ['u', 'moves']].forEach(([x, t]) => knob(`l${i}${x}`, `LFO ${i + 1}, ${t}`)); mine.forEach((k) => line(k, write(v[k]), `how far LFO ${i + 1} moves ${names[k.split('>')[1]] || k.split('>')[1]}, -3 to 3`)); }
  }
  if (left.size) { out.push({ head: 'Also set' }); for (const k of [...left.keys()]) line(k); }

  const pad = call.indent + '  ', rows = []; for (const x of out) {
    if (x.head) rows.push(`${pad}// ** ${x.head}`); else if (x.block) { rows.push(`${pad}${x.block[0]} // ${x.block[1]}`); x.rows.forEach(([a, b]) => rows.push(`${pad}${a} // ${b}`)); rows.push(`${pad}${x.end},`); } else rows.push(`${pad}${x.text},${x.note ? ' // ' + x.note : ''}`);
  }
  return `${call.head}(${quote(call.name)}, {\n${rows.join('\n')}\n${call.indent}})`;
}

export function shorten(call) {
  let keep = [...call.props]; const set = (list) => settingsOf(call.name, literal(list)), want = set(keep); // whatever can go without a change in the sound goes
  for (let more = true; more;) { more = false; for (const p of [...keep]) {
    if (!p.plain || p.key === 'hold') continue; if (p.key === 'over' ? call.go || p.value !== 2 : p.key === 'volume' ? +p.value !== 1 : false) continue;
    const rest = keep.filter((q) => q !== p); if ((p.key === 'over' || p.key === 'volume' || same(set(rest), want)) && !(/^(chord|voices|voice:)/.test(p.key) && rest.some((q) => q.key === 'dtype' && !q.plain))) { keep = rest; more = true; }
  } }
  return `${call.head}(${quote(call.name)}${keep.length ? `, { ${keep.map((p) => (Array.isArray(p.value) ? p.src.slice(0, p.src.indexOf(':') + 1) + ' ' + write(p.value) : p.src)).join(', ')} }` : ''})`;
}

// the line under the code: which one, and the two buttons
export function createExpandBar({ box, view, say, started }) {
  const label = document.createElement('span'), button = (text, title, does) => { const b = document.createElement('button'); b.textContent = text; b.title = title; b.onclick = () => change(does, text); return b; };
  const change = (does, text) => {
    const c = find(view.state); if (!c) return; let code; try { code = does(c); } catch (e) { return say(e.message, true); }
    const was = view.state.sliceDoc(c.from, c.to); if (code === was) return say(text === 'Expand' ? 'Every setting in use is in the code.' : 'It is as short as it can be.');
    view.dispatch({ changes: { from: c.from, to: c.to, insert: code }, selection: { anchor: c.from }, scrollIntoView: true, userEvent: 'input' }); view.focus();
    say(text === 'Expand' ? `Every setting in use is in the code.${started() ? ' Change one and press Update.' : ''}` : 'Only what differs from the preset is left.');
  };
  box.append(label, ' ', button('Expand', 'Write every setting of this preset into the code', expand), ' ', button('Shorten', 'Leave only what differs from the preset. Comments among the settings go too; Undo brings them back', shorten));
  let timer; const draw = () => { const c = find(view.state); box.hidden = !c; if (c) label.textContent = `${c.go ? 'Step' : 'Ambient Generator'}: ${c.name}`; };
  draw(); return () => { clearTimeout(timer); timer = setTimeout(draw, 150); };
}
