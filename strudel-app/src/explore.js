// SPDX-License-Identifier: AGPL-3.0-or-later
// explore.js: the panel under the code: everything there is to use, found with the filters the music site has on its long lists: a search box, a row of
// buttons for the kind, menus with ticks and live counts, Clear all. The choices are kept in this browser (localStorage explore).
import { catalog, KINDS, soundItems } from './catalog.js';
import { styleCard } from './band.js';
import { pedalCard } from './pedal-list.js';

const PAGE = 40, KEY = new URLSearchParams(location.search).has('lesson') ? 'explore-lesson' : 'explore'; // a lesson, or listen.html, leaves the app's own panel as it was
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const button = (text, fn, cls, label) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = fn; if (label) { b.setAttribute('aria-label', label); b.title = label; } return b; };

// onPick({ code, at, layer }), onHear(item) -> plays it; onHush() stops it
export function createExplore({ box, onPick, onHear, onHush }) {
  let items = catalog(), mine = items, shown = PAGE, playing = null, hits = []; const S = { q: '', kind: '', type: [], set: [], all: false };
  try { const o = JSON.parse(localStorage.getItem(KEY)) || {}; if (KINDS[o.kind]) S.kind = o.kind; for (const k of ['type', 'set']) if (Array.isArray(o[k])) S[k] = o[k].filter((x) => typeof x === 'string'); S.all = !!o.all; if (o.open === false) box.open = false; } catch { /* nothing kept */ }
  const keep = () => { try { const { q, ...o } = S; localStorage.setItem(KEY, JSON.stringify({ ...o, open: box.open })); } catch { /* not kept */ } };
  const body = el('div', 'x-body'), find = el('input', 'x-find'), kinds = el('div', 'x-pick'), bar = el('div', 'x-facets'), count = el('span', 'x-count'), list = el('ul', 'x-list'), more = button('Show more', () => { shown += PAGE * 2; draw(); }, 'x-more');
  find.type = 'search'; find.placeholder = 'Search sounds, effects, rhythms, forms'; find.setAttribute('aria-label', find.placeholder); kinds.setAttribute('role', 'group'); kinds.setAttribute('aria-label', 'Kind'); count.setAttribute('role', 'status');
  for (const [k, title] of [['', 'All'], ...Object.entries(KINDS)]) { const b = button(title, () => { S.kind = k; S.type = []; if (k && k !== 'sound') S.set = []; change(); }); b.dataset.kind = k; b.append(' ', el('span', 'x-n')); kinds.append(b); }
  const facet = (key, title) => { // a menu with ticks: any of the ticked ones
    const d = el('details', 'x-facet'), s = el('summary', null, title), pop = el('div', 'x-pop'); d.append(s, pop); d.dataset.key = key; bar.append(d);
    return { d, draw(n) { const names = Object.keys(n).filter((x) => n[x] || S[key].includes(x)).sort((a, b) => a.localeCompare(b)); for (const x of S[key]) if (!names.includes(x)) names.push(x); d.dataset.active = S[key].length ? 1 : 0; s.textContent = title + (S[key].length ? `: ${S[key].length}` : ''); d.hidden = names.length < 2 && !S[key].length; const at = pop.contains(document.activeElement) ? document.activeElement.value : null;
      pop.replaceChildren(...names.map((x) => { const l = el('label'), i = el('input'); i.type = 'checkbox'; i.value = x; i.checked = S[key].includes(x); i.onchange = () => { S[key] = i.checked ? [...S[key], x] : S[key].filter((y) => y !== x); change(); }; l.append(i, el('span', null, x), el('span', 'x-c', n[x] || 0)); return l; })); if (at) [...pop.querySelectorAll('input')].find((i) => i.value === at)?.focus(); } };
  };
  const menus = { type: facet('type', 'Type'), set: facet('set', 'Set') }, tick = el('label', 'x-toggle'), tickBox = el('input'); tickBox.type = 'checkbox'; tickBox.checked = S.all; tickBox.onchange = () => { S.all = tickBox.checked; change(); }; tick.append(tickBox, ' All of Strudel'); tick.title = "Also Strudel's own reference, in its own words. It is written for people who know some code.";
  bar.append(tick, button('Clear all', () => { Object.assign(S, { q: '', kind: '', type: [], set: [], all: false }); find.value = ''; tickBox.checked = false; change(); find.focus(); }, 'x-clear'), count);
  body.append(find, kinds, bar, list, more); box.append(body);
  document.addEventListener('click', (e) => { for (const m of Object.values(menus)) if (m.d.open && !m.d.contains(e.target)) m.d.open = false; });
  body.addEventListener('keydown', (e) => { if (e.key === 'Escape') for (const m of Object.values(menus)) if (m.d.open) { m.d.open = false; m.d.querySelector('summary').focus(); } });
  let wait = 0; find.oninput = () => { clearTimeout(wait); wait = setTimeout(() => { S.q = find.value; change(); }, 120); }; box.addEventListener('toggle', (e) => { if (e.target === box) keep(); });
  function change() { shown = PAGE; keep(); draw(); }

  // one pass; for every menu, how many each of its choices would leave
  function draw() {
    const words = S.q.toLowerCase().split(/\s+/).filter(Boolean), n = { kind: { '': 0 }, type: {}, set: {} }, on = { kind: (x) => !S.kind || x.kind === S.kind, type: (x) => !S.type.length || S.type.includes(x.type), set: (x) => !S.set.length || S.set.includes(x.set) }; hits = [];
    for (const x of mine) { if ((x.all && !S.all) || !words.every((w) => x.find.includes(w))) continue; const miss = ['kind', 'type', 'set'].filter((k) => !on[k](x)); if (!miss.length) hits.push(x); for (const k of ['kind', 'type', 'set']) if (!miss.length || (miss.length === 1 && miss[0] === k)) { if (k === 'kind') n.kind['']++; if (x[k]) n[k][x[k]] = (n[k][x[k]] || 0) + 1; } }
    if (words.length) hits = [...hits].sort((a, b) => rank(a, words) - rank(b, words));
    for (const b of kinds.children) { b.setAttribute('aria-pressed', String(b.dataset.kind === S.kind)); b.lastChild.textContent = n.kind[b.dataset.kind] || 0; } menus.type.draw(n.type); menus.set.draw(n.set);
    count.textContent = hits.length ? `${hits.length} found` : 'Nothing fits all of these. Set one of them back.'; list.replaceChildren(...hits.slice(0, shown).map(row)); more.hidden = hits.length <= shown; mark();
  }
  const rank = (x, words) => { const t = x.name.toLowerCase(); return (words.every((w) => t.includes(w)) ? 0 : 2) + (x.all ? 1 : 0); };
  const pick = (x) => onPick({ code: x.code, at: x.at, layer: x.layer });
  function row(x) {
    const li = el('li', 'x-item' + (x.kind === 'sound' ? ' x-sound' : '')), hear = button('▶', () => (playing === x ? onHush() : onHear(x)), 'x-hear', `Hear ${x.name}`), text = el('div', 'x-text'); li._x = x; text.append(x.kind === 'sound' ? el('span', 'x-name', x.name) : button(x.name, () => open(li, x), 'x-name', `More about ${x.name}`));
    if (x.kind !== 'sound') { text.append(el('span', 'x-about', x.about), el('code', null, x.code.length > 90 ? x.code.slice(0, 88).replace(/\s+/g, ' ') + '…' : x.code.replace(/\s+/g, ' '))); text.firstChild.setAttribute('aria-expanded', 'false'); } else li.title = [x.type, x.set, x.sound.versions > 1 ? `${x.sound.versions} versions: ${x.name}:0 to ${x.name}:${x.sound.versions - 1}` : ''].filter(Boolean).join(', ');
    li.append(hear, text, button('+', () => pick(x), 'x-put', `Put ${x.name} in the code`)); return li;
  }
  function open(li, x) {
    const old = li.querySelector('.x-more-box'), name = li.querySelector('.x-name'); name.setAttribute('aria-expanded', String(!old)); if (old) return old.remove();
    const b = el('div', 'x-more-box'); for (const code of x.examples || [x.hear]) { const d = el('div', 'x-ex'); d.append(el('pre', null, code), button('▶ Hear', () => onHear({ ...x, hear: code })), button('Put all of it in the code', () => onPick({ code: whole(code), at: 'layer' }))); b.append(d); }
    if (x.pedal) b.append(pedalCard(x.pedal, (code) => onPick({ code, at: 'chain' }))); if (x.key === 'style') b.append(styleCard(x.id, onPick)); li.append(b);
  }
  const whole = (code) => (/^\s*(\$|\w+)\s*:|^\s*(const|let|setcp|practice|\/\/)|\n\s*\n/m.test(code) ? code : 'layer: ' + code); // a name, so that it is heard beside the others
  const mark = () => { for (const li of list.children) { const on = li._x === playing, b = li.firstChild; b.textContent = on ? '■' : '▶'; b.setAttribute('aria-pressed', String(on)); } };
  draw();
  return { sounds(all) { mine = [...items, ...soundItems(all).map((x) => ({ ...x, find: [x.name, x.type, x.more, 'sound'].join(' ').toLowerCase() }))]; draw(); }, playing(x) { playing = x; mark(); }, state: S, get items() { return mine; }, get hits() { return hits; } };
}
