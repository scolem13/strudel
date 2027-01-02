// SPDX-License-Identifier: AGPL-3.0-or-later
import * as core from '@strudel/core';
import * as mini from '@strudel/mini';
import * as tonal from '@strudel/tonal';
import * as draw from '@strudel/draw';
import * as webaudio from '@strudel/webaudio';
import * as cm from '@strudel/codemirror';
import { transpiler } from '@strudel/transpiler';
import { loadSounds } from './sounds.js';
import { app as rigApp, loadPedals, output, retireAll, rigList } from './rig.js';
import { PEDALS } from './pedals.js';
import { addGroove, groove, grooveInfo, grooveNames } from './grooves.js';
import { rename, swap, unpackIn, usesOf, write } from './unpack.js';
import { createView } from './view.js';
import { abc, charts, meterRead } from './abc.js';
import { createSite, keep, kept as keptCode, planned, SITE } from './site.js';
import { deg, scale } from './deg.js';
import './over.js';
import * as ambientTools from './ambient.js';
import * as expandTools from './expand.js';
import { ambient, createAmbientPanel, engine as ambientEngine, loadAmbient, made as ambientMade } from './ambient.js';
import * as bandTools from './band.js';
import { band, loadBand, registerBand, tempoNow } from './band.js';
import { beatsInBar, createPracticeBar, plan, practice } from './practice.js';
import { loadLibrary } from './library.js';
import { createSounds } from './browser.js';
import { createBandBar, expandBand, findBand, playersOut } from './expand-band.js';
import { beginRigs, createRigBar, rig, withRigs } from './presets.js';
import { written, zip } from './stems.js';
import { HOWTO } from './howto.js';
import { createExplore } from './explore.js';
import { place } from './place.js';
import { registerShapes } from './shapes.js';
import * as ampTools from './amps.js';
import { createSplits } from './split.js';
import { vimKeys } from './vim.js';
import { createHelp, helping, suggestHere } from './help.js';
import { knowSounds, reference } from './knows.js';
import { StateEffect } from '@codemirror/state';
import { folding } from './fold.mjs';
import { mayFrame } from './config.js';
import { createMap, explain, LESSON, named, record, recorder, silent } from './lesson.js';
import { EditorView } from '@codemirror/view';

const START = `setcpm(100/4)

note("<[e2,b2]!3 [g2,d3]>*4")
  .s("crunch")
  .pedal("worntape", { failure: .4, wow: "<.1 .7>" })
  .room(.2)`;

let host = null; // the address of the page around the app, known once it has written to us
let ready = false, played = false;
let ran = null, ours = null; // the code as last run, and as last written by the app itself
const copies = new Map();
let trial = null; // the example from the Explore panel that is playing: { name, code, bars }
let heard = []; // the chords in the code as last run
let main = null; const shownPattern = () => (trial ? mirror.repl.state.pattern : played ? main : null); // what the grid and the notation show
let session = null; // the practice session in the code
let meterTold = null; meterRead.on = (m) => { if (m !== meterTold) view.setMeter(meterTold = m); }; // the ABC's meter goes to the Meter menu once: it can still be changed there
const $ = (id) => document.getElementById(id);
const say = (text, bad) => { $('msg').textContent = text; $('msg').className = bad ? 'bad' : ''; };

