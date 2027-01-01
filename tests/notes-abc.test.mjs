// notes-abc.test.mjs: what is written adds up and says the notes that went in.   node tests/notes-abc.test.mjs    NEG=1 must fail
import { createRequire } from 'node:module'; const q = createRequire(import.meta.url), E = '../engines/notation/';
q(E + 'beam-rules.js'); q(E + 'band-notation.js'); const N = q(E + 'notes-abc.js'), B = globalThis.BeamRules;
let bad = 0; const ck = (n, ok, i = '') => { if (!ok || process.env.V) console.log((ok ? 'ok   ' : 'FAIL ') + n, i); if (!ok) bad++; };
const SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
// reads the ABC back: [onset in sixteenths, midi or letter] for one voice, checking every bar's length
function back(abc, id, barLen, drums) {
  const body = abc.split('\n').filter((l) => l.startsWith(`[V:${id}]`)).map((l) => l.slice(id.length + 4)).join(' '), out = [], open = {};
  B.read(body.replace(/!open!\[([^\]]*)!style=x!g/g, '[$1!open!!style=x!g').replace(/!open!!style=x!([a-g])/gi, '$1,,').replace(/!style=x!([a-g])/gi, '$1,').replace(/!style=harmonic!([a-g])/gi, '$1,,,'), 16).filter((b) => b.items.length).forEach((b, i) => {
    let t = 0; const acc = {};
    for (const x of b.items) { const names = x.rest ? [] : x.core.match(/[_^=]*[A-Ga-g][,']*/g);
      for (const n of names) { const [, a, l] = /([_^=]*)(.*)/.exec(n); if (a) acc[l] = a === '^' ? 1 : a === '_' ? -1 : 0;
        if (drums) { out.push([i * barLen + t, l]); continue; }
        const was = open[l], m = 60 + SEMI[l[0].toUpperCase()] + (/[a-g]/.test(l) ? 12 : 0) + 12 * (l.split("'").length - l.split(',').length) + (was && !a && !(l in acc) ? was.acc : acc[l] || 0);
        if (!was) out.push([i * barLen + t, m]); open[l] = x.tie ? { acc: was && !(l in acc) ? was.acc : acc[l] || 0 } : null; }
      t += x.D; }
    ck('a bar adds up', Math.abs(t - barLen) < 1e-6, [i, t, barLen, body]);
  });
  return out;
}
let s = 11; const rnd = (n) => (s = (s * 1103515245 + 12345) % 2147483648, Math.floor(s / 65536) % n);
for (let k = 0; k < 600; k++) {
  const m = ['4/4', '3/4', '2/4', '6/8', '12/8', '5/4', '7/8'][k % 7], M = N.meter(m), bars = 1 + rnd(4), total = bars * M.bar, ev = []; let t = 0;
  while (t < total) { const b = Math.floor(t / M.tick), trip = M.tick === 12 && t % 12 === 0 && rnd(5) === 0;
    if (trip) { for (const o of [0, 4, 8]) ev.push([t + o, 4]); t += 12; } else { const L = 3 * (1 + rnd(9)); if (rnd(4)) ev.push([t, Math.min(L, total - t)]); t += L; if (t % 12 && M.tick === 12 && rnd(2)) t = Math.ceil(t / 12) * 12; } }
  if (!ev.length) continue;
  const events = ev.flatMap(([a, L]) => { const p = 45 + rnd(30); return (rnd(3) ? [p] : [p, p + 4, p + 7]).map((midi) => ({ start: a / M.bar, len: L / M.bar, midi })); });
  const r = N.write({ meter: m, bars, staves: [{ name: 'x', events }] }); if (process.env.NEG && k === 50) r.abc = r.abc.replace(/([A-G])(?=[^\n]*$)/, (x) => x === 'C' ? 'D' : 'C');
  const want = events.map((e) => [Math.round(e.start * M.bar) / 3, e.midi]), key = (l) => l.map((x) => x[0].toFixed(3) + ':' + x[1]).sort().join(' ');
  ck('the notes come back ' + m, key(want) === key(back(r.abc, 'P1', M.bar / 3)), [r.abc, key(want), key(back(r.abc, 'P1', M.bar / 3))]);
  for (const l of r.abc.split('\n').filter((x) => x.startsWith('[V:'))) ck('it obeys the beaming rules', !B.problems(l.slice(5).trim(), { meter: m, unit: 16 }).length, l);
}
const d = N.write({ meter: '4/4', bars: 1, staves: [{ name: 'Drums', drums: true, events: [['kick', 0], ['hatClosed', 0], ['hatClosed', .125], ['snare', .25], ['hatOpen', .25], ['kick', .625]].map(([piece, start]) => ({ piece, start, len: .06 })) }] });
ck('drums', JSON.stringify(back(d.abc, 'P1U', 16, true)) === '[[0,"g,"],[2,"g,"],[4,"c"],[4,"g,,"]]' && /\[V:P1D\] F4 x4 x2 F2 x4|\[V:P1D\] F4 x4 x2F2 x4|\[V:P1D\] F4 /.test(d.abc), d.abc);
const sw = N.write({ meter: '4/4', bars: 1, staves: [{ name: 'x', events: [[0, .6], [.66, .3], [1.02, .9]].map(([a, L]) => ({ start: a / 4, len: L / 4, midi: 60 })) }] }); ck('uneven timing goes to the nearest triplet', /\(3:2:2 ?C4 ?C2 C4/.test(sw.abc.replace(/ +/g, ' ')) , sw.abc);
console.log(d.abc + '\n' + sw.abc); console.log(bad ? bad + ' FAILED' : 'all ok'); process.exit(bad ? 1 : 0);
