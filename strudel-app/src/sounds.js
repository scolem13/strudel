// SPDX-License-Identifier: AGPL-3.0-or-later
// sounds.js: instruments from engines/sounds, given to Strudel with registerSound.
import { getAudioContext, registerSound } from '@strudel/webaudio';
import { valueToMidi } from '@strudel/core';

export const AMPS = { crunch: 'rkguitar', hammond: 'hammond' }; // Strudel name -> BandSounds name. The amp is put on by rig.js
export const strips = new Map(); // a rig's orbit -> where its amp comes out: the place the organ's drawbars belong to
let _bank;
export const bank = () => (_bank ??= globalThis.BandSounds.create(getAudioContext()));

export async function loadSounds() {
  await bank().load(Object.values(AMPS));
}
loadSounds.register = () => {
  for (const [name, inst] of Object.entries(AMPS)) {
    registerSound(name, (t, value, onended) => {
      const node = new GainNode(getAudioContext());
      const voice = bank().play(inst, { midi: valueToMidi(value, inst === 'hammond' ? 60 : 52), vel: value.touch ?? 0.7, dur: value.duration, raw: true, strip: strips.get(value.orbit) }, t, node);
      if (!voice) return;
      voice.src.addEventListener('ended', onended);
      return { node, stop: (at) => { try { voice.src.stop(at); } catch { /* already over */ } } };
    }, { type: 'sample' });
  }
  for (const piece of globalThis.MadeKit.pieces) {
    registerSound(piece, (t, _value, onended) => {
      const hit = globalThis.MadeKit.play(getAudioContext(), piece, t);
      hit.source.addEventListener('ended', onended);
      return hit;
    }, { type: 'synth' });
  }
}
