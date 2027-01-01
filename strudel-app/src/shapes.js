// SPDX-License-Identifier: AGPL-3.0-or-later
// shapes.js: wt_basic, a wavetable of the plain synth shapes, made here (no file from any synth). .wt(0) to .wt(1) goes
// sine, triangle, sawtooth, square, narrow pulse, and blends between neighbors. Strudel's oscillator reads a table as it is, which whistles
// on high notes, so there is a table for each octave with no more harmonics than fit there.
import { getAudioContext, getFrequencyFromValue, onTriggerSynth, registerSound } from '@strudel/webaudio';

const N = 2048, SIN = Float64Array.from({ length: N }, (_, i) => Math.sin((2 * Math.PI * i) / N)), odd = (k) => k % 2;
// how strong harmonic k is. All start their round together, so that a blend never cancels the lowest harmonic
export const SHAPES = {
  sine: (k) => [k === 1 ? 1 : 0, 0], triangle: (k) => [odd(k) ? (8 / Math.PI ** 2) * (k % 4 === 1 ? 1 : -1) / k ** 2 : 0, 0], sawtooth: (k) => [2 / Math.PI / k, 0], square: (k) => [odd(k) ? 4 / Math.PI / k : 0, 0],
  pulse: (k) => { const a = (4 / Math.PI / k) * Math.sin(Math.PI * k * 0.2), at = Math.PI * k / 2; return [a * Math.sin(at), a * Math.cos(at)]; }, // high for a fifth of the round
};
export function frame(shape, harmonics) {
  const f = new Float32Array(N); for (let k = 1; k <= harmonics; k++) { const soft = harmonics > 1 ? Math.sin((Math.PI * k) / (harmonics + 1)) / ((Math.PI * k) / (harmonics + 1)) : 1, [s, c] = SHAPES[shape](k).map((x) => x * soft); if (s || c) for (let i = 0; i < N; i++) f[i] += s * SIN[(k * i) % N] + c * SIN[(k * i + N / 4) % N]; }
  const top = f.reduce((a, x) => Math.max(a, Math.abs(x)), 0); return f.map((x) => (x / top) * 0.9);
}
function wav(samples, rate) { // 32-bit float, at the rate of the audio, so that nothing is resampled
  const b = new DataView(new ArrayBuffer(44 + samples.length * 4)), text = (at, s) => [...s].forEach((c, i) => b.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'); b.setUint32(4, 36 + samples.length * 4, true); text(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 3, true); b.setUint16(22, 1, true); b.setUint32(24, rate, true); b.setUint32(28, rate * 4, true); b.setUint16(32, 4, true); b.setUint16(34, 32, true); text(36, 'data'); b.setUint32(40, samples.length * 4, true);
  samples.forEach((x, i) => b.setFloat32(44 + i * 4, x, true)); return URL.createObjectURL(new Blob([b.buffer], { type: 'audio/wav' }));
}
const made = new Map();
export function tableFor(hz, rate) {
  const harmonics = 2 ** Math.max(0, Math.min(9, Math.floor(Math.log2(rate / 2 / hz))));
  if (!made.has(harmonics)) { const all = new Float32Array(N * Object.keys(SHAPES).length); Object.keys(SHAPES).forEach((s, i) => all.set(frame(s, harmonics), i * N)); made.set(harmonics, wav(all, rate)); } return made.get(harmonics);
}
export const registerShapes = () => {
  for (let hz = 20; hz < 24000; hz *= 2) tableFor(hz, getAudioContext().sampleRate); // made now: a note whose table is not ready is left out
  registerSound('wt_basic', (t, value, onended, cps) => onTriggerSynth(t, value, onended, [tableFor(getFrequencyFromValue(value), getAudioContext().sampleRate)], cps, N), { type: 'wavetable', tables: ['wt_basic'] });
};
