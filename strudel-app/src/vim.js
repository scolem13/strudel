// SPDX-License-Identifier: AGPL-3.0-or-later
// vim.js: vim keys in the editor, on or off, remembered in this browser. The keys are codemirror-vim's, which Strudel's editor comes with.
//   :w runs the code, :q stops, gc switches lines off and on as comments (gcc: this line)
//   jk leaves insert mode; Space Space plays, or updates what is playing; Space p does as well, Space s stops, Space u updates what is playing (stopped, it only checks the code)
//   Space n opens the suggestions (help.js). Our own commands go under Space; a key of vim's is replaced only when vim has another easy way to do what it did
//   vv takes the whole line. Esc, jk or a command (y, d, c and so on) leaves the selection
//   s puts signs around things: siw" ss) ds" cs'" and s on a selection (surround.js). vim's own s is cl
import { getCM, Vim } from '@replit/codemirror-vim';
import { asking, surround } from './surround.js';

const KEY = 'strudel-music.vim', NAMES = { normal: 'NORMAL', insert: 'INSERT', visual: 'VISUAL', replace: 'REPLACE' };
const read = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };

export function vimKeys({ mirror, box, mode, does, say }) {
  surround({ say: (t) => say(t, true) });
  Vim.map('jk', '<Esc>', 'insert'); Vim.setOption('insertModeEscKeysTimeout', 1000); // as long as vim's own timeoutlen; the j shows at once
  Vim.unmap('<Space>'); // it was a second l, and would win over the two-key commands
  for (const [key, name] of [['<Space>', 'play'], ['p', 'play'], ['s', 'stop'], ['u', 'update'], ['n', 'suggest']]) { Vim.defineAction(name + 'Music', () => { does[name](); }); Vim.mapCommand('<Space>' + key, 'action', name + 'Music', {}, name === 'suggest' ? { context: 'normal' } : {}); }
  // While something is selected: v again takes the whole line (from a whole line it goes back to letters, as in vim).
  // j moves at once; a k within .3 s takes that back and leaves, so jk works here too without making j wait.
  let j = null; const line = () => mirror.editor.state.doc.lineAt(mirror.editor.state.selection.main.head).number;
  mirror.editor.dom.addEventListener('keydown', (e) => {
    const cm = box.checked ? getCM(mirror.editor) : null, vim = cm?.state.vim, was = j; if (e.key === 'Shift') return; j = null;
    if (!vim?.visualMode || vim.insertMode || e.ctrlKey || e.metaKey || e.altKey || e.isComposing || !mirror.editor.contentDOM.contains(e.target)) return;
    if (vim.inputState.keyBuffer?.length || vim.inputState.operator) return; // the letter belongs to a command under way: fv, rj
    if (e.key === 'j') { j = { t: e.timeStamp, line: line() }; return; }
    if (e.key === 'v' && !vim.visualLine && !vim.visualBlock) Vim.handleKey(cm, 'V', 'user');
    else if (e.key === 'k' && was && e.timeStamp - was.t < 300) { if (was.line !== line()) Vim.handleKey(cm, 'k', 'user'); Vim.handleKey(cm, '<Esc>', 'user'); }
    else return;
    e.preventDefault(); e.stopPropagation();
  }, true);
  let last; const show = (m) => { last = m; mode.textContent = !box.checked ? '' : (NAMES[m?.mode] || 'NORMAL') + (m?.subMode === 'linewise' ? ' LINE' : m?.subMode === 'blockwise' ? ' BLOCK' : ''); };
  // while s waits for its sign, that is said where the mode stands
  mirror.editor.dom.addEventListener('keydown', () => setTimeout(() => { const t = box.checked && asking(getCM(mirror.editor)?.state.vim); if (t) mode.textContent = t; else if (/^AROUND/.test(mode.textContent)) show(last); }), true);
  function set(on) {
    box.checked = on; const page = document.getElementById('vim-page'); if (page) page.hidden = !on; mirror.changeSetting('keybindings', on ? 'vim' : 'codemirror');
    try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* private window */ }
    if (on) getCM(mirror.editor)?.on('vim-mode-change', show);
    show();
  }
  box.onchange = () => { set(box.checked); mirror.editor.focus(); };
  set(read()); return set;
}
