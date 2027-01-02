// SPDX-License-Identifier: AGPL-3.0-or-later
// practice.js: a practice session as code: repeats, breaks and tempo changes, written with ordinary for loops.
//   practice((p) => {
//     for (let bpm = 60; bpm <= 100; bpm += 10) {
//       p.countIn(1)                                   a bar of clicks
//       p.play(tune.s("piano"), { bpm, times: 2 })     at 60, 70, ... beats a minute
//       p.rest(2, { click: true })                     two bars for you to answer in
//     }
//     p.break('1:00')                                  a minute off
//     p.play(tune.s("piano"), { bpm: [60, 120], times: 4 })   speeding up all the way through
//   })
// play options: bars (how long the music is; found by itself when it repeats within 32 bars), times, or for: '2:00' (as many whole times as come
// nearest), bpm (stays as it was when left out), click, name. The session starts at the first bar and stops by itself; { loop: true } goes round.
import { Fraction, Hap, isPattern, Pattern, reify, TimeSpan } from '@strudel/core';

const words = (x) => (isPattern(x) ? x.firstCycle(true).map((h) => [h.value].flat().join(':')).join(' ') : String(x)); // "..." is a pattern by the time it gets here
export function seconds(x) {
  if (typeof x === 'number') return x; const m = /^(?:(\d+):)?(?:(\d+):)?(\d+(?:\.\d+)?)\s*(s|m|min)?$/.exec(words(x).trim()); if (!m) throw new Error(`practice: "${words(x)}" is not a time. Write '1:30', '90s' or '2m'.`);
  return m[4]?.[0] === 'm' ? +m[3] * 60 : (m[2] != null ? +m[1] * 3600 + +m[2] * 60 : (+m[1] || 0) * 60) + +m[3];
}
export const clock = (s) => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), p = (n) => String(n).padStart(2, '0'); return h ? `${h}:${p(m)}:${p(s % 60)}` : `${m}:${p(s % 60)}`; };

const sign = (h, from) => `${(h.whole.begin.valueOf() - from).toFixed(4)} ${(h.whole.end.valueOf() - from).toFixed(4)} ${JSON.stringify(h.value)}`;
const cycle = (pat, n) => pat.queryArc(n, n + 1).filter((h) => h.hasOnset()).map((h) => sign(h, n)).sort();
// how many bars until it comes round again. The first time round is left out: a tune with a pickup begins differently
function lengthOf(pat) {
  const seen = [], at = (n) => (seen[n] ??= cycle(pat, n).join('\n'));
  for (let n = 1; n <= 32; n++) { let same = true; for (let i = 0; same && i < n; i++) same = at(n + i) === at(2 * n + i); if (same) { if (!seen.join('').trim()) throw new Error('practice: there are no notes in this music'); return n; } }
  throw new Error('practice: the music does not repeat within 32 bars, so say how long it is, as { bars: 8 }');
}
const positive = (what, x, whole) => { const n = Number(x); if (!(n > 0) || !Number.isFinite(n) || (whole && !Number.isInteger(n))) throw new Error(`practice: ${what} must be a ${whole ? 'whole ' : ''}number above 0, not ${words(x)}`); return n; };
const known = (o, list) => { for (const k of Object.keys(o)) if (!list.includes(k)) throw new Error(`practice: there is no option "${k}". Options: ${list.join(', ')}`); };

let made = null; // the plan of the session in the code last run
export const plan = { begin() { made = null; }, take() { return made; } };
export const beatsInBar = { get: () => 4 };

