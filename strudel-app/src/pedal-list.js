// SPDX-License-Identifier: AGPL-3.0-or-later
// pedal-list.js: one pedal with its presets, buttons and knobs; a press puts it in the code.

const el = (tag, text, cls) => { const x = document.createElement(tag); if (text != null) x.textContent = text; if (cls) x.className = cls; return x; };
const short = (v) => String(Math.round(v * 1000) / 1000);
const quote = (s) => "'" + s.replace(/'/g, "\\'") + "'";

export function pedalCard(p, onPick) {
    const card = el('div', null, 'x-card'), table = el('table'), head = el('tr'), button = (text, code) => { const b = el('button', text); b.title = code; b.onclick = () => onPick(code); return b; };
    if (Object.keys(p.presets).length) { card.append(el('h3', 'Presets')); for (const k of Object.keys(p.presets)) card.append(button(k, `.pedal("${p.id}", ${quote(k)})`)); }
    if (p.buttons.length) { card.append(el('h3', 'Its buttons, as { press: "…" }')); for (const k of p.buttons) card.append(button(k, `.pedal("${p.id}", { press: "<${k} ~>" })`)); }
    for (const t of ['In the code', 'Knob', 'From, to', 'Unless you say']) head.append(el('th', t)); table.append(head);
    for (const k of p.params) { const r = el('tr'); r.append(el('td', k.id), el('td', k.name || ''), el('td', k.opts ? k.opts.map((o, i) => `${i} ${o}`).join(', ') : `${short(k.min ?? 0)} to ${short(k.max ?? 1)}${k.unit ? ' ' + k.unit : ''}`), el('td', k.opts ? k.opts[k.def ?? 0] : short(k.def ?? 0))); table.append(r); }
    card.append(el('h3', 'Knobs'), table);
    return card;
}
