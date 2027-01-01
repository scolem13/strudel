// SPDX-License-Identifier: AGPL-3.0-or-later
// presets.js: a sound with its amp, pedals and knobs under one name.
//   rig('my organ', (x) => x.s("hammond").drawbars("888000000").leslie("fast"))      what the name means, in this piece
//   note("[c4,e4,g4]").rig("my organ")      b.part('chords').rig("<clean dirty>")    used on any notes; names of one word can go in a pattern
// "Keep" (the bar under the code) puts a rig in this browser, for every piece. A rig in the code comes before a kept one of the same name, and never
// replaces it by itself. A link takes the kept rigs it needs along, as lines of code.
import { isPattern, silence, stack } from '@strudel/core';
import { mini } from '@strudel/mini';
import { transpiler } from '@strudel/transpiler';
import { Pattern } from '@strudel/core';
import { ensureSyntaxTree } from '@codemirror/language';

const KEY = 'rigs', here = new Map(), made = new Map(), words = (x) => (isPattern(x) ? x.firstCycle(true).map((h) => [h.value].flat().join(':')).join(' ') : String(x)).trim();
export const kept = () => { try { const o = JSON.parse(localStorage.getItem(KEY) || '{}'); return o && typeof o === 'object' ? o : {}; } catch { return {}; } };
const store = (o) => { made.clear(); localStorage.setItem(KEY, JSON.stringify(o)); };
export const keep = (name, code) => store({ ...kept(), [name]: code }), forget = (name) => { const o = kept(); delete o[name]; store(o); };
export const beginRigs = () => here.clear(); // each time the code is run
export const rigNames = () => [...new Set([...here.keys(), ...Object.keys(kept())])];
export function rig(name, does) {
  const n = words(name ?? ''); if (!n || typeof does !== 'function') throw new Error("rig( ) needs a name and what to do: rig('my organ', (x) => x.s(\"hammond\").leslie(\"fast\")). To use it: .rig(\"my organ\")");
  here.set(n, does); return silence;
}
function fromStore(name) { // a kept rig is code: run it once, without its places, which belong to another text
  const code = kept()[name]; if (code == null) return null; if (made.has(name)) return made.get(name); let got = null;
  const { output } = transpiler(code, { wrapAsync: false, addReturn: false, emitMiniLocations: false, emitWidgets: false }); new Function('rig', 'm', output)((_, does) => { got = does; return silence; }, (s) => mini(s).withContext(() => ({}))); made.set(name, got); return got;
}
let depth = 0;
const use = (name, pat) => {
  const does = here.get(name) ?? fromStore(name); if (!does) { const all = rigNames(); throw new Error(`There is no rig called "${name}". ${all.length ? 'Rigs: ' + all.join(', ') + '. ' : ''}To make one, write above this line: rig('${name}', (x) => x.s("sawtooth").amp("tweed"))`); }
  if (depth > 20) throw new Error(`The rig "${name}" uses itself`); depth++; try { const r = does(pat); if (!isPattern(r)) throw new Error(`The rig "${name}" must give a sound back: (x) => x.s("hammond")`); return r; } finally { depth--; }
};
Pattern.prototype.rig = function (name) {
  if (!isPattern(name)) return use(words(name ?? ''), this);
  const whole = words(name), all = [...new Set(name.queryArc(0, 16).map((h) => [h.value].flat().join(':')))], known = rigNames(); if (!all.every((x) => known.includes(x)) && (known.includes(whole) || (all.length > 1 && !all.some((x) => known.includes(x))))) return use(whole, this); // "my organ" is one name
  return all.length === 1 ? use(all[0], this) : stack(...all.map((n) => use(n, this.mask(name.fmap((x) => [x].flat().join(':') === n)))));
};
const str = (code, n) => (n?.name === 'String' ? code.slice(n.from + 1, n.to - 1) : null), args = (list) => { const out = []; for (let k = list?.firstChild; k; k = k.nextSibling) if (!/Comment$/.test(k.name) && !'(),'.includes(k.name)) out.push(k); return out; };
function calls(state) { // rig('name', …) and .rig("name") in the code
  const code = state.sliceDoc(), out = []; ensureSyntaxTree(state, code.length, 300)?.iterate({ enter: (r) => { if (r.name !== 'CallExpression') return; const n = r.node, f = n.firstChild, a = args(n.getChild('ArgList')), own = f.name === 'VariableName' && code.slice(f.from, f.to) === 'rig', on = f.name === 'MemberExpression' && f.lastChild.name === 'PropertyName' && code.slice(f.lastChild.from, f.lastChild.to) === 'rig', name = str(code, a[0]); if ((!own && !on) || name == null) return; out.push({ name, own, from: own ? n.from : f.lastChild.from, to: n.to, code: own ? code.slice(n.from, n.to) : null }); } }); return out;
}
// the code with the kept rigs it uses, for a link
export function withRigs(state) { const all = calls(state), mine = kept(), has = new Set(all.filter((c) => c.own).map((c) => c.name)), need = [...new Set(all.filter((c) => !c.own).flatMap((c) => (c.name in mine ? [c.name] : c.name.split(/[\s<>\[\]]+/))))].filter((n) => n in mine && !has.has(n)); return need.map((n) => mine[n] + '\n').join('') + (need.length ? '\n' : '') + state.sliceDoc(); }
export function createRigBar({ box, view, say, changed }) {
  const el = (tag, t, title, does) => { const e = document.createElement(tag); e.textContent = t; if (title) e.title = title; if (does) e.onclick = () => { does(); changed(); draw(); }; return e; };
  function draw() {
    const at = view.state.selection.main.head, c = calls(view.state).filter((x) => at >= x.from && at <= x.to).at(-1), mine = kept(), name = c?.name; box.hidden = !c || (!c.own && !(name in mine)); if (box.hidden) return;
    const gone = () => { const was = mine[name]; forget(name); say(`"${name}" is no longer kept in this browser.`); return was; };
    if (c.own) box.replaceChildren(el('span', `Rig: ${name}`), ' ', mine[name] === c.code ? el('span', 'kept in this browser', null) : el('button', name in mine ? 'Keep this version' : 'Keep', 'Keep it in this browser, for your other pieces', () => { keep(name, c.code); say(`Kept. In any piece: .rig("${name}")`); }), ...(name in mine ? [' ', el('button', 'Forget', 'Take it out of this browser. The code here stays', gone)] : []));
    else box.replaceChildren(el('span', `Rig: ${name}, kept in this browser`), ' ', el('button', 'Write it here', 'Put what the name means at the top of the code, to change it', () => view.dispatch({ changes: { from: 0, insert: mine[name] + '\n\n' }, userEvent: 'input' })), ' ', el('button', 'Forget', 'Take it out of this browser', gone));
  }
  let timer; draw(); return () => { clearTimeout(timer); timer = setTimeout(draw, 150); };
}
