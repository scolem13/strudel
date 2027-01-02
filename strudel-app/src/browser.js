// SPDX-License-Identifier: AGPL-3.0-or-later
// browser.js: every sound there is, which set it comes from, and one note of it to hear. The Explore panel lists them.
import { getAudioContext, initAudio, soundMap, superdough } from '@strudel/webaudio';

const SETS = ['piano', 'vcsl', 'tidal-drum-machines', 'uzu-drumkit', 'uzu-wavetables', 'mridangam', 'dirt', 'orchestra', 'musyng'], OURS = ['crunch', 'hammond', 'kick', 'snare', 'hat', 'wt_basic'];
const kind = (name, d) => (OURS.includes(name) ? 'ours' : name.startsWith('band_') ? 'band' : SETS.includes(d.tag) ? d.tag : d.type === 'soundfont' || /^gm_/.test(name) ? 'soundfont' : 'synth');
const BAND = /^band_(bass|ebass|piano|epiano|rhodes|wurli|\w*guitar|hammond)$/;
export function createSounds({ say }) {
  let all = [];
  async function hear(s) {
    await initAudio(); const v = { s: s.name, gain: 0.8 }; if (s.pitched) v.note = /crunch|bass$/.test(s.name) ? 40 : 60;
    for (let i = 0; i < 40; i++) { // a sample still loading when its moment comes is skipped, so the moment is put further off each time
      const from = performance.now(); await superdough({ ...v }, getAudioContext().currentTime + 0.1 + i * 0.4, 1).catch((e) => say(`${s.name}: ${e.message}`));
      if (performance.now() - from < 100 + i * 400) return;
    }
  }
  return { fill() {
    all = Object.entries(soundMap.get()).filter(([n]) => !n.startsWith('_')).map(([name, x]) => { const d = x.data || {}, set = kind(name, d); return { name, set, versions: Array.isArray(d.samples) ? d.samples.length : 1, pitched: ['soundfont', 'piano', 'uzu-wavetables', 'synth'].includes(set) || /^(crunch|hammond)$/.test(name) || name === 'wt_basic' || BAND.test(name) || !!(d.samples && !Array.isArray(d.samples)) }; }).sort((a, b) => a.name.localeCompare(b.name)); return all;
  }, get all() { return all; }, hear };
}
