// SPDX-License-Identifier: AGPL-3.0-or-later
// split.js: the lines that can be dragged: between the code and the grid (its place in % of the width), under the code and under the help window (their heights in px).
// Arrow keys move them too; a double click or Home puts one back. Kept in this browser, the lessons' small editor apart from the app.
export function createSplits({ main, editor, col, row, help, helpRow, lesson, onDone }) {
  const KEY = lesson ? 'split-lesson' : 'split', root = document.documentElement; let at = {};
  try { const o = JSON.parse(localStorage.getItem(KEY)) || {}; for (const k of ['left', 'height', 'help']) if (Number.isFinite(o[k])) at[k] = o[k]; } catch { /* nothing kept */ }
  const LIMIT = { left: () => { const least = Math.min(45, (280 / main.clientWidth) * 100); return [least, 100 - least]; }, height: () => [80, Math.max(120, innerHeight - editor.getBoundingClientRect().top - scrollY - 48)], help: () => [32, Math.max(120, innerHeight * .7)] };
  const now = { left: () => (editor.offsetWidth / main.clientWidth) * 100, height: () => editor.offsetHeight, help: () => help.offsetHeight }, bars = { left: col, height: row, help: helpRow };
  function show() {
    if (at.left == null) root.style.removeProperty('--left'); else root.style.setProperty('--left', at.left + '%');
    editor.classList.toggle('sized', at.height != null); if (at.height != null) root.style.setProperty('--code', at.height + 'px');
    if (at.help == null) root.style.removeProperty('--help'); else root.style.setProperty('--help', at.help + 'px');
    const [lo, hi] = LIMIT.left(); col.setAttribute('aria-valuemin', Math.round(lo)); col.setAttribute('aria-valuemax', Math.round(hi)); col.setAttribute('aria-valuenow', Math.round(now.left())); const h = LIMIT.height(); row.setAttribute('aria-valuemin', h[0]); row.setAttribute('aria-valuemax', Math.round(h[1])); row.setAttribute('aria-valuenow', Math.round(now.height())); const w = LIMIT.help(); helpRow.setAttribute('aria-valuemin', w[0]); helpRow.setAttribute('aria-valuemax', Math.round(w[1])); helpRow.setAttribute('aria-valuenow', Math.round(now.help()));
  }
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(at)); } catch { /* not kept */ } onDone(); };
  const set = (k, v) => { const [lo, hi] = LIMIT[k](); at[k] = Math.round(Math.min(hi, Math.max(lo, v)) * 10) / 10; show(); };
  for (const [k, bar] of Object.entries(bars)) {
    const across = k === 'left', place = (e) => (across ? e.clientX : e.clientY), unit = () => (across ? 100 / main.clientWidth : 1); let from = null;
    bar.title = 'Drag to resize. Double-click to put it back.';
    bar.onpointerdown = (e) => { if (e.button) return; e.preventDefault(); bar.focus({ preventScroll: true }); bar.setPointerCapture(e.pointerId); from = { p: place(e), v: now[k](), moved: false }; bar.classList.add('on'); };
    bar.onpointermove = (e) => { if (!from) return; const d = place(e) - from.p; if (!from.moved && Math.abs(d) < 3) return; from.moved = true; set(k, from.v + d * unit()); };
    bar.onpointerup = bar.onpointercancel = () => { if (!from) return; const moved = from.moved; from = null; bar.classList.remove('on'); if (moved) keep(); };
    const back = () => { delete at[k]; show(); keep(); }; bar.ondblclick = back;
    bar.onkeydown = (e) => { const s = { [across ? 'ArrowLeft' : 'ArrowUp']: -1, [across ? 'ArrowRight' : 'ArrowDown']: 1 }[e.key]; if (s) { e.preventDefault(); set(k, now[k]() + s * 24 * unit()); keep(); } else if (e.key === 'Home') { e.preventDefault(); back(); } };
  }
  addEventListener('resize', show); show();
}
