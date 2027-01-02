// SPDX-License-Identifier: AGPL-3.0-or-later
// site.js: the whole app in the frame of the music site's Strudel page, at ?site=1. That page has a metronome, a mixer and a tuner, and
// other tools to send music to. This file tells it what they need and does what they ask. Messages (beside those in main.js):
//   In:  { type: "hello" } { type: "tempo", bpm }   quarter notes a minute, written into the code's setcpm( )
//        { type: "volume", v }   after everything else, so a recording here does not change
//        { type: "split" }   from now on each part has a channel, and so a fader, of its own; { type: "volume", part, v } is that fader (a recording of the whole has it, the files of the parts do not)
//        { type: "tune", abc, title, tempo, style, from }   becomes the code; what was there is kept -> { type: "took", error }      { type: "back" }   swaps the two
//        { type: "give", want, bars }   -> { type: "music", … }      { type: "sound" }   records, then sends { type: "parts", … }
//   Out: { type: "info", tempo, meter, key, title, old }   when they change; old: there is code to bring back
//        { type: "layers", names }   the parts heard lately, once they are split
//        { type: "clock", at, cycle, cps, beats, num }   bar `cycle` (from 0, with its fraction) is at `at`, in ms since 1970; { type: "clock" } when it stops
//        { type: "audio", rate, data }   what is heard, one channel, before the volume above: for the site's meter and tuner; with part: that part, before its fader
//        { type: "music", want, error | title, tempo, meter, bars, abc, says, chart: { abc, style, transpose, more }, parts: [{ name, sound, drums, events: [{ t, d, midi | piece, v }] }] }   t and d in quarter notes
// The code itself is never sent. It is kept in this browser, under the app's own address.
import { getAudioContext, getSuperdoughAudioController } from '@strudel/webaudio';
import { heardSince, levelOf, setLevel, startStrips } from './stems.js';
import { readAbc } from './abc.js';

export const SITE = new URLSearchParams(location.search).has('site') && parent !== window;
const KEY = 'site-code', OLD = 'site-code-old', MODES = { major: '', ionian: '', minor: 'm', aeolian: 'm', dorian: ' dor', phrygian: ' phr', lydian: ' lyd', mixolydian: ' mix', locrian: ' loc' };
export const kept = () => { try { return (SITE && localStorage.getItem(KEY)) || null; } catch { return null; } };
export const keep = (code) => { try { localStorage.setItem(KEY, code); } catch { /* private window */ } };

const old = () => { try { return localStorage.getItem(OLD); } catch { return null; } }, keepOld = (code) => { try { localStorage.setItem(OLD, code); } catch { /* private window */ } };

