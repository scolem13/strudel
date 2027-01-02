// SPDX-License-Identifier: AGPL-3.0-or-later
// view.js: the panel under the code: a summary of each groove, a grid of what is playing, and the notation.
// It reads the pattern the code made, so it shows what is heard: grooves, typed patterns, .fast(2) and all. One cycle is one bar.
import { valueToMidi } from '@strudel/core';
import { LESSON } from './lesson.js';
import { grooveInfo, grooveNames } from './grooves.js';
import { shownIn } from './practice.js';

const PIECES = { kick: 'kick', bd: 'kick', snare: 'snare', sd: 'snare', hat: 'hatClosed', hh: 'hatClosed', oh: 'hatOpen', rim: 'rim', cp: 'clap', clap: 'clap', rd: 'ride', cr: 'crash', ht: 'tomHi', mt: 'tomMid', lt: 'tomLo', cb: 'cowbell', tb: 'tamb' };
const piece = (s) => PIECES[s] ?? (s.startsWith('band_') && globalThis.BandNotation.drumWritten(s.slice(5)) ? s.slice(5) : null), plain = (s) => s.replace(/^band_/, '');
const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const LOOK = LESSON ? 64 : 16, PAGE = 4; // bars searched for a repeat; bars shown at a time when there is none
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

// the notes that start in bars from..to: { start, len (bars), s, midi, groove, part }
function read(pattern, from, to) {
  return pattern.queryArc(from, to).filter((h) => h.hasOnset() && h.value && typeof h.value === 'object' && !h.value.click && !h.value.press && !h.value.control).map((h) => {
    const v = h.value, pitched = v.note != null || v.freq != null;
    return { start: h.whole.begin.valueOf(), len: h.duration.valueOf(), s: v.s ?? 'triangle', midi: pitched ? Math.round(valueToMidi(v, 60)) : null, groove: v.groove, part: v.part, layer: v.layer, v: Math.max(.05, Math.min(1, (v.velocity ?? 1) * Math.min(1.2, v.gain ?? .8) * (v.postgain ?? 1))), swung: !!v.feel && !v.feel.even && !v.feel.compound && globalThis.BandPlayer.swingAt(v.feel.sw, 120).s > .51 };
  }).filter((e) => !['-', '~', '_'].includes(e.s) && e.start >= from - 1e-9 && e.start < to - 1e-9);
}

function period(events) {
  const sig = Array.from({ length: LOOK }, () => []);
  for (const e of events) { const b = Math.floor(e.start + 1e-9); sig[b].push([(e.start - b).toFixed(4), e.len.toFixed(4), e.s, e.midi, e.groove, e.part].join()); }
  const s = sig.map((x) => x.sort().join('|'));
  return [1, 2, 3, 4, 6, 8].find((p) => s.every((x, i) => i + p >= LOOK || x === s[i + p])) ?? null;
}

