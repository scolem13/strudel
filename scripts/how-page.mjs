// how-page.mjs: writes strudel-app/public/how.html, "How do I…?", from strudel-app/src/howto.js (the Explore panel has the same answers).
//   node scripts/how-page.mjs      It only reads the list. That every answer plays is tested by: node tests/app.cdp.mjs how
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { HOWTO } from '../strudel-app/src/howto.js';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'), pack = (s) => Buffer.from(s, 'utf8').toString('base64url'), cap = (s) => s[0].toUpperCase() + s.slice(1), slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const whole = (c) => (/setcpm\(|practice\(/.test(c) ? c : `setcpm(${/band\(/.test(c) ? 120 : 100}/4)\n\n${c}`), topics = [...new Set(HOWTO.map((h) => h.topic))];
const item = (h) => `<details class="item" id="${slug(h.q)}" data-find="${esc((h.q + ' ' + h.a + ' ' + h.more + ' ' + h.topic).toLowerCase())}"><summary>${esc(cap(h.q))}</summary><p>${esc(h.a)}</p><pre><code>${esc(whole(h.code))}</code></pre><p><a href="/#code=${pack(whole(h.code))}" target="_blank" rel="noopener">Open in the editor</a>${h.page ? ` · <a href="/reference.html#${h.page}">More in the reference</a>` : ''}</p></details>`;
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>How do I…? Strudel with pedals</title><link rel="icon" href="data:,">
<!-- written by scripts/how-page.mjs: do not edit by hand -->
<style>
:root{color-scheme:dark}html{scroll-padding-top:4.5rem}body{margin:0 auto;max-width:46rem;padding:0 1rem 4rem;background:#1c1f24;color:#e8eaed;font:16px/1.6 system-ui,sans-serif}a{color:#7fd6ca}h1{margin:1.5rem 0 .3rem;font-size:1.8rem}h2{margin:2rem 0 .5rem;font-size:1.25rem}code{color:#c3e88d;font-size:.88em}pre{white-space:pre-wrap;overflow-wrap:anywhere;margin:.4rem 0;padding:.6rem .8rem;background:#23272e;border-radius:8px}
#bar{position:sticky;top:0;z-index:2;padding:.6rem 0;background:#1c1f24;border-bottom:1px solid #3a4048}#find{font:inherit;box-sizing:border-box;width:100%;padding:.4rem .8rem;border:1px solid #4a505a;border-radius:8px;background:#2b3038;color:inherit}.item{margin:.35rem 0;border:1px solid #3a4048;border-radius:8px;padding:.4rem .8rem}.item>summary{cursor:pointer;font-weight:600}.item p{margin:.4rem 0}#none{color:#e2b866}[hidden]{display:none!important}:focus-visible{outline:2px solid #7fd6ca;outline-offset:2px}
@media print{:root{color-scheme:light}body,pre,#bar{background:#fff;color:#000}code{color:#000}#bar{display:none}}
</style></head><body>
<h1>How do I…?</h1><p>Short answers, each with a piece of code that plays as it stands. <a href="/">Back to the editor</a> · <a href="/reference.html">Reference</a> · <a href="/vim.html">Vim keys</a></p>
<div id="bar"><input id="find" type="search" placeholder="Change the bass, save a sound, slow down..." aria-label="Find an answer"></div><p id="none" role="status" hidden>No answer has all of these words. Try one word, or look in the <a href="/reference.html">reference</a>.</p>
<main>${topics.map((t) => `<section><h2>${esc(t)}</h2>${HOWTO.filter((h) => h.topic === t).map(item).join('\n')}</section>`).join('\n')}</main>
<script>
const find = document.getElementById('find'), all = [...document.querySelectorAll('.item')];
find.oninput = () => { const words = find.value.toLowerCase().split(/\\s+/).filter((w) => w && !/^(how|do|i|to|a|the)$/.test(w)); let n = 0; for (const e of all) { e.hidden = !words.every((w) => e.dataset.find.includes(w)); if (!e.hidden) n++; } for (const e of all) e.open = words.length > 0 && n <= 2 && !e.hidden; for (const s of document.querySelectorAll('section')) s.hidden = ![...s.querySelectorAll('.item')].some((e) => !e.hidden); document.getElementById('none').hidden = n > 0; };
const go = () => { const e = document.getElementById(location.hash.slice(1)); if (e?.matches('.item')) { e.open = true; e.scrollIntoView(); } }; addEventListener('hashchange', go); go();
</script></body></html>
`;
fs.writeFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../strudel-app/public/how.html'), html); console.log(`how.html: ${HOWTO.length} answers`);