// ---- what the code says about itself
const TEMPO = /\bset(cpm|cps)\s*\(\s*([\d.]+)\s*(?:\/\s*([\d.]+)\s*)?\)/g, bare = (code) => code.replace(/\/\/.*$/gm, (x) => ' '.repeat(x.length)).replace(/\/\*[\s\S]*?\*\//g, (x) => x.replace(/[^\n]/g, ' '));
const quarters = (meter) => { const [n, d] = meter.split('/').map(Number); return n * 4 / d; }; // in a bar
export function tempoIn(code, meter) { const m = [...bare(code).matchAll(TEMPO)][0]; return m ? Math.round(m[2] / (m[3] || 1) * (m[1] === 'cps' ? 60 : 1) * quarters(meter) * 100) / 100 : null; }
// -> { from, to, insert } or { say }
export function putTempo(code, bpm, meter) {
  const plain = bare(code), all = [...plain.matchAll(/\bsetcp[ms]\s*\(/g)], want = `setcpm(${Math.round(bpm * 100) / 100}/${quarters(meter)})`;
  if (!all.length) return { from: 0, to: 0, insert: want + '\n\n' }; if (all.length > 1) return { say: 'The code sets the tempo in more than one place. Change it there.' };
  let i = all[0].index + all[0][0].length, deep = 1; while (i < plain.length && deep) { deep += plain[i] === '(' ? 1 : plain[i] === ')' ? -1 : 0; i++; } return deep ? { say: 'The line with the tempo is not finished.' } : { from: all[0].index, to: i, insert: want };
}
export function keyIn(code) {
  const c = bare(code), m = /\.scale\(\s*["'`]([A-G])([b#]?)-?\d?\s*:\s*([a-z]+)/i.exec(c); if (m && m[3].toLowerCase() in MODES) return m[1].toUpperCase() + m[2] + MODES[m[3].toLowerCase()];
  return /(?:^|`|\n)\s*K:\s*([A-G][b#]?\s*[a-zA-Z]*)/.exec(c)?.[1].trim() || null;
}
export const titleIn = (code) => /^\s*\/\/\s*(.+)/.exec(code)?.[1].trim().slice(0, 60) || '';

// ---- a tune from another tool, as code: a layer for each voice that has notes, and its chords: by the band in the style it had there, or on a piano
export function codeOf({ abc, title, tempo, style, from }, chords = style ? 'style' : 'plain') {
  const text = abc.replace(/`/g, '').replace(/\$\{/g, '$ {').trim(), t = readAbc(text), tune = globalThis.ABCJS.parseOnly(t.text)[0], clefs = (tune.lines.find((l) => l.staff)?.staff || []).flatMap((s) => s.voices.map(() => s.clef?.type)), q = quarters(t.meter);
  const sung = t.voices.map((v, i) => ({ n: i + 1, notes: v.length, drums: clefs[i] === 'perc' })).filter((v) => v.notes), play = sung.filter((v) => !v.drums), one = t.voices.length === 1, out = [`// ${(title || 'A tune').replace(/\s+/g, ' ')}${from ? ', from ' + from : ''}`, `setcpm(${Math.round(tempo > 0 ? tempo : t.cpm * q)}/${q})`, 'const tune = abc`\n' + text + '`'];
  if (!play.length && !t.chords.length) throw new Error('There are no notes or chords in it.');
  play.forEach((v, i) => out.push(`${play.length > 1 ? 'voice' + (i + 1) : 'melody'}: tune${one ? '' : `.voice(${v.n})`}.s("piano")`)); if (sung.length > play.length) out.push('// The drum staff is not played here.');
  if (t.chords.length && chords !== 'none') out.push(chords === 'plain' ? 'chords: tune.chords().voicing().s("piano").gain(.5)' : `band: band(tune${chords === 'style' ? `, { style: '${style}' }` : ''})`);
  return out.join('\n\n') + '\n';
}

// ---- the clock: the last note that was planned says when its bar is
const clock = { b: null };
export function planned(hap, t, cps) { if (SITE && hap.hasOnset?.() !== false && cps > 0) Object.assign(clock, { b: hap.whole.begin.valueOf(), t, cps }); }

const TAP = `registerProcessor('site-tap', class extends AudioWorkletProcessor { constructor() { super(); this.b = new Float32Array(2048); this.n = 0; } /* silence is not sent */
  process([i]) { const L = i[0], R = i[1] || L; for (let k = 0; k < 128; k++) this.b[this.n + k] = L ? (L[k] + R[k]) / 2 : 0; this.n += 128; if (this.n === 2048) { if (this.b.some((x) => x > 1e-5 || x < -1e-5)) this.port.postMessage(this.b); this.n = 0; } return true; } });`;

// does: { tell, code, meter, started, put(change), rerun, music(bars), sound() }
export function createSite(does) {
  let fader = null, wired = null, tap = null, asked = 1, told = '', on = false;
  // the fader sits between the end of the app and the speakers. Strudel makes a new end when its effects are reset
  const ear = (part) => { const ctx = getAudioContext(), n = new AudioWorkletNode(ctx, 'site-tap', { numberOfOutputs: 0, channelCount: 2, channelCountMode: 'explicit' }); n.port.onmessage = (e) => { if (on) does.tell({ type: 'audio', rate: ctx.sampleRate, data: e.data, ...(part ? { part } : {}) }); }; return n; };
  let split = false, names = ''; // the strips wait for the first sound
  async function wire() {
    const ctx = getAudioContext(), end = getSuperdoughAudioController().output.destinationGain; if (wired === end) return; wired = end;
    fader ??= new GainNode(ctx, { gain: asked }); fader.connect(ctx.destination); end.disconnect(ctx.destination); end.connect(fader);
    if (!tap) { tap = 'coming'; await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([TAP], { type: 'text/javascript' }))); tap = ear(); }
    if (tap !== 'coming') { wired.connect(tap); if (split) startStrips(ear); }
  }
  function tick() {
    const go = does.started(), code = does.code(), meter = does.meter();
    if (go) {
      wire().catch((e) => console.error(e)); if (split) { const list = heardSince(20000), s = list.join('|'); if (s !== names) { names = s; does.tell({ type: 'layers', names: list }); } } const ctx = getAudioContext();
      if (clock.b != null) does.tell({ type: 'clock', at: performance.timeOrigin + performance.now() + (clock.t - ctx.currentTime) * 1000, cycle: clock.b, cps: clock.cps, beats: globalThis.NotesAbc.meter(meter).beats, num: Number(meter.split('/')[0]) });
    } else if (on) { clock.b = null; does.tell({ type: 'clock' }); }
    on = go;
    const info = { tempo: go && clock.b != null ? Math.round(clock.cps * 60 * quarters(meter) * 100) / 100 : tempoIn(code, meter), meter, key: keyIn(code), title: titleIn(code), old: !!old() }, s = JSON.stringify(info); if (s !== told) { told = s; does.tell({ type: 'info', ...info }); }
  }
  setInterval(tick, 100);
  window.siteFader = (part) => (part ? levelOf(part) : fader?.gain.value ?? null); // for the tests
  return async (m) => { // a message from the page -> true if it was one of these
    if (m.type === 'hello') { told = ''; return true; }
    if (m.type === 'volume' && typeof m.part === 'string' && m.v >= 0 && m.v <= 2) { setLevel(m.part.slice(0, 80), m.v); return true; }
    if (m.type === 'split') { split = true; if (tap && tap !== 'coming') startStrips(ear); return true; }
    if (m.type === 'tune' && typeof m.abc === 'string') { const before = does.code(); try { await does.bring((how) => codeOf({ abc: m.abc.slice(0, 200000), title: String(m.title || '').slice(0, 60), tempo: Number(m.tempo), style: /^[\w-]{1,40}$/.test(m.style) ? m.style : null, from: String(m.from || '').slice(0, 40) }, how), m.style); if (before !== does.code() && !does.untouched(before)) keepOld(before); does.tell({ type: 'took' }); } catch (e) { does.tell({ type: 'took', error: e.message }); } told = ''; return true; }
    if (m.type === 'back') { const o = old(); if (o != null) { keepOld(does.code()); does.write(o); } return true; }
    if (m.type === 'volume' && m.v >= 0 && m.v <= 2) { asked = m.v; if (fader) fader.gain.setTargetAtTime(asked, getAudioContext().currentTime, .015); return true; }
    if (m.type === 'tempo' && m.bpm >= 10 && m.bpm <= 400) { does.put(putTempo(does.code(), m.bpm, does.meter())); return true; }
    if (m.type === 'give') { const want = String(m.want); try { does.tell({ type: 'music', want, ...(await does.music(Math.max(0, Math.min(64, Math.round(Number(m.bars)) || 0)))), title: titleIn(does.code()) }); } catch (e) { does.tell({ type: 'music', want, error: e.message }); } return true; }
    if (m.type === 'sound') { does.sound(); return true; }
    return false;
  };
}
