// SPDX-License-Identifier: AGPL-3.0-or-later
// site.js: the whole app in the frame of the music site's Strudel page, at ?site=1. That page has a metronome, a mixer and a tuner, and
// other tools to send music to. This file tells it what they need and does what they ask. Messages (beside those in main.js):
//   In:  { type: "hello" } { type: "tempo", bpm }   quarter notes a minute, written into the code's setcpm( )
//        { type: "volume", v }   after everything else, so a recording here does not change
//        { type: "give", want, bars }   -> { type: "music", … }      { type: "sound" }   records, then sends { type: "parts", … }
//   Out: { type: "info", tempo, meter, key, title }   when they change
//        { type: "clock", at, cycle, cps, beats, num }   bar `cycle` (from 0, with its fraction) is at `at`, in ms since 1970; { type: "clock" } when it stops
//        { type: "audio", rate, data }   what is heard, one channel, before the volume above: for the site's meter and tuner
//        { type: "music", want, error | title, tempo, meter, bars, abc, says, chart: { abc, style, transpose, more }, parts: [{ name, sound, drums, events: [{ t, d, midi | piece, v }] }] }   t and d in quarter notes
// The code itself is never sent. It is kept in this browser, under the app's own address.
import { getAudioContext, getSuperdoughAudioController } from '@strudel/webaudio';

export const SITE = new URLSearchParams(location.search).has('site') && parent !== window;
const KEY = 'site-code', MODES = { major: '', ionian: '', minor: 'm', aeolian: 'm', dorian: ' dor', phrygian: ' phr', lydian: ' lyd', mixolydian: ' mix', locrian: ' loc' };
export const kept = () => { try { return (SITE && localStorage.getItem(KEY)) || null; } catch { return null; } };
export const keep = (code) => { try { localStorage.setItem(KEY, code); } catch { /* private window */ } };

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

// ---- the clock: the last note that was planned says when its bar is
const clock = { b: null };
export function planned(hap, t, cps) { if (SITE && hap.hasOnset?.() !== false && cps > 0) Object.assign(clock, { b: hap.whole.begin.valueOf(), t, cps }); }

const TAP = `registerProcessor('site-tap', class extends AudioWorkletProcessor { constructor() { super(); this.b = new Float32Array(2048); this.n = 0; }
  process([i]) { const L = i[0], R = i[1] || L; for (let k = 0; k < 128; k++) this.b[this.n + k] = L ? (L[k] + R[k]) / 2 : 0; this.n += 128; if (this.n === 2048) { this.port.postMessage(this.b); this.n = 0; } return true; } });`;

// does: { tell, code, meter, started, put(change), rerun, music(bars), sound() }
export function createSite(does) {
  let fader = null, wired = null, tap = null, asked = 1, told = '', on = false;
  // the fader sits between the end of the app and the speakers. Strudel makes a new end when its effects are reset
  async function wire() {
    const ctx = getAudioContext(), end = getSuperdoughAudioController().output.destinationGain; if (wired === end) return; wired = end;
    fader ??= new GainNode(ctx, { gain: asked }); fader.connect(ctx.destination); end.disconnect(ctx.destination); end.connect(fader);
    if (!tap) { tap = 'coming'; await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([TAP], { type: 'text/javascript' }))); tap = new AudioWorkletNode(ctx, 'site-tap', { numberOfOutputs: 0, channelCount: 2, channelCountMode: 'explicit' }); tap.port.onmessage = (e) => { if (on) does.tell({ type: 'audio', rate: ctx.sampleRate, data: e.data }); }; }
    if (tap !== 'coming') wired.connect(tap);
  }
  function tick() {
    const go = does.started(), code = does.code(), meter = does.meter();
    if (go) {
      wire().catch((e) => console.error(e)); const ctx = getAudioContext();
      if (clock.b != null) does.tell({ type: 'clock', at: performance.timeOrigin + performance.now() + (clock.t - ctx.currentTime) * 1000, cycle: clock.b, cps: clock.cps, beats: globalThis.NotesAbc.meter(meter).beats, num: Number(meter.split('/')[0]) });
    } else if (on) { clock.b = null; does.tell({ type: 'clock' }); }
    on = go;
    const info = { tempo: go && clock.b != null ? Math.round(clock.cps * 60 * quarters(meter) * 100) / 100 : tempoIn(code, meter), meter, key: keyIn(code), title: titleIn(code) }, s = JSON.stringify(info); if (s !== told) { told = s; does.tell({ type: 'info', ...info }); }
  }
  setInterval(tick, 100);
  window.siteFader = () => fader?.gain.value ?? null; // for the tests
  return async (m) => { // a message from the page -> true if it was one of these
    if (m.type === 'hello') { told = ''; return true; }
    if (m.type === 'volume' && m.v >= 0 && m.v <= 2) { asked = m.v; if (fader) fader.gain.setTargetAtTime(asked, getAudioContext().currentTime, .015); return true; }
    if (m.type === 'tempo' && m.bpm >= 10 && m.bpm <= 400) { does.put(putTempo(does.code(), m.bpm, does.meter())); return true; }
    if (m.type === 'give') { const want = String(m.want); try { does.tell({ type: 'music', want, ...(await does.music(Math.max(0, Math.min(64, Math.round(Number(m.bars)) || 0)))), title: titleIn(does.code()) }); } catch (e) { does.tell({ type: 'music', want, error: e.message }); } return true; }
    if (m.type === 'sound') { does.sound(); return true; }
    return false;
  };
}
