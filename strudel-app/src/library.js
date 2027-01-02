// SPDX-License-Identifier: AGPL-3.0-or-later
// library.js: all the sounds strudel.cc has, from the local copy in sounds/ (scripts/get-sounds.py; orchestra and musyng: scripts/get-orchestra.mjs). A set that is not there is left out.
import { aliasBank, samples } from '@strudel/webaudio';
import { registerSoundfonts, setSoundfontUrl } from '@strudel/soundfonts';

const BASE = location.origin + '/sounds/';
const SETS = { piano: 'piano', vcsl: 'VCSL', 'tidal-drum-machines': 'tidal-drum-machines/machines', 'uzu-drumkit': 'uzu-drumkit', 'uzu-wavetables': 'uzu-wavetables', mridangam: 'mrid', dirt: 'Dirt-Samples', orchestra: 'orchestra', musyng: 'musyng' };

export async function loadLibrary() {
  const missing = [], online = globalThis.STRUDEL_ONLINE?.sounds; // the online copy: only sets with a clear license, and nothing is missing
  await Promise.all(Object.entries(SETS).filter(([name]) => !online || online.includes(name)).map(async ([name, folder]) => {
    const r = await fetch(BASE + name + '.json'); if (!r.ok) { missing.push(name); return; }
    await samples(await r.json(), BASE + folder + '/', { prebake: true, tag: name });
  }));
  if (online) return missing;
  if (!missing.includes('tidal-drum-machines')) await aliasBank(BASE + 'tidal-drum-machines-alias.json');
  // Strudel lists the General MIDI sounds without looking whether they are there, so one is asked for first
  if ((await fetch(BASE + 'soundfonts/1080_JCLive_sf2_file.js', { method: 'HEAD' })).ok) { setSoundfontUrl(BASE + 'soundfonts'); registerSoundfonts(); } else missing.push('soundfonts');
  return missing;
}
