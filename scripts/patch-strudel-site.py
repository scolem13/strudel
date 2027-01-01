#!/usr/bin/env python3
# patch-strudel-site.py: makes the copy of Strudel in third-party/strudel run on this computer alone. Safe to run twice. (AGPL-3.0-or-later, as Strudel)
#   sounds from /sounds here; the pattern list shows the example tunes it comes with, not Strudel's database; no offline cache;
#   vim keys are on (Settings turns them off), with the same jk and Space commands as our app (strudel-app/src/vim.js);
#   folding as in org-mode (a copy of strudel-app/src/fold.mjs)
import os, shutil
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ROOT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'third-party/strudel/')
EDITS = {
  'website/src/repl/prebake.mjs': [
    ("const baseCDN = 'https://strudel.b-cdn.net';", "const baseCDN = (typeof location === 'undefined' ? '' : location.origin) + '/sounds'; // local copy"),
    ("import('@strudel/soundfonts').then(({ registerSoundfonts }) => registerSoundfonts()),", "import('@strudel/soundfonts').then(({ registerSoundfonts, setSoundfontUrl }) => { setSoundfontUrl(baseCDN + '/soundfonts'); registerSoundfonts(); }), // local copy"),
  ],
  'website/src/user_pattern_utils.mjs': [
    ("import { settingsMap } from './settings.mjs';", "import { settingsMap } from './settings.mjs';\nimport * as tunes from './repl/tunes.mjs'; // local copy"),
    ("export function loadPublicPatterns(page) {\n", "export function loadPublicPatterns(page) {\n  return Promise.resolve({ data: [] }); // local copy: Strudel's database is not asked\n"),
    ("export function loadFeaturedPatterns(page = 0) {\n", "export function loadFeaturedPatterns(page = 0) {\n  return Promise.resolve({ data: parsePageNum(page) ? [] : Object.values(tunes).filter((c) => typeof c === 'string').map((code, i) => ({ id: i + 1, code, featured: true, public: true, collection: 'featured', created_at: 0 })) }); // local copy\n"),
  ],
  'website/src/settings.mjs': [("  keybindings: 'codemirror',", "  keybindings: 'vim', // local copy")],
  'packages/codemirror/keybindings.mjs': [("Vim.defineOperator('toggleComment'", """// local copy: jk leaves insert mode; Space Space (or Space p) plays or updates, Space s stops, Space u updates without starting
Vim.map('jk', '<Esc>', 'insert');
Vim.setOption('insertModeEscKeysTimeout', 1000);
Vim.unmap('<Space>');
for (const [key, action] of [['<Space>', 'onEvaluate'], ['p', 'onEvaluate'], ['s', 'onStop'], ['u', 'onUpdate']]) {
  Vim.defineAction(action + 'Key', (cm) => { cm.cm6.state.facet(editorActions)[action]?.(); });
  Vim.mapCommand('<Space>' + key, 'action', action + 'Key', {}, {});
}

Vim.defineOperator('toggleComment'""")],
  'packages/codemirror/codemirror.mjs': [
    ("  keybindings: 'codemirror',", "  keybindings: 'vim', // local copy"),
    ("export const codemirrorSettings = persistentAtom(", """// local copy: a browser that was here before vim became the default gets it once; after that Settings decides
if (typeof localStorage !== 'undefined' && !localStorage.getItem('local-copy-vim')) {
  localStorage.setItem('local-copy-vim', '1');
  const old = JSON.parse(localStorage.getItem('codemirror-settings') || 'null');
  if (old) localStorage.setItem('codemirror-settings', JSON.stringify({ ...old, keybindings: 'vim' }));
}
export const codemirrorSettings = persistentAtom("""),
    ("import { updateWidgets, widgetPlugin } from './widget.mjs';", "import { updateWidgets, widgetPlugin } from './widget.mjs';\nimport { folding } from './fold.mjs'; // local copy"),
    ("      mondo ? [] : javascript(),", "      folding, // local copy\n      mondo ? [] : javascript(),"),
    ("export function initEditor({ initialCode = '', onChange, onEvaluate, onStop, root, mondo })", "export function initEditor({ initialCode = '', onChange, onEvaluate, onStop, onUpdate, root, mondo })"),
    ("editorActions.of({ onEvaluate, onStop }),", "editorActions.of({ onEvaluate, onStop, onUpdate }), // local copy: onUpdate"),
    ("      onStop: () => this.stop(),\n", "      onStop: () => this.stop(),\n      onUpdate: () => this.evaluate(this.repl.scheduler.started), // local copy\n"),
  ],
  'website/astro.config.mjs': [("      registerType: 'prompt', // see pwa.ts", "      selfDestroying: true, // local copy: no offline cache\n      registerType: 'prompt', // see pwa.ts")],
}
shutil.copy(HERE + '/strudel-app/src/fold.mjs', ROOT + 'packages/codemirror/fold.mjs')
for path, edits in EDITS.items():
    s = open(ROOT + path).read()
    for a, b in edits:
        if b in s: continue
        assert s.count(a) == 1, (path, a, s.count(a)); s = s.replace(a, b)
    open(ROOT + path, 'w').write(s)
print('patched')