// ---- the code in the link: #code=...   It is shown, never run, until someone presses Play
const pack = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unpack = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));
function codeFromLink() { try { const m = /^#code=([\w-]+)$/.exec(location.hash); return m && unpack(m[1]); } catch { return null; } }
const link = () => location.origin + location.pathname + '#code=' + pack(withRigs(mirror.editor.state));

let lacking = []; // sets of sounds that could not be had; 8: all of them
const sayReady = () => (lacking.length > 7 ? say("Strudel's sounds are not being served. Stop the server (Ctrl+C) and start it again: node serve.mjs", true)
  : say(lacking.length ? 'Ready, without these sounds: ' + lacking.join(', ') : 'Ready'));
async function prebake() {
  await core.evalScope(core, mini, tonal, draw, webaudio, cm, { groove, abc, practice, ambient, band, deg, scale, rig });
  webaudio.registerSynthSounds();
  const [missing] = await Promise.all([loadLibrary(), loadSounds(), loadPedals(), LESSON ? null : loadAmbient($('ambient')).catch((e) => console.error(e))]);
  lacking = missing;
  await loadSounds.register(); // ours last, so that our kick is our kick
  registerShapes(); registerBand(); tempoNow.get = () => mirror.repl.scheduler.cps;
  explore.sounds(sounds.fill()); knowSounds(explore.items);
  setTimeout(() => loadBand().catch((e) => console.error(e)), 300); // in the background: the first band() need not wait
}

const showSession = createPracticeBar($('session'));
const mirror = new cm.StrudelMirror({
  root: $('editor'), initialCode: codeFromLink() || keptCode() || START, pattern: core.silence, transpiler: named(transpiler), prebake,
  onSchedule: (hap, t, cps) => { // a practice session sets the tempo (Strudel's clock reads it from the note itself) and ends by itself
    if (hap.value?.control === 'tempo') return; if (!recorder.may(hap, t, cps)) return; if (hap.value?.control === 'ambient') return ambientEngine.hap(hap.value, t); if (hap.value?.control === 'end') return void setTimeout(() => { if (session && !session.loop) mirror.stop(); }, Math.max(0, (t - webaudio.getAudioContext().currentTime) * 1000 + 50));
    planned(hap, t, cps); return output(hap, t, cps);
  }, getTime: () => webaudio.getAudioContext().currentTime,
  drawTime: [0, 0], drawContext: null, onDraw: () => {},
  beforeEval: async ({ code }) => { if (trial && trial.code !== code) endTrial(); if (/\bband\s*\(/.test(code)) await loadBand().catch(() => say("The band's sounds could not be loaded", true)); plan.begin(); ambientMade.begin(); beginRigs(); charts.length = 0; },
  afterEval: () => {
    if (trial) cm.updateMiniLocations(mirror.editor, []); /* the lights in the editor belong to its own code */ else { played = true; ran = mirror.code; main = mirror.repl.state.pattern; heard = charts.slice(); }
    session = plan.take(); showSession(session, null); ambientEngine.use(ambientMade.take());
    setTimeout(() => { view.draw(); if (LESSON) { map.draw(shownPattern(), trial?.code ?? mirror.code); const w = !trial && silent(mirror.repl.state.pattern, mirror.code); if (w) say(w, true); } });
  },
  onToggle: (started) => { if (!started && trial) { endTrial(); setTimeout(() => view.draw()); } if (!started) { retireAll(); ambientEngine.stop(); } },
  onUpdateState: (s) => {
    $('play').textContent = s.started && !trial ? 'Update' : 'Play';
    if (s.error) say(LESSON ? explain(s.error.message || String(s.error), trial?.code ?? mirror.code) : s.error.message || String(s.error), true); else if (recorder.busy) ; else if (s.started) say(trial ? `Hear: ${trial.name}. Your code waits.` : 'Playing'); else if (ready) sayReady();
    tell({ type: 'state', started: s.started, error: s.error ? String(s.error.message || s.error) : null });
  },
});
mirror.editor.dispatch({ effects: StateEffect.appendConfig.of(folding) });
mirror.updateSettings({ ...cm.codemirrorSettings.get(), isLineWrappingEnabled: true });

// ---- the Explore panel. An example is played in place of the code for a few bars; the editor keeps what is in it
function endTrial() { if (!trial) return; trial = null; explore.playing(null); }
async function hear(x) {
  await mirror.prebaked; await webaudio.initAudio(); if (started()) { mirror.stop(); await new Promise((ok) => setTimeout(ok, 150)); }
  endTrial(); if (x.sound) return sounds.hear(x.sound); const code = /setcpm\(/.test(x.hear) ? x.hear : 'setcpm(100/4)\n\n' + x.hear;
  trial = { name: x.name, code, bars: x.bars || 4 }; explore.playing(x); await mirror.repl.evaluate(code, true); if (mirror.repl.state.error) { const text = $('msg').textContent; endTrial(); say(text, true); }
}
function put1({ code, at, layer }) {
  const r = at === 'text' ? { from: mirror.getCursorLocation(), to: mirror.getCursorLocation(), insert: code, cursor: mirror.getCursorLocation() + code.length } : place(mirror.code, mirror.getCursorLocation(), code, at, layer);
  if (r.say) return say(r.say, true);
  mirror.editor.dispatch({ changes: { from: r.from, to: r.to, insert: r.insert }, selection: { anchor: r.cursor }, scrollIntoView: true }); mirror.editor.focus(); say(r.note || `In the code.${started() && !trial ? ' Press Update to hear it.' : ''}`);
}
const sounds = createSounds({ say: (t) => say(t, true) });
const explore = createExplore({ box: $('explore'), onPick: put1, onHear: hear, onHush: () => mirror.stop() });
createAmbientPanel({ box: $('ambient'), now: $('ambient-now'), onPick: (text) => { mirror.insertCode(text, mirror.getCursorLocation()); mirror.editor.focus(); }, onEnd: () => { if (started()) mirror.stop(); } });
if (!LESSON) mirror.prebaked.then(() => { if (!ambientTools.ambientInfo().w) return; const moved = expandTools.createExpandBar({ box: $('ambient-bar'), view: mirror.editor, say, started: () => started() && !trial }); mirror.editor.dispatch({ effects: StateEffect.appendConfig.of(EditorView.updateListener.of((u) => { if (u.docChanged || u.selectionSet) moved(); })) }); });
if (!LESSON) mirror.prebaked.then(() => { const moved = [...(bandTools.hasBand() ? [createBandBar({ box: $('band-bar'), view: mirror.editor, say, started: () => started() && !trial })] : []), createRigBar({ box: $('rig-bar'), view: mirror.editor, say, changed: () => help?.draw() })]; mirror.editor.dispatch({ effects: StateEffect.appendConfig.of(EditorView.updateListener.of((u) => { if (u.docChanged || u.selectionSet) moved.forEach((f) => f()); })) }); });
const vimSwitch = vimKeys({ mirror, box: $('vim'), mode: $('vim-mode'), say, does: { play: () => play(), stop: () => stop(), update: () => update(), suggest: () => { if (!suggestHere(mirror.editor)) say('Nothing to suggest here.'); } } });

let help = null; // not in a lesson, where the editor is a small one beside the text
if (!LESSON) { help = createHelp({ box: $('help'), view: mirror.editor, toggle: $('suggest'), onHear: (x) => hear(x) }); mirror.editor.dispatch({ effects: StateEffect.appendConfig.of(helping(() => help)) }); mirror.prebaked.then(() => help.draw()); }

const view = createView({
  box: $('view'), getPattern: shownPattern, now: () => mirror.repl.scheduler.now(),
  session: () => session,
  isUsed: (name) => usesOf(mirror.code, name).length > 0,
  onUnpack: (name) => {
    const g = grooveInfo(name);
    if (!g?.open) return say(`The groove "${name}" cannot be unpacked.`, true);
    try {
      const before = mirror.code, r = unpackIn(before, name, g);
      if (!r.copies.length) return say(`The code has no groove("${name}") to unpack.`, true);
      copies.set(name, { before, list: r.copies }); put(r.code); view.drawChips();
      say(`Unpacked. The notes are now in the code, and in any link you copy.${started() ? ' Press Update to hear your changes.' : ''}`);
    } catch (e) { say(`"${name}" cannot be unpacked: ${e.message}.`, true); }
  },
  copyOf,
  // the name again in place of the notes; where they were edited, the code goes back to what it was before Unpack
  onRepack: async (name) => {
    const c = copies.get(name), code = swap(mirror.code, c.list, c.list.map((x) => x.call));
    copies.delete(name); put(code ?? c.before); await again();
    say(code == null ? 'The code is as it was before Unpack. Undo brings your edits back.' : `The code uses groove("${name}") again.`);
  },
});

ambientEngine.playing = (id) => { if (!started()) return null; const t = mirror.repl.scheduler.now(); if (!(t >= 0)) return null; try { return mirror.repl.state.pattern.queryArc(t, t + 1e-4).find((h) => h.value?.control === 'ambient' && h.value.id === id)?.value; } catch { return null; } };
rigApp.beats = () => globalThis.NotesAbc.meter(view.state.meter).bar / 12;
rigApp.uses = (rig) => { // does the running code use these pedals, in its first 32 cycles or the next 32? A loop recorded at the start plays on until Stop, or until it is taken out of the code
  if (!started()) return false; const from = Math.floor(mirror.repl.scheduler.now()), same = (v) => written(v.orbit) === written(rig.userOrbit);
  const pat = mirror.repl.state.pattern;
  try { return [0, from].some((c) => pat.queryArc(c, c + 32).some(({ value: v }) => v && same(v) && (v.press ? rig.pedals.includes(v.press.id) : (v.board || []).map((b) => b.id).join('>') === rig.pedals.join('>')))); } catch { return false; }
};

// ---- grooves whose notes are in the code: name -> { before, list }
const started = () => mirror.repl.scheduler.started;
function copyOf(name) { const c = copies.get(name); return !c ? null : swap(mirror.code, c.list, c.list.map((x) => x.text)) == null ? 'edited' : 'same'; }
// only what differs is replaced, line by line where it can be, so that folded sections stay folded
function put(code) {
  const was = mirror.code.split('\n'), now = code.split('\n'), changes = [];
  const differ = (a, b, at) => { let i = 0, j = 0; const n = Math.min(a.length, b.length); while (i < n && a[i] === b[i]) i++; while (j < n - i && a.at(-1 - j) === b.at(-1 - j)) j++; if (a !== b) changes.push({ from: at + i, to: at + a.length - j, insert: b.slice(i, b.length - j) }); };
  if (was.length === now.length) { let at = 0; was.forEach((a, k) => { differ(a, now[k], at); at += a.length + 1; }); } else differ(mirror.code, code, 0);
  if (changes.length) mirror.editor.dispatch({ changes }); ours = code;
}
// runs the code after we changed it, playing or not; never code the reader is still typing
async function again() { if (played) await mirror.evaluate(started()); view.draw(); }

// Puts the groove `name` where the code has any of the grooves `from`: its name for theirs, its notes for theirs where they are
// unpacked. With from = [name] it is a new version of the same groove. Notes somebody edited are left alone.
// -> { found, edited: the groove whose notes were edited, or false, typing }
async function bring(name, from) {
  const g = grooveInfo(name), was = mirror.code, moved = []; let code = was, edited = false, found = false;
  for (const f of new Set(from)) {
    const c = copies.get(f), parts = [...(f === name ? [] : usesOf(code, f)), ...(c?.list ?? [])].map((x) => x.part).filter((p) => p && !g.names.includes(p));
    if (parts.length) throw new Error(`The groove "${name}" has no part called "${parts[0]}". Parts: ${g.names.join(', ')}`);
  }
  for (const f of new Set(from)) {
    const c = copies.get(f);
    if (c) {
      found = true;
      const calls = c.list.map((x) => rename(x.call, f, name));
      let texts; try { if (!g.open) throw 0; texts = c.list.map((x) => write(g, x.part, x.indent)); } catch { texts = null; } // it may not, or cannot, be unpacked: its name instead
      const next = swap(code, c.list, texts ?? calls);
      if (next == null) edited = f;
      else { code = next; copies.delete(f); if (texts) moved.push({ before: rename(c.before, f, name), list: c.list.map((x, i) => ({ ...x, call: calls[i], text: texts[i] })) }); }
    }
    if (f !== name && usesOf(code, f).length) { found = true; code = rename(code, f, name); }
  }
  if (moved.length) {
    const old = copies.get(name), all = [...(old ? [old] : []), ...moved];
    copies.set(name, { before: all[0].before, list: all.flatMap((x) => x.list).sort((x, y) => code.indexOf(x.text) - code.indexOf(y.text)) });
  }
  const typing = played && was !== ran && was !== ours;
  if (code !== was) { put(code); if (!typing) await again(); }
  view.draw();
  return { found, edited, typing: typing && code !== was };
}
beatsInBar.get = () => globalThis.NotesAbc.meter(view.state.meter).beats;
setInterval(() => { if (trial && started() && mirror.repl.scheduler.now() >= trial.bars - .02) mirror.stop(); view.tick(started()); if (LESSON) map.tick(started() ? mirror.repl.scheduler.now() : null); if (session) showSession(session, started() ? mirror.repl.scheduler.now() : null); }, 50);

async function play() { endTrial(); await mirror.prebaked; await webaudio.initAudio(); await mirror.evaluate(); }
const stop = () => mirror.stop();
async function update() { const on = started() && !trial; endTrial(); await mirror.prebaked; await mirror.evaluate(on); }
$('play').onclick = play;
$('stop').onclick = stop;
$('share').onclick = () => navigator.clipboard.writeText(link()).then(() => say('Link copied. It holds the code only: a groove is there by its name.'), () => say(link()));

// ---- messages with the page around the app
// In:  { type: "groove", groove } { type: "use", name, instead: [names] } { type: "code", code } { type: "play" } { type: "stop" }
// Out: { type: "ready" } { type: "state", started, error } { type: "groove" | "use", name, error, edited, found }       never the code or the notes
function tell(m) { if (host) parent.postMessage(m, host); }
addEventListener('message', (e) => {
  if (e.source !== parent || parent === window || !mayFrame(e.origin, LESSON || SITE)) return;
  host = e.origin; const m = e.data || {};
  if (LESSON && !['code', 'play', 'stop'].includes(m.type)) return; // a lesson only sends code
  if (toSite) toSite(m);
  if (m.type === 'groove' || m.type === 'use') {
    const name = m.type === 'use' ? m.name : m.groove?.name;
    try {
      if (m.type === 'groove') addGroove(m.groove); else if (!grooveInfo(name)) throw new Error(`There is no groove called "${name}"`);
    } catch (err) { return tell({ type: m.type, name: null, error: err.message }); }
    bring(name, m.type === 'use' ? [].concat(m.instead ?? []).filter((x) => typeof x === 'string') : [name]).then((how) => {
      if (how.edited) say(`The code has your edited copy of "${how.edited}", so it was left alone. To drop your edits, press Use the groove${how.edited === name ? '' : `, then choose "${name}" again`}.`);
      else if (how.typing) say(`"${name}" is in the code. Press Update to hear it.`);
      tell({ type: m.type, name, error: null, edited: !!how.edited, found: how.found || usesOf(mirror.code, name).length > 0 });
    }).catch((err) => { say(err.message, true); tell({ type: m.type, name, error: err.message }); });
  }
  else if (m.type === 'code' && typeof m.code === 'string') { if (LESSON) sendCode.flush(); copies.clear(); recorder.cancelled = true; mirror.setCode(m.code); if (LESSON) { clearTimeout(sendCode.timer); sendCode.timer = null; sendCode.tag = m.tag ?? null; if (Number(m.bars) > 0) $('bars').value = m.bars; } }
  else if (m.type === 'play') play();
  else if (m.type === 'stop') stop();
});

// ---- on the music site's Strudel page (site.js)
const toSite = SITE ? createSite({
  tell, code: () => mirror.code, meter: () => view.state.meter, started: () => started() && !trial,
  put: (c) => {
    if (c.say) return say(c.say, true); const same = mirror.code === ran; mirror.editor.dispatch({ changes: { from: c.from, to: c.to, insert: c.insert } });
    if (started() && !trial && same) update(); else say(started() ? 'The new tempo is in the code. Press Update to hear it.' : 'The new tempo is in the code.');
  },
  music: async (bars) => {
    if (trial) throw new Error('An example is playing. Press Stop first, then send your own music.');
    if (!started() && mirror.code !== ran) { await mirror.prebaked; await update(); if (mirror.repl.state.error) throw new Error('The code has a mistake: ' + (mirror.repl.state.error.message || mirror.repl.state.error)); }
    const band = heard.filter((x) => x.of === 'band'), list = band.length ? band : heard, x = list[0]; let notes; try { notes = view.give(bars); } catch (e) { if (!x) throw e; notes = { meter: view.state.meter, bars: 0, abc: null, parts: [], says: [e.message] }; }
    const q = globalThis.NotesAbc.meter(notes.meter).bar / 12; return { ...notes, tempo: Math.round(mirror.repl.scheduler.cps * 60 * q * 100) / 100, chart: x ? { abc: x.text, style: x.style || null, transpose: x.transpose, more: list.some((y) => y.text !== x.text) } : null };
  },
  untouched: (code) => code === START, write: (code) => { if (started()) mirror.stop(); mirror.setCode(code); say('Your other code is back. Press Play to hear it.'); },
  bring: async (codeOf, style) => { // the first way of playing the chords that this copy of the band can do
    await mirror.prebaked; endTrial(); if (started()) mirror.stop(); const before = mirror.code; let last = null;
    for (const how of [...(style ? ['style', 'band'] : []), 'plain', 'none']) { let code; try { code = codeOf(how); } catch (e) { throw new Error('Strudel could not read it: ' + e.message); } mirror.setCode(code); await update(); last = mirror.repl.state.error; if (!last) { say('Press Play to hear it.'); return; } }
    mirror.setCode(before); throw new Error('Strudel could not read it: ' + (last.message || last));
  },
  sound: () => { if (recorder.busy) return say('A recording is going on.'); $('each').checked = true; sendParts.now = true; $('rec').click(); },
}) : null;
const sendParts = { now: false };
if (SITE) { // kept in this browser, unless it came with a link: then your own code stays as it was
  const linked = !!codeFromLink(); let timer = null, changed = false; const save = () => { clearTimeout(timer); if (!linked && changed) keep(mirror.code); changed = false; }; // only what was changed here: another tab may have newer code
  mirror.editor.dispatch({ effects: StateEffect.appendConfig.of(EditorView.updateListener.of((u) => { if (u.docChanged) { changed = true; clearTimeout(timer); timer = setTimeout(save, 300); } })) }); addEventListener('pagehide', save);
}

// ---- in a lesson: what the student writes goes to the page around the app, which keeps it (and to nobody else)
const sendCode = { tag: null, timer: null, flush() { if (sendCode.timer == null) return; clearTimeout(sendCode.timer); sendCode.timer = null; tell({ type: 'code', tag: sendCode.tag, code: mirror.code }); } };
const map = LESSON ? createMap({ box: $('map'), bars: () => Math.max(1, Math.min(200, Math.round(Number($('bars').value)) || 16)) }) : null;
if (LESSON) {
  document.body.classList.add('lesson'); 
  mirror.editor.dispatch({ effects: StateEffect.appendConfig.of(EditorView.updateListener.of((u) => { if (u.docChanged) { clearTimeout(sendCode.timer); sendCode.timer = setTimeout(sendCode.flush, 150); } })) });
  $('bars').onchange = () => { if (played) map.draw(shownPattern(), mirror.code); };
}
// ---- Record: so many bars from the top, as one file, and if asked every part by itself
{
  let urls = []; const urlOf = (blob) => { const u = URL.createObjectURL(blob); urls.push(u); return u; }, save = (text, blob, name) => Object.assign(document.createElement('a'), { textContent: text, href: urlOf(blob), download: name });
  $('rec').onclick = async () => {
    if (recorder.busy) { recorder.cancelled = true; mirror.stop(); return say('The recording was stopped.'); }
    $('rec').textContent = 'Stop recording'; $('take').hidden = true; let r = null, failed = null; const each = $('each').checked;
    try { await webaudio.initAudio(); r = await record({ each, bars: Math.max(1, Math.min(200, Math.round(Number($('bars').value)) || 16)), stop, play: async () => { await play(); return !mirror.repl.state.error; }, tell: (b, n) => say(`Recording bar ${b} of ${n}`) }); } catch (e) { failed = e; console.error(e); }
    $('rec').textContent = 'Record'; const go = sendParts.now; sendParts.now = false; if (!r) { if (failed) say('The recording did not work: ' + failed.message, true); return; }
    urls.forEach((u) => URL.revokeObjectURL(u)); urls = []; $('take-play').src = $('take-save').href = urlOf(r.blob); const box = $('take-parts'), file = (p, i) => `${String(i + 1).padStart(2, '0')} ${p.name}.wav`; box.replaceChildren();
    if (each && r.parts.length) {
      const beats = globalThis.NotesAbc.meter(view.state.meter).beats, tempo = Math.round(r.cps * 60 * (globalThis.NotesAbc.meter(view.state.meter).bar / 12) * 100) / 100;
      box.append('Each part: ', save('all in one .zip', zip(await Promise.all(r.parts.map(async (p, i) => ({ name: file(p, i), bytes: new Uint8Array(await p.blob.arrayBuffer()) })))), 'my-parts.zip'), ...r.parts.flatMap((p, i) => [' · ', save(p.name, p.blob, file(p, i))]), ` (tempo ${tempo})`);
      if ((LESSON || SITE) && host) { const b = document.createElement('button'); b.textContent = 'Send the parts to the DAW'; b.onclick = () => { tell({ type: 'parts', tempo, meter: view.state.meter, beats, rate: r.rate, parts: r.parts.map((p) => ({ name: p.name, data: p.left.map((x, i) => (x + p.right[i]) / 2) })) }); say('The parts are on their way to the DAW.'); }; box.append(' ', b); if (go) setTimeout(() => b.click()); }
    }
    $('take').hidden = false; window.lastTake = { seconds: r.seconds, peak: r.peak, parts: r.parts }; say(`Recorded. Listen to it, then save it.${/\bambient\s*\(/.test(mirror.code) ? ' The Ambient Generator is not in it: it has a recorder of its own.' : ''}`);
  };
}

createSplits({ main: document.querySelector('main'), editor: $('editor'), col: $('split-col'), row: $('split-row'), help: $('help'), helpRow: $('split-help'), lesson: LESSON, onDone: () => view.draw() });
if (LESSON) { if (!localStorage.getItem('explore-lesson')) $('explore').open = false; new ResizeObserver(([e]) => document.documentElement.style.setProperty('--head', Math.ceil(e.target.offsetHeight) + 'px')).observe(document.querySelector('header')); }
// the code has the keyboard from the start, at its first character, so that the vim keys work at once. Not in a lesson (the page around it is being read), and not where that would bring up a keyboard on the screen
const atCode = () => { const a = document.activeElement; if (LESSON || matchMedia('(pointer: coarse)').matches || (a && a !== document.body)) return; mirror.editor.dispatch({ selection: { anchor: 0 } }); mirror.editor.focus(); };
atCode(); if (SITE) addEventListener('focus', atCode, { once: true }); // in the site's page the frame is given the keyboard a little later
say('Loading the sounds…');
mirror.prebaked.then(() => {
  ready = true; sayReady(); $('play').disabled = false;
  if (parent !== window) parent.postMessage({ type: 'ready' }, '*'); // says nothing but "ready", so any page may hear it
}, (e) => say('The sounds did not load: ' + e.message, true));

window.StrudelMusic = { howto: HOWTO, amps: ampTools, bandBar: { expandBand, findBand, playersOut }, help, reference, band: bandTools, ambient: { ...ambientTools, engine: ambientEngine, ...expandTools }, mirror, play, stop, link, explore, hear, place, rigList, grooveNames, webaudio, view, sounds, PEDALS, vimSwitch, midi: core.noteToMidi }; // for the tests