export function createView({ box, getPattern, now, onUnpack, onRepack, copyOf, isUsed, session = () => null }) {
  const bar = el('div', 'v-bar'), chips = el('div', 'v-chips'), note = el('p', 'v-note'), grid = el('div', 'v-grid'), score = el('div', 'v-score');
  const on = { grid: true, score: true }, state = { meter: '4/4', lights: [], per: 1, from: 0, bars: 0, repeats: false, lit: -1, map: [], rects: [] };
  const toggle = (key, text, target) => { const l = el('label'), i = el('input'); i.type = 'checkbox'; i.checked = true; i.onchange = () => { on[key] = i.checked; target.hidden = !i.checked; draw(); }; l.append(i, ' ' + text); return l; };
  const pick = el('select'), lab = el('label', '', 'Meter '); lab.title = 'How one cycle is written. It does not change the sound.';
  for (const m of ['4/4', '3/4', '2/4', '6/8', '12/8', '5/4', '7/8']) pick.append(new Option(m));
  pick.onchange = () => { state.meter = pick.value; draw(); }; lab.append(pick);
  bar.append(toggle('grid', 'Grid', grid), toggle('score', 'Notation', score), lab);
  box.append(bar, chips, note, grid, score);
  grid.tabIndex = 0; grid.setAttribute('role', 'region'); grid.setAttribute('aria-label', 'Grid of the notes');

  function drawChips() {
    chips.replaceChildren(...grooveNames().map((name) => {
      const g = grooveInfo(name), c = el('span', 'v-chip'); c.append(el('strong', '', name), ` ${count(g.bars, 'bar')}: ${g.names.join(', ')} `);
      const copy = copyOf(name); // null | 'same' | 'edited': the code holds the notes themselves, from Unpack
      if (copy) {
        c.append(copy === 'edited' ? '· the code has your edited copy ' : '· unpacked in the code ');
        const b = el('button', '', 'Use the groove'); b.title = `Put groove("${name}") back in the code in place of the notes`; b.setAttribute('aria-label', `Use the groove ${name} by name`); b.onclick = () => onRepack(name); c.append(b);
      } else if (!isUsed(name)) c.append('· not in the code'); else if (g.open) { const b = el('button', '', 'Unpack'); b.title = 'Replace the name in the code with the notes, to edit them'; b.setAttribute('aria-label', `Unpack ${name}`); b.onclick = () => onUnpack(name); c.append(b); }
      return c;
    }));
  }

  function rowsOf(events) {
    const rows = new Map();
    for (const e of events) {
      const key = [e.groove, e.part, e.s, e.midi == null].join('|');
      if (!rows.has(key)) rows.set(key, { name: e.part && e.midi != null ? e.part : plain(e.s), s: e.s, groove: e.groove, pitched: e.midi != null, events: [] });
      rows.get(key).events.push(e);
    }
    const twice = (n) => [...rows.values()].filter((r) => r.name === n).length > 1, again = [...rows.values()].filter((r) => twice(r.name));
    for (const r of again) if (r.groove) r.name = `${r.groove} ${r.name}`; // one part from two grooves
    const mid = (r) => r.events.reduce((a, e) => a + e.midi, 0) / r.events.length;
    return [...rows.values()].sort((a, b) => a.pitched - b.pitched || (a.pitched ? mid(b) - mid(a) : 0)); // drums, then high to low
  }

  function drawGrid(rows) { // in lines of as many bars as there is room for
    const M = globalThis.NotesAbc.meter(state.meter), sub = M.comp ? 6 : M.tick === 6 ? 2 : 4, room = Math.max(1, Math.floor(((grid.clientWidth || 800) - 88) / 160)), per = state.per = [1, 2, 4, 8].filter((n) => n <= room).pop(); state.lights = []; grid.replaceChildren();
    const tallOf = new Map(rows.map((r) => { const at = new Map(); for (const e of r.events) { const k = e.start.toFixed(5); at.set(k, (at.get(k) || 0) + (e.midi != null)); } return [r, Math.max(1, ...at.values())]; }));
    for (let first = 0; first < state.bars; first += per) {
      const n = Math.min(per, state.bars), from = state.from + first, to = Math.min(from + per, state.from + state.bars), table = el('div', 'v-table');
      table.style.setProperty('--bars', n); table.style.setProperty('--beats', M.beats); table.style.setProperty('--subs', M.beats * sub);
      const head = el('div', 'v-row v-head'), nums = el('div', 'v-lane'); head.append(el('span', 'v-name', 'Bar'), nums);
      for (let b = from; b < to; b++) for (let k = 0; k < M.beats; k++) { const x = el('span', k ? 'v-beat' : 'v-beat v-first', k ? k + 1 : b + 1); x.style.left = ((b - from + k / M.beats) / n) * 100 + '%'; nums.append(x); }
      table.append(head);
      for (const r of rows) {
        const row = el('div', 'v-row'), lane = el('div', 'v-lane'), at = new Map();
        for (const e of r.events) { const len = r.pitched ? e.len : 1 / (M.beats * sub); if (e.start >= to - 1e-9 || (e.start < from - 1e-9 && e.start + len <= from + 1e-9)) continue; const k = e.start.toFixed(5); if (!at.has(k)) at.set(k, { ...e, len, names: [] }); const c = at.get(k); c.len = Math.max(c.len, len); if (e.midi != null) c.names.push(e.midi); }
        row.style.setProperty('--tall', tallOf.get(r));
        for (const c of at.values()) {
          const on = c.start < from - 1e-9, start = Math.max(c.start, from), x = el('span', (on ? 'v-held' : 'v-cell') + (r.pitched ? ' v-pitch' : '')); // v-held: still sounding from the line above
          x.style.left = ((start - from) / n) * 100 + '%'; x.style.width = (Math.min(c.start + c.len - start, to - start) / n) * 100 + '%';
          if (!on) x.textContent = c.names.sort((a, b) => b - a).map((m) => NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1)).join('\n'); lane.append(x);
        }
        const label = el('span', 'v-name', r.name); label.title = r.name; row.append(label, lane); table.append(row);
      }
      const light = el('div', 'v-light'); light.hidden = true; table.append(light); grid.append(table); state.lights.push(light);
    }
  }

  function stavesOf(rows, first) {
    const staves = [], drums = [], left = [];
    for (const r of rows) {
      const events = r.events.map((e) => ({ start: e.start - first, len: e.len, midi: e.midi }));
      if (r.pitched) { const mid = events.reduce((a, e) => a + e.midi, 0) / events.length, bass = mid < 45, octave = bass || r.s === 'crunch' || /guitar$/.test(r.s) ? 1 : 0; staves.push({ name: r.name, bass: bass || (!octave && mid < 55), octave, events }); }
      else if (piece(r.s)) drums.push(...events.map((e) => ({ ...e, piece: piece(r.s) })));
      else left.push(plain(r.s));
    }
    if (drums.length) staves.push({ name: 'Drums', drums: true, events: drums });
    return { staves, left };
  }

  function drawScore(rows) {
    const { staves, left } = stavesOf(rows, state.from);
    state.map = []; state.rects = []; state.abc = '';
    if (!staves.length) { score.replaceChildren(); return left; }
    const wide = score.clientWidth || 800, busy = Math.max(...staves.map((s) => s.events.length)) / state.bars > 8, perLine = Math.max(1, Math.min(4, Math.floor(wide / (busy ? 330 : 220))));
    const r = globalThis.NotesAbc.write({ meter: state.meter, bars: state.bars, perLine, staves }); state.abc = r.abc;
    const paper = el('div', 'v-paper'); score.replaceChildren(paper);
    const tune = globalThis.ABCJS.renderAbc(paper, r.abc, { add_classes: true, responsive: 'resize', staffwidth: Math.max(300, wide - 60), paddingtop: 6, paddingbottom: 6, paddingleft: 6, paddingright: 6 })[0];
    // the drawn notes of each bar, for the light
    const seen = {};
    for (const line of tune.lines) (line.staff || []).forEach((st, i) => st.voices.forEach((v, j) => {
      const k = i + '.' + j; let b = seen[k] ?? 0;
      for (const x of v) { if (x.el_type === 'bar') b++; else if (x.el_type === 'note' && x.abselem?.elemset?.length) (state.map[b] ??= []).push({ els: x.abselem.elemset.filter(Boolean) }); }
      seen[k] = b;
    }));
    const says = [];
    if (r.moved) says.push('Uneven timing is written to the nearest sixteenth or triplet.');
    if (rows.some((x) => x.events.some((e) => e.swung))) says.push('Eighth notes are written even and played with swing.');
    if (r.cut) says.push('Notes that overlap are written shorter.');
    if (staves.some((s) => s.octave)) says.push('Guitar and bass are written an octave higher than they sound.');
    if (left.length) says.push('Not written: ' + left.join(', ') + '.');
    if (says.length) score.append(el('p', 'v-small', says.join(' ')));
    return left;
  }

  // the notes from bar 1 for another tool: as many bars as it takes to come round, or so many bars (site.js)
  function give(bars) {
    const pattern = getPattern(); if (!pattern) throw new Error('There is no music yet. Press Play first.');
    const w = session() && shownIn(session(), Math.max(0, now())), n = w ? Math.min(bars || w.len, w.all) : bars || period(read(pattern, 0, LOOK)) || 16, all = w ? practiced(pattern, w, 0, n) : read(pattern, 0, n), shown = all.filter((e) => !(e.groove && grooveInfo(e.groove)?.show === false)), q = globalThis.NotesAbc.meter(state.meter).bar / 12;
    if (!shown.length) throw new Error(all.length ? 'The notes of this groove stay on the page they came from.' : 'There are no notes to send.'); if (shown.length > 6000) throw new Error('There are too many notes to send. Choose fewer bars.');
    const { staves, left } = stavesOf(rowsOf(shown), 0), abc = staves.length ? globalThis.NotesAbc.write({ meter: state.meter, bars: n, perLine: 4, staves }) : null, parts = new Map(), says = [];
    for (const e of shown) {
      const p = e.midi == null ? piece(e.s) : null, drums = e.midi == null; if (drums && !p) continue; const own = drums ? 'Drums' : e.layer && e.part && e.layer !== e.part ? `${e.layer} ${e.part}` : e.part || e.layer || plain(e.s), key = [own, drums || e.s].join('|');
      if (!parts.has(key)) parts.set(key, { name: own, sound: e.s, drums, events: [] }); parts.get(key).events.push({ t: e.start * q, d: Math.min(e.len, n - e.start) * q, v: e.v, ...(drums ? { piece: p } : { midi: e.midi }) });
    }
    if (left.length) says.push('Left out, because they are not notes or drums: ' + left.join(', ') + '.'); if (abc?.moved) says.push('Uneven timing is written to the nearest sixteenth or triplet.'); if (shown.some((e) => e.swung)) says.push('The swing is not in the notes.');
    return { meter: state.meter, bars: n, abc: abc?.abc ?? null, says, parts: [...parts.values()] };
  }

  // a practice session: the bars of the music being practiced, from..to of its own. All of it up to 8 bars, else a page at a time
  const practiced = (pattern, w, from, to) => read(pattern, w.base + from, w.base + to).map((e) => ({ ...e, start: e.start - w.base }));
  const pageOf = (w) => { const from = w.len <= 8 ? 0 : Math.floor(Math.max(0, w.bar) / PAGE) * PAGE; return { from, bars: w.len <= 8 ? w.len : Math.min(PAGE, w.len - from) }; };
  const sign = (events) => JSON.stringify(events.map((e) => [e.start.toFixed(4), e.len.toFixed(4), e.s, e.midi, e.groove, e.part]));

  function draw() {
    drawChips(); state.lit = -1;
    const pattern = getPattern(); let events;
    if (!pattern) { note.textContent = 'Press Play to see the notes.'; grid.replaceChildren(); score.replaceChildren(); state.bars = 0; return; }
    const w = session() && shownIn(session(), Math.max(0, now())); state.shown = null;
    try { events = w ? practiced(pattern, w, pageOf(w).from, pageOf(w).from + pageOf(w).bars) : read(pattern, 0, LOOK); } catch (e) { note.textContent = 'The notes cannot be shown: ' + e.message; return; }
    const p = session() ? null : period(events); if (w) { state.shown = { base: w.base, notes: sign(events), len: w.len }; } state.repeats = p != null; state.bars = p ?? PAGE; state.from = p != null ? 0 : Math.max(0, Math.floor(now() / PAGE) * PAGE);
    if (w) Object.assign(state, pageOf(w)); else if (p == null) events = read(pattern, state.from, state.from + PAGE);
    events = events.filter((e) => e.start < state.from + state.bars - 1e-9);
    const hidden = [...new Set(events.filter((e) => e.groove && grooveInfo(e.groove)?.show === false).map((e) => e.groove))];
    events = events.filter((e) => !hidden.includes(e.groove));
    const says = [w ? (w.len > state.bars ? `Bars ${state.from + 1} to ${state.from + state.bars} of ${w.len}` : count(w.len, 'bar')) + `, played ${w.times === 1 ? 'once' : w.times + ' times'}.` : state.repeats ? `Repeats every ${state.bars === 1 ? 'bar' : state.bars + ' bars'}.` : `Bars ${state.from + 1} to ${state.from + PAGE}${session() ? '' : '; no repeat found within 8 bars'}.`];
    if (hidden.length) says.push(`The page this app is shown in keeps the notes of ${hidden.join(', ')} hidden.`);
    if (events.length > 1500) { note.textContent = 'There are too many notes to show.'; grid.replaceChildren(); score.replaceChildren(); return; }
    note.textContent = says.join(' ');
    const rows = rowsOf(events);
    if (!rows.length) { grid.replaceChildren(); score.replaceChildren(); state.map = []; state.lights = []; return; }
    if (on.grid) drawGrid(rows);
    if (on.score) { try { drawScore(rows); } catch (e) { console.error(e); score.replaceChildren(el('p', 'v-small', 'This cannot be written as notation: ' + e.message)); } }
  }

  // one bar lit at a time, never note by note
  function light(b) {
    if (b === state.lit) return; state.lit = b;
    state.rects.forEach((r) => r.remove()); state.rects = [];
    state.lights.forEach((x, i) => { x.hidden = b < 0 || Math.floor(b / state.per) !== i; if (!x.hidden) x.style.setProperty('--at', b % state.per); });
    if (b < 0) return;
    if (on.score && state.map[b]) for (const r of globalThis.BandTuneFollow.light(state.map, b, 'v-lit')) { // from the top staff of the line to the bottom one
      const staves = [...r.parentNode.querySelectorAll('.abcjs-staff')], mine = state.map[b][0].els.find((x) => x.closest).closest('.abcjs-staff-wrapper');
      const ys = staves.filter((s) => mine.contains(s)).map((s) => s.getBBox()); if (ys.length) r.setAttribute('height', Math.max(...ys.map((y) => y.y + y.height)) + 8 - r.getAttribute('y'));
      state.rects.push(r);
    }
  }
  function tick(started) {
    if (!started || !state.bars) return light(-1);
    const t = Math.max(0, now()), w = state.shown && session() && shownIn(session(), t);
    if (w) { // another time through, another step, another page: drawn again only when its notes differ
      const page = pageOf(w); if (w.base !== state.shown.base || page.from !== state.from) { let same = false; if (page.from === state.from && w.len === state.shown.len) try { same = sign(practiced(getPattern(), w, page.from, page.from + page.bars)) === state.shown.notes; } catch { /* draw says it */ } if (same) state.shown.base = w.base; else draw(); }
      return light(w.bar < 0 ? -1 : w.bar - state.from);
    }
    if (!state.repeats && Math.floor(t / PAGE) * PAGE !== state.from) draw();
    light(state.repeats ? Math.floor(t) % state.bars : Math.floor(t) - state.from);
  }
  let wide = 0; new ResizeObserver(() => { if (Math.abs(box.clientWidth - wide) > 40) { wide = box.clientWidth; draw(); } }).observe(box);
  const setMeter = (m) => { if (m === state.meter) return; if (![...pick.options].some((o) => o.value === m)) pick.append(new Option(m)); pick.value = state.meter = m; };
  return { give, draw, drawChips, tick, state, setMeter };
}