export function practice(write, options = {}) {
  if (typeof write !== 'function') throw new Error('practice: write practice((p) => { ... })');
  known(options, ['loop']); const beats = beatsInBar.get(), steps = []; let bpm = 100, at = 0;
  // beats a minute at beat b of a step; a glide goes up in even steps, one a beat
  const tempo = (s, b) => (s.bpm[0] === s.bpm[1] ? s.bpm[0] : s.bpm[0] + (s.bpm[1] - s.bpm[0]) * b / Math.max(1, s.bars * beats - 1));
  const add = (s) => {
    if (at + s.bars > 5000 || steps.length > 2000) throw new Error('practice: the session is too long (over 5000 bars). Does a loop never end?');
    s.start = at; at += s.bars; s.seconds = 0; for (let b = 0; b < s.bars * beats; b++) s.seconds += 60 / tempo(s, b); steps.push(s);
  };
  const speed = (x) => { if (x == null) return [bpm, bpm]; const l = [isPattern(x) ? words(x) : x].flat().map((v) => positive('bpm', v)); if (l.length > 2) throw new Error('practice: bpm takes one number, or two for a glide: [60, 90]'); bpm = l.at(-1); return [l[0], bpm]; };
  write({
    play(pat, o = {}) {
      if (!isPattern(pat)) throw new Error('practice: play what? Give it music first: p.play(note("c e g"), { bpm: 80 })'); known(o, ['bars', 'times', 'for', 'bpm', 'click', 'name']);
      const len = o.bars == null ? lengthOf(pat) : positive('bars', o.bars, true), b = speed(o.bpm); let times = o.times == null ? 1 : positive('times', o.times, true);
      if (o.for != null) { if (o.times != null) throw new Error('practice: give times or for, not both'); times = Math.max(1, Math.round(positive('for', seconds(o.for)) * (b[0] + b[1]) / 2 / 60 / beats / len)); }
      const first = new Set(cycle(pat, 0)), over = o.bars == null && cycle(pat, len * times).some((x) => !first.has(x)); // a tune with a pickup ends in the bar after
      add({ kind: 'play', pat, first, len, times, over, bars: len * times + (over ? 1 : 0), bpm: b, click: !!o.click, name: o.name == null ? '' : words(o.name) });
    },
    rest(bars = 1, o = {}) { known(o, ['bpm', 'click', 'name']); add({ kind: 'rest', bars: positive('bars', bars, true), bpm: speed(o.bpm), click: !!o.click, name: o.name == null ? (o.click ? 'Your turn' : 'Rest') : words(o.name) }); },
    countIn(bars = 1, o = {}) { known(o, ['bpm']); add({ kind: 'count', bars: positive('bars', bars, true), bpm: speed(o.bpm), click: true, name: 'Count-in', follow: o.bpm == null }); },
    break(time = '1:00', o = {}) { known(o, ['name']); const s = positive('a break', seconds(time)), bars = Math.max(1, Math.round(s * bpm / 60 / beats)), b = bars * beats * 60 / s; add({ kind: 'break', bars, bpm: [b, b], click: false, name: o.name == null ? 'Break' : words(o.name) }); },
    get bpm() { return bpm; },
  });
  if (!steps.length) throw new Error('practice: the session is empty');
  // a count-in is in the tempo of what comes after it
  steps.forEach((s, i) => { if (s.follow && steps[i + 1] && steps[i + 1].kind !== 'break') { const b = steps[i + 1].bpm[0]; s.bpm = [b, b]; s.seconds = s.bars * beats * 60 / b; } });
  let sum = 0; for (const s of steps) { s.from = sum; sum += s.seconds; }
  const total = at, loop = !!options.loop; made = { steps, total, seconds: sum, beats, loop };
  return new Pattern((state) => {
    const out = [], begin = state.span.begin, end = state.span.end;
    const put = (from, len, value) => { const whole = new TimeSpan(Fraction(from), Fraction(from).add(len)), part = whole.intersection(state.span); if (part && from >= 0) out.push(new Hap(whole, part, value)); };
    for (let c = Math.max(0, Math.floor(begin.valueOf())); c <= end.valueOf() && (c < end.valueOf() || begin.equals(end)); c++) {
      const round = loop ? Math.floor(c / total) * total : 0, n = c - round;
      if (n >= total) { if (n === total) put(c, 1, { control: 'end' }); continue; }
      const s = steps.findLast((x) => x.start <= n), bar = n - s.start, shift = Fraction(round + s.start), glide = s.bpm[0] !== s.bpm[1];
      for (let b = 0; b < beats; b++) {
        const t = Fraction(c).add(Fraction(b).div(beats)), len = Fraction(1).div(beats);
        if (b === 0 || glide) put(t, len, { cps: tempo(s, bar * beats + b) / 60 / beats, control: 'tempo' });
        if (s.click) put(t, len, { s: 'hat', velocity: b ? .45 : 1, gain: b ? .6 : 1, click: true });
      }
      if (s.kind !== 'play') continue;
      const span = new TimeSpan(Fraction(c), Fraction(c + 1)).intersection(state.span); if (!span) continue; const until = Fraction(s.start + round + s.bars), tail = s.over && bar === s.bars - 1;
      for (const h of s.pat.query(state.setSpan(new TimeSpan(span.begin.sub(shift), span.end.sub(shift))))) {
        if (!h.whole || h.whole.begin.lt(0) || (tail && h.whole.begin.gte(bar) && s.first.has(sign(h, bar)))) continue;
        const whole = new TimeSpan(h.whole.begin.add(shift), h.whole.end.add(shift).min(until)); out.push(new Hap(whole, new TimeSpan(h.part.begin.add(shift), h.part.end.add(shift).min(until)), h.value, h.context));
      }
    }
    return out;
  });
}

