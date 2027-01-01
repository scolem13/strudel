// get-pedals.cjs: copies the effect modules from the music site into engines/fx, and writes presets.js from its pedal pages.
//   node scripts/get-pedals.cjs [the site's folder]
const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..'), from = path.join(process.argv[2] || path.join(root, '../everything-music-site'), 'apps/shared/fx'), to = path.join(root, 'engines/fx');
// mods-basic (the Patch Grid's parts) stays behind: its "drive" has the name of another one here
const FILES = ['core.js', 'dsp.js', 'mods-beads-tables.js', 'mods-beads.js', 'mods-blocks.js', 'mods-clouds.js', 'mods-freeze.js', 'mods-loops.js', 'mods-models.js', 'mods-models-delay.js', 'mods-models-drive.js', 'mods-models-filter.js', 'mods-models-verb.js', 'mods-mood.js', 'mods-stretch.js', 'mods-texture.js', 'mods-wear.js'];
const known = fs.readdirSync(from).filter((f) => /^mods-/.test(f) && f !== 'mods-basic.js' && !FILES.includes(f)); if (known.length) console.log('NEW on the site, not copied:', known.join(', '));
for (const f of FILES) fs.copyFileSync(path.join(from, f), path.join(to, f));
// the pages, with a stand-in for the page builder that only keeps what it is given
const specs = new Set(), el = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : el()), apply: () => el(), set: () => true });
globalThis.window = globalThis; globalThis.document = { getElementById: () => ({}), createElement: el, addEventListener() {} }; globalThis.PedalUI = el(); globalThis.PedalPage = { attach: (h, s) => { specs.add(s); return {}; } };
for (const f of FILES) require(path.join(to, f));
const before = new Set(Object.keys(globalThis));
for (const f of fs.readdirSync(from).filter((x) => /-pages\.js$/.test(x))) { try { require(path.join(from, f)); } catch (e) { console.log('not read:', f, e.message); } }
const dig = (o, deep) => { if (!o || typeof o !== 'object' && typeof o !== 'function') return; if (o.nodes && o.title) specs.add(o); else if (deep) Object.values(o).forEach((x) => { if (typeof x === 'function') { try { x(el()); } catch (e) { console.log('not read:', e.message); } } else dig(x, deep - 1); }); };
for (const k of Object.keys(globalThis)) if (!before.has(k)) dig(globalThis[k], 2);
const out = {};
for (const s of specs) { const ids = Object.entries(s.nodes); if (ids.length !== 1) { console.log('more than one part, presets left out:', s.title); continue; } const [node, type] = ids[0]; if (Object.keys(s.presets || {}).length) out[type] = Object.fromEntries(Object.entries(s.presets).map(([n, x]) => [n, x.p?.[node] || {}])); }
fs.writeFileSync(path.join(to, 'presets.js'), '// presets.js: the presets of the pedal pages, written by scripts/get-pedals.cjs. pedal -> name -> knobs that differ from their defaults\nglobalThis.FxPresets = ' + JSON.stringify(out, null, 1) + ';\n');
console.log(FILES.length, 'files;', Object.entries(out).map(([k, v]) => k + ' ' + Object.keys(v).length).join(', '));
