// SPDX-License-Identifier: AGPL-3.0-or-later
// vim.js: vim keys in the editor, on or off, remembered in this browser. The keys are codemirror-vim's, which Strudel's editor comes with.
//   :w runs the code, :q stops, gc switches lines off and on as comments (gcc: this line)
//   jk leaves insert mode; Space Space plays, or updates what is playing; Space p does as well, Space s stops, Space u updates what is playing (stopped, it only checks the code)
import { getCM, Vim } from '@replit/codemirror-vim';

const KEY = 'strudel-music.vim', NAMES = { normal: 'NORMAL', insert: 'INSERT', visual: 'VISUAL', replace: 'REPLACE' };
const read = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };

export function vimKeys({ mirror, box, mode, does }) {
  Vim.map('jk', '<Esc>', 'insert'); Vim.setOption('insertModeEscKeysTimeout', 1000); // as long as vim's own timeoutlen; the j shows at once
  Vim.unmap('<Space>'); // it was a second l, and would win over the two-key commands
  for (const [key, name] of [['<Space>', 'play'], ['p', 'play'], ['s', 'stop'], ['u', 'update']]) { Vim.defineAction(name + 'Music', () => { does[name](); }); Vim.mapCommand('<Space>' + key, 'action', name + 'Music', {}, {}); }
  const show = (m) => { mode.textContent = !box.checked ? '' : (NAMES[m?.mode] || 'NORMAL') + (m?.subMode === 'linewise' ? ' LINE' : m?.subMode === 'blockwise' ? ' BLOCK' : ''); };
  function set(on) {
    box.checked = on; mirror.changeSetting('keybindings', on ? 'vim' : 'codemirror');
    try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* private window */ }
    if (on) getCM(mirror.editor)?.on('vim-mode-change', show);
    show();
  }
  box.onchange = () => { set(box.checked); mirror.editor.focus(); };
  set(read()); return set;
}