// where a session is at cycle `now` -> { step, index, bar, round, left (seconds), next }
export function whereIn(p, now) {
  const n = p.loop ? now % p.total : now; if (n >= p.total) return null; const index = p.steps.findLastIndex((s) => s.start <= n), step = p.steps[index], bar = Math.floor(n - step.start);
  return { step, index, bar, time: step.kind === 'play' ? Math.min(step.times, Math.floor(bar / step.len) + 1) : 1, inStep: step.seconds * (n - step.start) / step.bars, left: p.seconds - step.from - step.seconds * (n - step.start) / step.bars, next: p.steps[index + 1] };
}
// what the grid and the notation show at cycle `now`: the music being practiced, counted from its own first bar. In a count-in it is the music that
// comes next, in a rest or a break the music before it. -> { base: the cycle of its first bar, len (bars), times, all: bars until the step ends, bar: the one that sounds, or -1 } or null
export function shownIn(p, now) {
  const n = p.loop ? now % p.total : Math.min(now, p.total - 1e-6), round = Math.floor(now / p.total) * (p.loop ? p.total : 0), i = p.steps.findLastIndex((s) => s.start <= n), here = p.steps[i], play = (s) => s?.kind === 'play';
  const s = play(here) ? here : here.kind === 'count' ? p.steps.slice(i).find(play) || p.steps.findLast(play) : p.steps.slice(0, i).findLast(play) || p.steps.find(play); if (!s) return null;
  const on = s === here && now - round < p.total, bar = on ? Math.floor(n - s.start) : 0, time = Math.min(s.times - 1, Math.floor(bar / s.len)), base = time * s.len; // the bar after the last time holds the end of a tune with a pickup
  return { base: round + s.start + base, len: s.len + (s.over && time === s.times - 1 ? 1 : 0), times: s.times, all: s.bars - base, bar: on ? bar - base : -1 };
}
export function createPracticeBar(box) {
  const now = document.createElement('strong'), more = document.createElement('span'), bar = document.createElement('progress'); box.append(now, ' ', more, bar); box.hidden = true; bar.setAttribute('aria-label', 'How much of the session is done'); let was = '';
  const title = (s) => (s.name || 'Play') + (s.kind === 'break' ? ` ${clock(s.seconds)}` : ` at ${Math.round(s.bpm[0])}${s.bpm[0] !== s.bpm[1] ? ` to ${Math.round(s.bpm[1])}` : ''} bpm`);
  return (p, t) => { // p: the plan or null; t: the cycle, or null when stopped
    box.hidden = !p; if (!p) return; const w = t == null ? null : whereIn(p, Math.max(0, t)); let a, b;
    if (!w) { a = `Session of ${clock(p.seconds)}`; b = `${p.steps.length} ${p.steps.length === 1 ? 'step' : 'steps'}, ${p.total} bars${p.loop ? ', round and round' : ''}.`; bar.value = t == null ? 0 : 1; }
    else { const s = w.step; a = s.kind === 'break' ? `${s.name}: ${clock(s.seconds - w.inStep)} left` : title(s);
      b = (s.kind === 'break' ? '' : `${s.times > 1 ? `Time ${w.time} of ${s.times}, b` : 'B'}ar ${(s.len ? Math.min(w.bar, s.len * s.times - 1) % s.len : w.bar) + 1} of ${s.len || s.bars}. `) + (w.next ? `Next: ${title(w.next)}. ` : '') + `${clock(w.left)} left.`; bar.value = 1 - w.left / p.seconds; }
    if (a + b !== was) { was = a + b; now.textContent = a; more.textContent = b; }
  };
}
