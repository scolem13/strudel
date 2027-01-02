// vim-page.mjs: writes strudel-app/public/vim.html, the vim keys, from strudel-app/src/vimdoc.js.   node scripts/vim-page.mjs
// That every example does what it says is tested by: node tests/app.cdp.mjs surround
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url'; import * as D from '../strudel-app/src/vimdoc.js';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const cursor = (s) => { const i = s.indexOf('^'); return esc(s.slice(0, i)) + `<mark>${esc(s[i + 1])}</mark>` + esc(s.slice(i + 2)); };
const wrap = (head, rows) => `<div class="wide"><table><thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
export const two = (rows) => wrap(['Keys', 'What they do'], rows.map(([k, w]) => `<tr><td><code>${esc(k)}</code></td><td>${esc(w)}</td></tr>`));
export const four = (rows) => wrap(['Keys', 'What they do', 'Before', 'After'], rows.map((r) => `<tr><td><code>${esc(r.keys)}</code></td><td>${esc(r.what)}</td><td><code>${cursor(r.before)}</code></td><td><code>${esc(r.after)}</code></td></tr>`));
export const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Vim keys: Strudel with pedals</title><link rel="icon" href="data:,">
<!-- written by scripts/vim-page.mjs: do not edit by hand -->
<style>
:root{color-scheme:dark}body{margin:0 auto;max-width:52rem;padding:0 1rem 4rem;background:#1c1f24;color:#e8eaed;font:16px/1.6 system-ui,sans-serif}a{color:#7fd6ca}h1{margin:1.5rem 0 .3rem;font-size:1.8rem}h2{margin:2.2rem 0 .5rem;font-size:1.25rem}code{color:#c3e88d;font-size:.9em}td code{white-space:pre}td:first-child code{white-space:normal}
.wide{overflow-x:auto}table{border-collapse:collapse;width:100%;margin:.6rem 0}th,td{text-align:left;vertical-align:top;padding:.4rem .7rem;border-bottom:1px solid #3a4048}th{color:#b9c0ca;font-size:.85rem}mark{background:#e2b866;color:#1c1f24;border-radius:2px}:focus-visible{outline:2px solid #7fd6ca;outline-offset:2px}
@media print{:root{color-scheme:light}body{background:#fff;color:#000}code{color:#000}}
</style></head><body>
<h1>Vim keys</h1><p>Turn on <b>Vim keys</b> at the top of the editor. Your browser remembers it. The mode is shown beside the switch. Most of Vim's usual keys work. This page lists the keys made for this editor, and a few of Vim's own that help with patterns.</p>
<p><a href="/">Back to the editor</a> · <a href="/reference.html#keys">All keys, in the reference</a> · <a href="/how.html">How do I…?</a></p>
<main>
<section id="play"><h2>Play and stop</h2><p>These work in normal mode.</p>${two(D.PLAY)}</section>
<section id="surround"><h2>Around: s</h2><p><code>s</code> puts signs around things. First say what, then press the sign. In the tables, the cursor is on the <mark>marked</mark> letter.</p>
${four(D.SURROUND)}
<h3>Good to know</h3>${four(D.MORE)}
<ul><li><code>b</code> <code>r</code> <code>B</code> <code>a</code> are short for <code>)</code> <code>]</code> <code>}</code> <code>&gt;</code>.</li><li>After <code>f</code>, type the name of the function, then <code>(</code> or Enter.</li><li><code>u</code> undoes it in one step. Esc gives up. Macros can use it too.</li><li>While it waits for a sign, the word beside the switch is <b>AROUND: which sign?</b></li><li><code>dsf</code> does not take off a method such as <code>.fast(2)</code>, because that belongs to the code before it.</li></ul>
<h3 id="source">Where these keys come from</h3><p>The idea and most of the keys are from <a href="https://github.com/tpope/vim-surround">vim-surround</a> by Tim Pope. There, <code>s</code> is <code>ys</code>, and <code>ss</code> is <code>yss</code>. Both of those work here as well. <code>f</code> for a function is also from vim-surround. <code>dsf</code> and <code>csf</code> are in <a href="https://github.com/AndrewRadev/dsf.vim">dsf.vim</a> by Andrew Radev and in <a href="https://github.com/kylechui/nvim-surround">nvim-surround</a> by Kyle Chui. The code here was written for this editor.</p>
<p>The main differences from vim-surround: <code>(</code> ends the name of a function, as Enter does. <code>&lt;</code> is a plain sign, since patterns use it, and does not ask for an HTML tag. Tags (<code>t</code>), <code>F</code>, <code>yS</code> and the keys for insert mode are not here.</p></section>
<section id="move"><h2>Modes, lines and suggestions</h2>${two(D.MOVE)}</section>
<section id="fold"><h2>Folding</h2><p>These work in normal mode. A comment with stars is a heading: <code>// * Drums</code>, and <code>// ** Fills</code> one level below.</p>${two(D.FOLD)}</section>
<section id="plain"><h2>Vim's own keys, for patterns</h2>${four(D.PLAIN)}</section>
<section id="differs"><h2>What differs from plain Vim</h2><ul><li><code>s</code> surrounds. To change one letter, press <code>cl</code>. <code>S</code> on a selection surrounds too.</li><li>Space starts this editor's own keys, such as Space p for play and Space n for suggestions. It does not move the cursor. <code>l</code> does.</li><li>Tab folds.</li><li><code>:w</code> plays and does not save a file. To keep a piece, copy its link.</li></ul></section>
</main></body></html>
`;
if (import.meta.url === pathToFileURL(process.argv[1]).href) { fs.writeFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../strudel-app/public/vim.html'), html); console.log('vim.html written'); }
