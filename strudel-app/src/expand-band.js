// SPDX-License-Identifier: AGPL-3.0-or-later
// expand-band.js: the two buttons under the code when it has a band( ).
//   Expand    the options the style chose (bass line, rhythm, drums, sounds), written into the code with their names. The band plays the same notes
//   Players   the band gets a name, and each player a line of its own, with what  mix  said about it written as .amp( ) .pedal( ) .postgain( )
//   findBand(state) -> the band( ) the cursor is in, else the first      expandBand(call) -> code      playersOut(state, call) -> [changes] or { say }
import { ensureSyntaxTree } from '@codemirror/language';
import { band, chainOfPlayer, picks, promote } from './band.js';

const quote = (s) => "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
const write = (v) => (typeof v === 'string' ? (/["\n\\]/.test(v) ? quote(v) : `"${v}"`) : Array.isArray(v) ? v.map(write).join(', ') : v && typeof v === 'object' ? `{ ${Object.entries(v).map(([k, x]) => `${/^\w+$/.test(k) ? k : quote(k)}: ${Array.isArray(x) ? `[${write(x)}]` : write(x)}`).join(', ')} }` : String(v));
const kids = (n) => { const out = []; for (let k = n.firstChild; k; k = k.nextSibling) out.push(k); return out; };
const literal = (n) => !/^(VariableName|TemplateString|CallExpression|ArrowFunction|FunctionExpression|SpreadProperty|⚠)$/.test(n.name) && !n.type.isError && kids(n).every(literal);

export function findBand(state) {
  const text = (n) => state.sliceDoc(n.from, n.to), at = state.selection.main.head, all = [], value = (n) => new Function('return (' + text(n) + ')')();
  ensureSyntaxTree(state, state.doc.length, 300)?.iterate({ enter: (ref) => {
    if (ref.name !== 'CallExpression') return; const n = ref.node, f = n.firstChild, list = n.getChild('ArgList'); if (f?.name !== 'VariableName' || text(f) !== 'band' || !list) return;
    const args = kids(list).filter((a) => !/Comment$/.test(a.name) && !'(),'.includes(a.name)); if (!args.length || args.length > 2 || (args[1] && args[1].name !== 'ObjectExpression')) return;
    const props = []; for (const p of args[1] ? kids(args[1]) : []) { if (p.name === 'SpreadProperty' || p.type.isError) return; if (p.name !== 'Property') continue; const k = p.firstChild, v = p.lastChild, plain = k !== v && literal(v); if (!/^(PropertyDefinition|String)$/.test(k.name)) return; props.push({ key: k.name === 'String' ? text(k).slice(1, -1) : text(k), src: text(p), plain, value: plain ? value(v) : undefined }); }
    const o = Object.fromEntries(props.filter((p) => p.plain).map((p) => [p.key, p.value])); all.push({ node: n, from: n.from, to: n.to, head: text(args[0]), chords: literal(args[0]) ? value(args[0]) : null, props, o, indent: /^\s*/.exec(state.doc.lineAt(n.from).text)[0] });
  } });
  return all.filter((c) => at >= c.from && at <= c.to).at(-1) || all[0] || null;
}
const objectOut = (c, lines) => { const wide = Math.max(0, ...lines.filter((x) => x[1]).map(([s]) => s.length)) + 1; return `band(${c.head}, {\n${lines.map(([s, note]) => c.indent + '  ' + (note ? (s + ',').padEnd(Math.min(wide, 40)) + ' // ' + note : s + ',')).join('\n')}\n${c.indent}})`; };
export function expandBand(c) {
  const know = picks(c.o), got = new Map(c.props.map((p) => [p.key, p])), lines = [];
  for (const k of know) { const p = got.get(k.key); got.delete(k.key); lines.push([p ? p.src : `${k.key}: ${quote(k.value)}`, k.note]); } for (const p of got.values()) lines.push([p.src]);
  return objectOut(c, lines);
}
export function playersOut(state, c) {
  const text = (a, b) => state.sliceDoc(a, b), tree = ensureSyntaxTree(state, state.doc.length, 300), names = new Set(), uses = []; const mixProp = c.props.find((p) => p.key === 'mix'); if (mixProp && !mixProp.plain) return { say: 'The mix has names of your own in it, so it cannot be written out.' };
  const { o, mix } = promote(c.o), who = (() => { const { mix: m, ...rest } = o; for (const x of [c.chords, 'C | Am | Dm | G7']) { if (x == null) continue; try { return band(x, x === c.chords ? rest : { ...rest, sections: undefined, form: undefined, stops: undefined }).players(); } catch { /* the code is not finished */ } } return []; })(); if (!who.length) return { say: 'The band does not play yet. Press Play and read what is missing.' };
  const top = (n) => { while (n.parent?.parent) n = n.parent; return n; }, decl = c.node.parent?.name === 'VariableDeclaration' ? c.node.parent : null; let name = decl ? text(decl.getChild('VariableDefinition').from, decl.getChild('VariableDefinition').to) : null;
  tree.iterate({ enter: (r) => { if (/^(VariableName|VariableDefinition)$/.test(r.name)) names.add(text(r.from, r.to)); if (r.name === 'Label') names.add(text(r.from, r.to)); if (name && r.name === 'VariableName' && text(r.from, r.to) === name) { const n = r.node, p = n.parent, prop = p?.name === 'MemberExpression' && p.lastChild.name === 'PropertyName' ? text(p.lastChild.from, p.lastChild.to) : null, arg = p?.name === 'ArgList' && p.parent?.firstChild?.name === 'MemberExpression' ? text(p.parent.firstChild.lastChild.from, p.parent.firstChild.lastChild.to) : null; if (prop !== 'part' && arg !== 'over') uses.push(n); } } });
  const free = (list) => list.find((x) => !names.has(x)) ?? list.at(-1) + names.size; if (!name) name = free(['b', 'players', 'theBand']); else if (!uses.length && !mix) return { say: `The players have lines of their own already: ${name}.part('bass').` };
  const rest = [...c.props.filter((p) => p.key !== 'mix' && !(p.key in { on: 1, bassOn: 1 })), ...['on', 'bassOn'].filter((k) => o[k] != null || c.props.some((p) => p.key === k)).map((k) => ({ src: o[k] != null ? `${k}: ${quote(o[k])}` : c.props.find((p) => p.key === k).src }))], multi = rest.some((p) => p.src.includes('\n')) || rest.map((p) => p.src).join(', ').length > 90;
  const call = !rest.length ? `band(${c.head})` : multi ? objectOut(c, rest.map((p) => [p.src])) : `band(${c.head}, { ${rest.map((p) => p.src).join(', ')} })`, off = (p) => !!mix?.[p]?.mute, line = (p, more = '') => `${name}.part('${p}')` + (mix?.[p] ? chainOfPlayer(p, mix[p]).map(([m, a]) => `.${m}(${a.map(write).join(', ')})`).join('') : '') + more;
  const out = (site) => { // the place where the whole band plays becomes one line a player
    let e = site; while (e.parent && ((e.parent.name === 'MemberExpression' && e.parent.firstChild.from === e.from) || (e.parent.name === 'CallExpression' && e.parent.firstChild.from === e.from && e.parent.firstChild.to === e.to))) e = e.parent; const more = text(site.to, e.to), st = e.parent?.name === 'ExpressionStatement' ? e.parent : null, lab = st?.parent?.name === 'LabeledStatement' ? st.parent : null;
    if (lab && lab.parent.name === 'Script') { const mark = text(lab.firstChild.from, lab.firstChild.to), hush = mark[0] === '_'; return { from: lab.from, to: e.to, insert: who.map((p) => { const l = names.has(p) && mark !== p ? free([p + '2', p + 'Too']) : p; names.add(l); return `${hush || off(p) ? '_' : ''}${l}: ${line(p, more)}`; }).join('\n') }; }
    const pad = /^\s*/.exec(state.doc.lineAt(site.from).text)[0]; const on = who.filter((p) => !off(p)); return { from: site.from, to: site.to, insert: `stack(\n${who.map((p) => `${pad}  ${off(p) ? '// ' : ''}${line(p)}${p === on.at(-1) ? '' : ','}`).join('\n')}\n${pad})` };
  };
  if (decl) return [{ from: c.from, to: c.to, insert: call }, ...uses.map(out)];
  const s = top(c.node), site = out(c.node), def = `const ${name} = ${call}\n`; return site.from === s.from ? [{ ...site, insert: def + site.insert }] : [{ from: s.from, to: s.from, insert: def }, site];
}
export function createBandBar({ box, view, say, started }) {
  const label = document.createElement('span'), button = (text, title, does) => { const b = document.createElement('button'); b.textContent = text; b.title = title; b.onclick = () => { const c = findBand(view.state); if (!c) return; try { does(c); } catch (e) { say(e.message, true); } }; return b; };
  const change = (changes, from, text) => { view.dispatch({ changes, scrollIntoView: true, userEvent: 'input' }); view.focus(); say(text + (started() ? ' Change something and press Update.' : '')); };
  box.append(label, ' ', button('Expand', 'Write what the style chose into the code: the bass line, the rhythm of the chords, the drums, the sounds', (c) => { const code = expandBand(c); if (code === view.state.sliceDoc(c.from, c.to)) return say("Everything the style chose is in the code."); change({ from: c.from, to: c.to, insert: code }, c.from, 'What the style chose is in the code.'); }), ' ',
    button('Players', 'Give each player a line of its own in the code', (c) => { const r = playersOut(view.state, c); if (r.say) return say(r.say); change(r, c.from, 'Each player has a line of its own.'); }));
  let timer; const draw = () => { const c = findBand(view.state); box.hidden = !c; if (c) label.textContent = `Band: ${c.o.style ?? 'swing'}`; }; draw(); return () => { clearTimeout(timer); timer = setTimeout(draw, 150); };
}
