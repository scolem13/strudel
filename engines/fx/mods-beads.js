// mods-beads.js: the String of Grains pedal: a port to JavaScript of the open-source code of a granular effect by Emilie Gillet.
// It keeps the structure, names and constants of the C++ (folders beads/dsp, stmlib and parts of beads/), so the two can be read side by
// side. `f` = Math.fround: every step is rounded as the original's 32-bit numbers are, and the random numbers come in the same order, so the
// port gives the same samples as the original compiled for a Mac (tests/fx/beads.test.js, tests/fx/beads-ref/). Based on the original code;
// not made or endorsed by its maker. What each control is: based-on/string-of-grains.md. Needs mods-beads-tables.js.
//
// Part 1 is the port (G.FxBeads). Part 2 is ours: the module "grainstring" (resampling to and from the original's own rates, knobs, ports).
//
// Copyright 2012, 2014, 2015, 2016, 2017, 2018, 2019, 2021 Emilie Gillet.
// Copyright 2017-2021 Emilie Gillet.
// Permission is hereby granted, free of charge, to any person obtaining a copy
// of this software and associated documentation files (the "Software"), to deal
// in the Software without restriction, including without limitation the rights
// to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
// copies of the Software, and to permit persons to whom the Software is
// furnished to do so, subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in
// all copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
// FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
// LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
// OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
// THE SOFTWARE.
(function (G) {
  "use strict";
  if (G.FxBeads) return;
  var f = Math.fround, sqrt = Math.sqrt, LOW = 0, HIGH = 1, RISING = 2, FALLING = 4, OFF = 0, ON = 1, LOCKED = 2;
  // base64 by hand: a worklet has no atob
  function table(t) {
    var A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/", s = t[1], n = s.length / 4 * 3 - (s.slice(-2) === "==" ? 2 : s.slice(-1) === "=" ? 1 : 0), b = new Uint8Array(s.length / 4 * 3), i, j = 0, m = {};
    for (i = 0; i < 64; i++) m[A[i]] = i; for (i = 0; i < s.length; i += 4) { var w = m[s[i]] << 18 | m[s[i + 1]] << 12 | (m[s[i + 2]] || 0) << 6 | (m[s[i + 3]] || 0); b[j++] = w >> 16; b[j++] = w >> 8 & 255; b[j++] = w & 255; }
    return t[0] === "f" ? new Float32Array(b.buffer.slice(0, n)) : new Int16Array(b.buffer.slice(0, n));
  }
  if (!G.FxBeadsTables && typeof require === "function") require("./mods-beads-tables.js");
  var X = G.FxBeadsTables, SINE = table(X.sine), HI = table(X.high), LO = table(X.low), ULAW = table(X.ulaw), w0 = table(X.waves);
  // one silent wave more: at the very end of the last bank the original reads past its table (and multiplies by 0)
  var WAVES = new Float32Array(w0.length + 260); WAVES.set(w0);

  // ---- stmlib
  var rng = 0x21; function rnd() { rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0; return f(f(rng) / 4294967296); }
  function smooth(v) { return f(f(v * v) * f(3 - f(2 * v))); }
  function ratioOf(semis) { var p = f(semis + 128), i = p | 0; return f(HI[i] * LO[f(p - i) * 256 | 0]); }   // SemitonesToRatio
  function interp(t, x, size) { x = f(x * size); var i = x | 0, a = t[i]; return f(a + f(f(t[i + 1] - a) * f(x - i))); }
  function clip16(x) { x = x | 0; return x < -32768 ? -32768 : x > 32767 ? 32767 : x; }
  function softClip(x) { return x < -3 ? -1 : x > 3 ? 1 : f(f(x * f(27 + f(x * x))) / f(27 + f(f(9 * x) * x))); }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function gateFlags(prev, now) { prev &= HIGH; return now ? prev ? HIGH : RISING | HIGH : prev ? FALLING : LOW; }

  function Quantizer(n, h) { this.init(n, h); }   // HysteresisQuantizer2, not symmetric
  Quantizer.prototype.init = function (n, h) { this.n = n; this.h = f(h); this.q = 0; };
  Quantizer.prototype.process = function (v) { v = f(f(v * f(this.n)) - .5); var q = f(f(v + f((v > this.q ? -1 : 1) * this.h)) + .5) | 0; q = clamp(q, 0, this.n - 1); this.q = q; return q; };
  function HystFilter(t) { this.v = 0; this.t = f(t); }
  HystFilter.prototype.process = function (v) { var t = this.t, e; if (t === 0) this.v = v; else { e = f(v - this.v); if (e > t) this.v = f(v - t); else if (e < -t) this.v = f(v + t); } return this.v; };

  var PI = Math.PI, TA = f(f(.326) * PI * PI * PI), TB = f(f(.1823) * PI * PI * PI * PI * PI);
  function tanFast(x) { var x2 = f(x * x); return f(x * f(f(PI) + f(x2 * f(TA + f(TB * x2))))); }   // OnePole::tan<FREQUENCY_FAST>
  function Svf() { this.g = this.r = this.h = 0; this.s1 = this.s2 = 0; this.lp = 0; this.hp = 0; }
  Svf.prototype.set = function (hz, q) { var g = tanFast(hz), r = f(1 / q); this.g = g; this.r = r; this.h = f(1 / f(f(1 + f(r * g)) + f(g * g))); };
  Svf.prototype.run = function (x) {
    var g = this.g, s1 = this.s1, s2 = this.s2, hp = f(f(f(f(x - f(this.r * s1)) - f(g * s1)) - s2) * this.h), gh = f(g * hp), bp = f(gh + s1), gb = f(g * bp), lp = f(gb + s2);
    this.s1 = f(gh + bp); this.s2 = f(gb + lp); this.hp = hp; this.lp = lp;
  };
  function CosOsc(hz) {   // CosineOscillator, approximate
    var s = 16; hz = f(hz - .25); if (hz < 0) hz = -hz; else if (hz > .5) hz = f(hz - .5); else s = -16;
    this.k = f(f(s * hz) * f(1 - f(2 * hz))); this.y1 = f(this.k * .25); this.y0 = .5;
  }
  CosOsc.prototype.next = function () { var t = this.y0; this.y0 = f(f(this.k * t) - this.y1); this.y1 = t; };

  // ---- modulated and random parameters
  function RandomWalk(hz) { this.hz = f(hz); this.p = 0; this.a = 0; this.b = 1; }
  RandomWalk.prototype.value = function (att, step) {
    this.p = f(this.p + f(f((att <= 0 ? .25 : 4) * this.hz) * step)); if (this.p >= 1) { this.p = f(this.p - 1); this.a = this.b; this.b = f(f(2 * rnd()) - 1); }
    return f(this.a + f(f(this.b - this.a) * smooth(this.p)));
  };
  // a parameter: { base: the knob, att: the attenurandomizer -1..1, cv, has: something is plugged into its CV input }
  function pval(p, walk, step, range, clip) {
    var r = p.base, a = p.att, b, x;
    if (!p.has) {
      if (walk) r = f(r + f(f(a * range) * walk.value(a, step)));
      else { b = a > 0 ? a : Math.min(1, f(f(a * rnd()) * -3)); x = clip ? f(f(rnd() * range) - r) : f(f(f(2 * rnd()) - 1) * range); r = f(r + f(x * b)); }
    } else if (a < 0) {
      if (walk) x = walk.value(1, step); else { b = rnd(); x = f(f(b * f(f(b * f(f(4 * b) - 6)) + 4)) - 1); }
      r = f(r + f(f(Math.max(p.cv, 0) * -a) * x));
    } else r = f(r + f(a * p.cv));
    return clip ? clamp(r, 0, 1) : r;
  }
  function randomness(p) { return p.has ? Math.max(-p.att, 0) : Math.abs(p.att); }
  function pitchValue(p) { return ratioOf(pval(p, null, 0, 24, false)); }
  function Sine(hz) { this.p = 0; this.hz = f(hz || 0); }
  Sine.prototype.run = function () { var p = f(this.p + this.hz); if (p >= 1) p = f(p - 1); this.p = p; return f(.5 + f(.5 * interp(SINE, p, 1024))); };
  Sine.prototype.at = function (hz) { this.hz = hz; return this.run(); };

  // ---- the limiter
  function Limiter(decay, max) { this.init(decay, max); }
  var P1 = f(.1);
  Limiter.prototype.init = function (decay, max) { this.p = this.lp = .5; this.d = f(decay); this.m = f(max); };
  Limiter.prototype.run = function (L, R, n) {
    var p = this.p, q = this.lp, d = this.d, m = this.m;
    for (var i = 0; i < n; i++) {
      var l = L[i], r = R[i], k = Math.min(Math.max(Math.abs(l), Math.abs(r)), 40), e = f(k - p), g; p = f(p + f((e > 0 ? P1 : d) * e)); e = f(p - q); q = f(q + f((e > 0 ? .5 : d) * e));
      if (q > m) { g = f(m / q); L[i] = l * g; R[i] = r * g; }
    }
    this.p = p; this.lp = q;
  };

  // ---- the recording memory. Values are kept as the numbers the original reads back (after 16 bits, 12 bits or 8-bit mu-law), so one
  // reader serves all. bits: 0 = 8-bit mu-law, 1 = 12-bit, 2 = 16-bit
  function muLaw(v) {   // Lin2MuLaw
    var mask, seg; v >>= 2; if (v < 0) { v = -v; mask = 0x7f; } else mask = 0xff; if (v > 8159) v = 8159; v += 33;
    seg = v <= 0x3f ? 0 : v <= 0x7f ? 1 : v <= 0xff ? 2 : v <= 0x1ff ? 3 : v <= 0x3ff ? 4 : v <= 0x7ff ? 5 : v <= 0xfff ? 6 : v <= 0x1fff ? 7 : 8;
    return seg >= 8 ? 0x7f ^ mask : (seg << 4 | v >> seg + 1 & 15) ^ mask;
  }
  function kept(bits, v) { v = clip16(v); return bits === 2 ? v / 32768 : bits === 1 ? (v >> 4) / 2048 : ULAW[muLaw(v)]; }
  var TAIL = 256;
  function DelayLine(bits, max, ch, buffer) { this.bits = bits; this.max = max; this.ch = ch; this.b = buffer; this.tl = new Float32Array(TAIL); this.tr = new Float32Array(TAIL); this.l = this.r = 0; this.reset(); }
  DelayLine.prototype.reset = function () { this.w = 0; this.tw = 0; this.tx = 0; this.frozen = false; this.since = 0; this.dur = this.max; this.b.fill(0); this.tl.fill(0); this.tr.fill(0); };
  DelayLine.prototype.trim = function () { this.tw = 0; this.dur = 0; };
  DelayLine.prototype.write = function (l, r, frozen) {
    if (frozen) {
      if (!this.frozen) this.tw = 0; if (this.tw < TAIL) { this.tl[this.tw] = l; this.tr[this.tw] = r; this.tw++; } this.since = 0;
    } else {
      if (this.frozen && this.tw) this.tx = this.tw;
      if (this.tw) { var at = this.tx - this.tw, g = smooth(f(this.tw / this.tx)); l = f(l + f(f(this.tl[at] - l) * g)); r = f(r + f(f(this.tr[at] - r) * g)); this.tw--; }
      var w = this.w, b = this.b, x, y;
      if (this.ch === 2) { x = kept(this.bits, l * 32768); y = kept(this.bits, r * 32768); b[w * 2] = x; b[w * 2 + 1] = y; if (w < 4) { b[(w + this.max) * 2] = x; b[(w + this.max) * 2 + 1] = y; } }
      else { x = kept(this.bits, f(l + r) * 16384); b[w] = x; if (w < 4) b[w + this.max] = x; }
      this.w = w === 0 ? this.max - 1 : w - 1; if (++this.since >= this.max) this.since = 0; if (++this.dur >= this.max) this.dur = this.max;
    }
    this.frozen = frozen;
  };
  function hermite(a, b, c, d, t) { var k = f(f(c - a) * .5), v = f(b - c), w = f(k + v), x = f(f(w + v) + f(f(d - b) * .5)); return f(f(f(f(f(f(x * t) - f(w + x)) * t) + k) * t) + b); }
  // reads at a delay (whole part, fraction) into .l and .r
  DelayLine.prototype.read = function (whole, t) {
    var i = (this.w + whole + this.max - 1) % this.max, b = this.b;
    if (this.ch === 2) { i *= 2; this.l = hermite(b[i], b[i + 2], b[i + 4], b[i + 6], t); this.r = hermite(b[i + 1], b[i + 3], b[i + 5], b[i + 7], t); }
    else this.l = this.r = hermite(b[i], b[i + 1], b[i + 2], b[i + 3], t);
  };

  // ---- one grain: its envelope (attack 0, sustain 1, release 2, done 3), the fade when its voice is taken, and what it plays
  var THIRD = f(.33333333), T3 = f(.3333333);
  function Grain(sr) { this.inc = new Float32Array(4); this.sr = sr; this.init(sr); }
  Grain.prototype.init = function (sr) {
    this.stage = 3; this.p = 0; this.inc[0] = this.inc[1] = this.inc[2] = .5; this.inc[3] = 0; this.sm = 0; this.minA = f(f(.0005) * sr); this.minR = f(f(.01) * sr);
    this.v = 1; this.dec = 0; this.left = 0; this.delay = 0; this.speed = 1024; this.g00 = this.g01 = this.g10 = this.g11 = .5;
    this.freq = 0; this.ph = 0; this.env = 0; this.up = 256; this.down = f(1 / 256); this.wt = 0; this.wf = 0; this.gl = this.gr = 0; this.prev = this.lp = this.lp2 = this.scale = this.cut = 0;
  };
  Grain.prototype.done = function () { return this.stage >= 3 || this.v <= 0; };
  Grain.prototype.fadeOut = function (d) { if (this.left > d) { this.dec = f(1 / f(d)); this.left = f(this.v * f(d)) | 0; } };
  Grain.prototype.envStart = function (dur, shape, frac) {
    var sus = Math.max(f(1 - f(3 * shape)), 0), inc = this.inc; shape = f(f(shape - THIRD) * 1.5); if (shape < 0) shape = 0; else if (shape < .5) shape = f(f(f(shape * shape) * shape) * 4);
    var rel = f(f(1 - shape) * f(1 - sus));
    inc[0] = f(1 / Math.max(f(dur * shape), f(this.minA * f(1 + f(3 * sus))))); inc[1] = f(1 / Math.max(f(dur * sus), 2)); inc[2] = f(1 / Math.max(f(dur * rel), this.minR));
    this.sm = shape < .5 ? f(2 * shape) : f(2 - f(2 * shape)); this.stage = 0; this.p = f(inc[0] * frac); this.wrap(); this.v = 1; this.dec = 0;
  };
  Grain.prototype.wrap = function () { if (this.p >= 1) { var t = f(f(this.p - 1) / this.inc[this.stage]); this.stage++; this.p = f(t * this.inc[this.stage]); } };
  // envelope times voice-stealing fade, one sample on
  Grain.prototype.envRun = function () {
    var s = this.stage, e = 0, t, b; if (s < 3) { if (s === 1) e = 1; else { t = s === 0 ? this.p : f(1 - this.p); if (s === 0) b = t; else { b = f(t * t); b = f(b * b); } e = f(b + f(f(smooth(t) - b) * this.sm)); } this.p = f(this.p + this.inc[s]); if (this.p >= 1) this.wrap(); }
    this.v = f(this.v - this.dec); return f(e * Math.max(this.v, 0));
  };
  Grain.prototype.startDelay = function (line, delay, speed, dur, shape, gain, pan, frac) {
    this.pan = pan; var max = line.max, c = f(speed - (line.frozen ? 0 : 1)), q; delay = f(delay - f(frac * c)); if (c !== 0) dur = Math.min(dur, f(max / Math.abs(c)));
    if (c > 0) delay = Math.max(delay, f(dur * c)); else if (c < 0) delay = Math.min(delay, f(max + f(dur * c)));
    this.delay = f(delay * 1024) | 0; this.speed = f(speed * 1024) | 0;
    if (line.ch === 2) {
      if (pan < .5) { pan = f(pan * 2); this.g00 = gain; this.g10 = 0; this.g11 = f(f(pan * f(2 - pan)) * gain); this.g01 = f(f(f(1 - pan) * f(1 + pan)) * gain); }
      else { pan = f(f(1 - pan) * 2); this.g11 = gain; this.g01 = 0; this.g00 = f(f(pan * f(2 - pan)) * gain); this.g10 = f(f(f(1 - pan) * f(1 + pan)) * gain); }
    } else { this.g10 = f(f(pan * f(2 - pan)) * gain); this.g00 = f(f(f(1 - pan) * f(1 + pan)) * gain); this.g01 = this.g11 = 0; }
    this.envStart(dur, shape, frac); this.left = dur | 0; 
  };
  var acc = new Float32Array(2);   // the sum of the voices of one sample
  Grain.prototype.renderDelay = function (line) {   // HEAD_CROSSING_POLICY_STOP, fading within 256 samples of the recording head
    var d = this.delay - this.speed, tail = line.max << 10, a, k, e, l, r; if (!line.frozen) d += 1024; if (d < 0 || d >= tail) { d = 0; this.stage = 3; } this.delay = d;
    a = Math.abs(d >= tail / 2 ? d - tail : d); k = a < 262144 ? f(a / 262144) : 1;
    line.read(d >> 10, (d & 1023) / 1024); l = line.l; r = line.r; if (k < 1) { k = smooth(k); l = f(l * k); r = f(r * k); }
    e = this.env = this.envRun(); l = f(l * e); r = f(r * e); acc[0] = acc[0] + f(f(l * this.g00) + f(r * this.g01)); acc[1] = acc[1] + f(f(l * this.g10) + f(r * this.g11));
    this.left--; if (this.done()) this.left = 0;
  };
  function wave(at, i, t) { return hermite(WAVES[at + i], WAVES[at + i + 1], WAVES[at + i + 2], WAVES[at + i + 3], t); }
  function waves(at, phase, mix) { var p = f(phase * 256), i = p | 0, t = f(p - i), a = wave(at, i, t); return f(a + f(f(wave(at + 260, i, t) - a) * mix)); }
  Grain.prototype.startWave = function (bank, shift, w, hz, dur, shape, gain, pan, frac) {
    this.pan = pan; w = f(w * 15); var i = w | 0; this.wf = f(w - i); this.wt = (bank * 16 + i) * 260; hz = Math.min(hz, .25); this.left = dur | 0; this.envStart(dur, shape, frac);
    this.gl = f(f(gain * f(1 - pan)) * f(1 + pan)); this.gr = f(f(gain * pan) * f(2 - pan)); this.up = f(Math.pow(2, shift)); this.down = f(1 / this.up);
    this.ph = f(frac * hz); this.freq = hz; this.prev = waves(this.wt, this.ph, this.wf); this.lp = this.lp2 = 0; this.scale = f(1 / f(hz * 131072)); this.cut = Math.min(f(256 * hz), 1); 
  };
  Grain.prototype.renderWave = function (freeze) {
    var p = f(this.ph + this.freq), s, x; if (p >= 1) p = f(p - 1); this.ph = p; s = waves(this.wt, p, this.wf);
    this.lp = f(this.lp + f(this.cut * f(f(f(s - this.prev) * this.scale) - this.lp))); this.lp2 = f(this.lp2 + f(this.cut * f(this.lp - this.lp2))); this.prev = s;
    x = f(f(f(this.lp2 * this.up) | 0) * this.down); if (!freeze) { this.env = this.envRun(); this.left--; if (this.done()) this.left = 0; }
    x = f(x * this.env); acc[0] = acc[0] + f(x * this.gl); acc[1] = acc[1] + f(x * this.gr);
  };

  // ---- the player: 32 voices and the choice of which one the next grain takes
  function Player(sr) { this.sr = sr; this.n = 32; this.g = []; this.list = []; for (var i = 0; i < this.n; i++) this.g.push(new Grain(sr)); this.fade = [0, 0, 0, 0]; this.instant = f(sr * f(.005)) | 0; this.early = f(sr * f(.1)) | 0; this.simple = f(sr * f(.025)) | 0; this.gap = 1; this.maxDur = f(sr * 4); this.hz = f(1 / sr); this.reset(); this.count = 0; }
  Player.prototype.reset = function () { for (var i = 0; i < this.n; i++) { this.g[i].init(this.sr); this.list[i] = this.g[i]; } };
  Player.prototype.duration = function (d) { var s = d < T3 ? f(f(d * 3) * f(2 - f(d * 3))) : f(1 - f(1.5 * f(d - T3))); return f(ratioOf(f(Math.min(1, f(f(1.025) * s)) * -108)) * this.maxDur); };
  var amp = 0, pan = 0;
  Player.prototype.ampPan = function (reg, p) {
    var k = 1, s, u, v; for (var i = 0; i < this.n; i++) if (!this.g[i].done()) k++; amp = f(1 / f(sqrt(k)));
    s = f(f(f(f(randomness(p.time) + randomness(p.size)) + randomness(p.shape)) + randomness(p.pitch)) + f(1 - reg)); s = Math.min(s, 1);
    s = f(f(.5 * k) * s); u = rnd(); v = rnd(); pan = f(.5 + f(f(u - .5) * Math.min(f(s * v), 1))); this.count++;
  };
  // the heap routines of the C++ library this was checked with (they decide which of two equal grains comes first)
  function siftDown(a, len, start) {
    var c = start, i, top; if (len < 2 || (len - 2 >> 1) < c) return; c = 2 * c + 1; i = c; if (c + 1 < len && a[i].left < a[i + 1].left) { i++; c++; } if (a[i].left < a[start].left) return; top = a[start];
    do { a[start] = a[i]; start = i; if ((len - 2 >> 1) < c) break; c = 2 * c + 1; i = c; if (c + 1 < len && a[i].left < a[i + 1].left) { i++; c++; } } while (!(a[i].left < top.left)); a[start] = top;
  }
  function popHeap(a, len) {
    if (len < 2) return; var top = a[0], hole = 0, c = 0, i = 0, last = len - 1, t, p;
    for (;;) { i += c + 1; c = 2 * c + 1; if (c + 1 < len && a[i].left < a[i + 1].left) { i++; c++; } a[hole] = a[i]; hole = i; if (c > (len - 2 >> 1)) break; }
    if (hole === last) { a[hole] = top; return; } a[hole] = a[last]; a[last] = top; hole++;
    var n = hole; if (n > 1) { n = n - 2 >> 1; p = n; hole--; if (a[p].left < a[hole].left) { t = a[hole]; do { a[hole] = a[p]; hole = p; if (n === 0) break; n = n - 1 >> 1; p = n; } while (a[p].left < t.left); a[hole] = t; } }
  }
  function partialSort4(a, n) { var i, t; siftDown(a, 4, 1); siftDown(a, 4, 0); for (i = 4; i < n; i++) if (a[i].left < a[0].left) { t = a[i]; a[i] = a[0]; a[0] = t; siftDown(a, 4, 0); } for (i = 4; i > 1; i--) popHeap(a, i); }
  Player.prototype.sort = function (one) {
    var a = this.list, n = this.n, F = this.fade, gap = this.gap, i, t; function turn() { t = a[0]; for (i = 1; i < n; i++) a[i - 1] = a[i]; a[n - 1] = t; }
    if (one) { turn(); a[0].fadeOut(Math.min(gap, this.instant)); for (i = 1; i < n - 1; i++) a[i].fadeOut(this.instant); }
    else {
      if (gap < this.simple) { turn(); F[0] = gap + 1; F[1] = F[2] = this.instant; F[3] = this.early; if (gap > this.instant) { t = F[0]; F[0] = F[2]; F[2] = t; } }
      else { partialSort4(a, n); F[0] = F[1] = this.instant; F[2] = gap; F[3] = this.early; if (gap > this.early) { t = F[2]; F[2] = F[3]; F[3] = t; } }
      for (i = 0; i < 4; i++) a[i].fadeOut(F[i]);
    }
    this.gap = 0;
  };
  Player.prototype.renderDelay = function (line, trig, frac, reg, p) {
    if (trig) {
      var d = pval(p.size, null, 0, 1, true), back = d < T3; this.ampPan(reg, p);
      var time = pval(p.time, null, 0, 1, true), speed = pitchValue(p.pitch), dur = this.duration(d), shape = pval(p.shape, null, 0, 1, true);
      this.list[0].startDelay(line, f(f(time * (line.dur - 514)) + 257), back ? -speed : speed, dur, shape, amp, pan, frac); this.sort(p.one);
    }
    for (var i = 0; i < 32; i++) { var g = this.g[i]; if (g.stage < 3 && g.v > 0) g.renderDelay(line); } this.gap++;
  };
  var ROOT = f(130.81);
  Player.prototype.renderWave = function (bank, shift, trig, frac, reg, freeze, p) {
    if (trig && !freeze) {
      this.ampPan(reg, p); var w = pval(p.time, null, 0, 1, true), hz = f(f(pitchValue(p.pitch) * ROOT) * this.hz), dur = this.duration(pval(p.size, null, 0, 1, true));
      this.list[0].startWave(bank, shift, w, hz, dur, pval(p.shape, null, 0, 1, true), amp, pan, frac); this.sort(p.one);
    }
    for (var i = 0; i < 32; i++) { var g = this.g[i]; if (g.stage < 3 && g.v > 0) g.renderWave(freeze); } this.gap++;
  };

  // ---- when grains start
  var N = 12;   // the longest block: 12 samples at 48 kHz (4000 blocks a second)
  function Triggers(n) { n = n || N; this.trig = new Uint8Array(n); this.gate = new Uint8Array(n); this.frac = new Float32Array(n); this.reg = new Float32Array(n); }
  var MAXHZ = f(130.81278), DIV = [1, 2, 3, 4, 6, 8, 12, 16], LOW48 = f(.48), HI52 = f(.52), K215 = f(2.15);
  function TriggerGen() { this.flags = new Uint8Array(N); this.quant = new Quantizer(8, .075); }
  TriggerGen.prototype.init = function (sr) {
    this.hz = f(1 / sr); this.top = f(MAXHZ / sr); this.resetGap = this.resetGap0 = sr * 4 | 0; this.audioGap = f(sr * f(1 / 48)) | 0; this.audio = false; this.quant.init(8, .075);
    this.accept = true; this.pulses = 0; this.since = sr / 2 | 0; this.p = 0; this.goal = this.freq = f(1 / this.since); this.lp = 1; this.division = 1; this.ratio = 1; this.prev = LOW;
  };
  TriggerGen.prototype.train = function (freq, random, o, n) {   // RenderPulseTrain
    if (!random) this.ratio = 1;
    for (var i = 0; i < n; i++) {
      var k = clamp(f(freq * this.ratio), f(.000001), .25), gate = this.flags[i] & HIGH, t = 0, reset = false, x; if (gate) this.p = f(this.p + k);
      if (this.flags[i] & RISING) { this.p = 0; reset = true; } else if (this.p >= 1) { this.p = f(this.p - 1); t = f(this.p / k); reset = true; }
      if (reset && random) { x = f(P1 + f(f(.9) * rnd())); this.ratio = f(-1 / f(-x * f(1 + f(x * f(.5 + f(x * f(f(.3333) + f(x * .25)))))))); }
      o.frac[i] = t; o.trig[i] = reset && gate ? 1 : 0; o.gate[i] = this.p < .5 && gate ? 1 : 0; o.reg[i] = random ? 0 : 1;
    }
  };
  TriggerGen.prototype.divider = function (flags, density, o, n) {   // RenderDivider
    var div = density < LOW48 ? DIV[this.quant.process(f(density * K215))] : 1, ps = density < LOW48 ? f(1.01) : Math.max(f(f(density - HI52) * K215), 0), prob = f(ps * ps), reg = prob >= 1 ? 1 : 0;
    for (var i = 0; i < n; i++) {
      this.freq = f(this.freq + f(this.lp * f(this.goal - this.freq))); this.p = f(this.p + this.freq); var gate = flags[i] & HIGH, trig = flags[i] & RISING;
      if (trig) {
        if (this.since >= this.resetGap) { this.pulses = 0; this.p = 0; } this.resetGap = Math.max(this.resetGap0, 4 * this.since);
        this.audio = this.since < this.audioGap + (this.audio ? 8 : 0) && prob >= 1; this.accept = rnd() < prob && this.pulses % div === 0;
        if (this.accept) {
          var per = f(this.since), hz = f(1 / per); this.goal = prob >= 1 ? f(hz / div) : f(hz * prob);
          if (this.audio) {
            var jump = div !== this.division; this.division = div; var up = f(f(f(1.02) + f(2 * hz)) * this.freq), dn = f(f(f(.98) - f(2 * hz)) * this.freq); jump = jump || this.goal > up || this.goal < dn;
            this.lp = jump ? 1 : f(per * this.hz);
          } else { this.p = 0; this.lp = 1; }
        } else if (prob < 1) this.goal = f(this.goal * f(1 - prob));
        this.pulses = (this.pulses + 1) % 48; this.since = 0;
      }
      this.since++;
      if (this.audio) { var t = 0, reset = this.p >= 1; if (reset) { this.p = f(this.p - 1); t = f(this.p / this.freq); } o.frac[i] = t; o.trig[i] = reset ? 1 : 0; o.gate[i] = this.p < .5 ? 1 : 0; }
      else { if (this.p >= 1) this.p = 1; o.frac[i] = 0; o.trig[i] = this.accept && trig ? 1 : 0; o.gate[i] = this.accept && gate ? 1 : 0; }
      o.reg[i] = reg;
    }
  };
  TriggerGen.prototype.render = function (button, ext, density, lin, expo, o, n) {
    var i, g, fm, F = this.flags;
    if (ext && button === LOCKED) { this.divider(ext, clamp(f(density + f(lin + expo)), 0, 1), o, n); return; }
    density = clamp(f(density + lin), 0, 1); fm = ratioOf(f(expo * 60)); for (i = 0; i < n; i++) { g = button !== OFF || !!(ext && ext[i] & HIGH); F[i] = this.prev = gateFlags(this.prev, g); }
    if (density < LOW48) this.train(f(f(this.top * ratioOf(f(-density * 192))) * fm), false, o, n);
    else if (density > HI52) this.train(f(f(f(.5 * this.top) * ratioOf(f(-f(1 - density) * 192))) * fm), true, o, n);
    else if (button === LOCKED) { for (i = 0; i < n; i++) { o.frac[i] = 0; o.trig[i] = 0; o.gate[i] = 0; o.reg[i] = 0; } }
    else for (i = 0; i < n; i++) {   // taps by hand
      this.p = f(this.p + this.freq); var tap = F[i] & RISING; if (tap) { this.p = 0; this.freq = f(1 / f(this.since)); this.since = 0; } this.since++; if (this.p >= 1) this.p = 1;
      o.frac[i] = 0; o.trig[i] = tap ? 1 : 0; o.gate[i] = F[i] & HIGH; o.reg[i] = f(1 - f(f(density - LOW48) * 25));
    }
  };

  // ---- the delay: its clock, its envelopes, its taps
  function DelayClock() { this.iv = [0, 0]; }
  DelayClock.prototype.init = function (sr) {
    this.avg = this.iv[0] = this.iv[1] = sr * .25; this.max = sr * 4 | 0; this.fade = 1; this.minInc = f(1 / f(sr * .25)); this.maxInc = f(1 / f(sr * f(.02))); this.inc = this.maxInc;
    this.jitter = f(sr * f(.001)); this.sens = 1; this.change = false; this.next = 0; this.rot = 0;
  };
  DelayClock.prototype.process = function (tick, tap) {
    this.next++; this.fade = f(this.fade + this.inc); if (this.fade >= 1) this.fade = 1;
    if (tick || tap) {
      if (this.next < this.max) {
        var iv = this.next, big = Math.abs(f(iv - this.iv[1])) > this.jitter, small = Math.abs(f(this.avg - this.iv[1])) > f(this.sens * this.jitter);
        if (big) { this.sens = 1; this.avg = iv; } else { this.avg = f(this.avg + f(P1 * f(iv - this.avg))); this.sens = Math.max(f(.05), f(this.sens * f(.95))); }
        this.change = this.change || tap || big || small;
      }
      this.next = 0;
    }
    if (this.change && (tap || this.fade >= 1)) { this.rot++; this.iv[0] = this.iv[1]; this.iv[1] = this.avg; this.fade = 0; this.inc = clamp(f(2 / this.avg), this.minInc, this.maxInc); this.change = false; }
  };
  DelayClock.prototype.update = function (iv, lp) { this.iv[0] = this.iv[1] = f(this.iv[0] + f(lp * f(iv - this.iv[0]))); this.fade = 1; this.rot = 0; };
  DelayClock.prototype.interval = function (i) { return this.iv[(i + this.rot) % 2]; };
  DelayClock.prototype.gain = function (i) { return (i + this.rot) % 2 ? this.fade : f(1 - this.fade); };
  DelayClock.prototype.retrig = function () { return this.fade === 0 && !this.next; };
  DelayClock.prototype.newest = function () { return (this.rot + 1) % 2; };

  function triangle(p, w) { return p < w ? f(p * f(1 / w)) : f(1 - f(f(p - w) * f(1 / f(1 - w)))); }
  var PW = new Float32Array([0, .001, .01, .5, .75, .999]), SLAVE = new Float32Array(6), FIFTH = f(.2);
  function PlayHead() { this.init(); this.delay = 0; this.gain = 0; }
  PlayHead.prototype.init = function () { this.start = 0; this.left = 0; this.mid = 0; this.p = 0; this.inc = 0; this.g = 0; };
  PlayHead.prototype.begin = function (start, dur, g) { this.start = start; this.left = dur; this.mid = dur >> 1; this.p = 0; this.inc = f(1 / dur); this.g = g; };
  PlayHead.prototype.run = function (shape, slave) {
    if (this.left === 0) { this.delay = 0; this.gain = 0; return; } var e, s, t;
    if (slave) { SLAVE[3] = triangle(this.p, .5); e = interp(SLAVE, shape, 5); }
    else if (shape < FIFTH) { s = Math.min(f(100 * triangle(this.p, .5)), 1); t = triangle(this.p, PW[1]); e = f(s + f(f(f(t - s) * shape) * 5)); }
    else e = triangle(this.p, interp(PW, shape, 5));
    this.delay = this.start + this.left << 10; this.gain = f(this.g * e); this.left--; this.p = f(this.p + this.inc);
  };
  function TapEnv() { this.p = 0; this.inc = 0; }
  TapEnv.prototype.run = function (shape) { var e; if (shape < FIFTH) e = f(1 + f(f(f(triangle(this.p, PW[1]) - 1) * shape) * 5)); else e = triangle(this.p, interp(PW, shape, 5)); this.p = f(this.p + this.inc); if (this.p >= 1) this.p = f(this.p - 1); return e; };
  function Taps(n) { n = n || N; this.d = new Int32Array(8 * n); this.g = new Float32Array(8 * n); this.gate = new Uint8Array(n); }
  var RATIO = new Float32Array([1 / 16, 1 / 16, 1 / 8, 1 / 8, 1 / 4, 1 / 4, 1 / 2, 1 / 2, 1, 1, 1, 1, 1 / 2, 1 / 3, 1 / 4, 1 / 6, 1 / 8, 1 / 10, 1 / 12, 1 / 16, 1 / 16, 1 / 16]), K1005 = f(1.005), K995 = f(.995), MIN = 68;
  function DelayControl() { var i; this.clock = new DelayClock(); this.head = []; this.slave = []; this.quant = []; this.env = []; for (i = 0; i < 4; i++) { this.head.push(new PlayHead()); this.slave.push(new PlayHead()); this.quant.push(new Quantizer(2, .05)); } for (i = 0; i < 8; i++) this.env.push(new TapEnv()); this.tr = new Float32Array(2); this.tg = new Float32Array(2); }
  DelayControl.prototype.init = function (sr, max) {
    var i; this.max = max; this.clock.init(sr); for (i = 0; i < 4; i++) { this.quant[i].init(2, .05); this.head[i].init(); this.slave[i].init(); } for (i = 0; i < 8; i++) this.env[i].p = this.env[i].inc = 0;
    this.walkP = new RandomWalk(f(P1 / sr)); this.walkS = new RandomWalk(f(P1 / sr)); this.mod = new Sine(f(f(.17) / sr)); this.hd = new HystFilter(.0025); this.hs = new HystFilter(.0025); this.hf = new HystFilter(.0025);
    this.mul = 0; this.shape = 0; this.lin = 0; this.fm = 1; this.density = 0; this.frozen = false; this.button = OFF;
  };
  DelayControl.prototype.render = function (button, ext, freeze, density, lin, expo, time, shape, o, n) {
    var sync = !(button === LOCKED && !ext), c = this.clock, tr = this.tr, tg = this.tg, i, s, k, t, x, start; if (sync) { lin = f(lin + expo); expo = 0; }
    this.lin = f(this.lin + f(f(.05) * f(lin - this.lin))); density = clamp(f(density + this.lin), 0, 1);
    var slice = f(K1005 * pval(time, this.walkP, n, 1, true)), dSh = f(f(f(pval(shape, this.walkS, n, 1, true) * K995) - this.shape) / n), dFm = f(f(ratioOf(f(-this.hf.process(expo) * 60)) - this.fm) / n), dDe = f(f(this.hd.process(density) - this.density) / n);
    var tap = button === ON && this.button === OFF; this.button = button;
    for (s = 0; s < n; s++) {
      var de = this.density = f(this.density + dDe), fm = this.fm = f(this.fm + dFm);
      if (sync) {
        c.process(!!(ext && ext[s] & RISING), tap); tap = false; x = f(de * 20); i = x | 0; t = clamp(f(f(f(f(x - i) - .5) * (de < .5 ? 4 : 1.5)) + .5), 0, 1); k = i & 1;
        tr[k] = f(RATIO[i] * fm); tr[1 - k] = f(RATIO[i + 1] * fm); tg[k] = f(1 - t); tg[1 - k] = t;
      } else {
        x = Math.max(MIN, f(f(fm * this.max) * ratioOf(f(-Math.abs(f(de - .5)) * 216)))); c.update(x, clamp(f(10 / x), f(.005), f(.7))); tr[0] = 1; tr[1] = .77;
        t = clamp(f(f(de - .5) * 25), 0, 1); t = f(t * f(.25 + f(.75 * this.mod.run()))); tg[0] = f(1 - f(t * FIFTH)); tg[1] = f(t * f(.8));
      }
      var sh = this.shape = f(this.shape + dSh), at = 8 * s;
      if (freeze[s]) {
        if (!this.frozen) for (i = 0; i < 4; i++) { this.head[i].init(); this.slave[i].init(); } if (c.retrig()) { start = c.newest() * 2; for (i = start; i < start + 2; i++) { this.head[i].init(); this.slave[i].init(); } }
        var ss = this.hs.process(slice);
        for (i = 0; i < 4; i++) {
          var h = this.head[i], nh = h.left === 0 ? h : h.left === h.mid ? this.slave[i] : null, iv = i >> 1, ra = i & 1;
          if (nh) { var sd = f(c.interval(iv) * tr[ra]) | 0, ns = sd ? this.max / sd | 0 : 0, q = this.quant[i]; if (q.n !== ns) q.init(ns, f(f(f(.05) / 5) * ns)); nh.begin(sd * q.process(ss) + MIN, sd, f(tg[ra] * c.gain(iv))); }
          h.run(sh, false); o.d[at + 2 * i] = h.delay; o.g[at + 2 * i] = h.gain; h = this.slave[i]; h.run(sh, true); o.d[at + 2 * i + 1] = h.delay; o.g[at + 2 * i + 1] = h.gain;
        }
        o.gate[s] = this.head[c.newest() * 2].p < .5 ? 1 : 0;
      } else {
        if (this.frozen) for (i = 0; i < 8; i++) this.env[i].p = this.env[i].inc = 0; if (c.retrig()) { start = c.newest() * 4; for (i = start; i < start + 4; i++) this.env[i].p = this.env[i].inc = 0; }
        this.mul = f(this.mul + f(f(.01) * f(slice - this.mul))); x = clamp(f(f(this.mul * 15) + 1), 1, 16); var mi = x | 0, mf = clamp(f(.5 + f(8 * f(f(x - mi) - .5))), 0, 1), loud = 0, li = 0;
        for (t = 0; t < 8; t++) {
          var v = t >> 2, r = (t >> 1) % 2, b = t & 1; i = 2 * r + (mi & 1 ? b : 1 - b) + v * 4; var dt = clamp(f(f(c.interval(v) * tr[r]) * (mi + b)), MIN, this.max);
          this.env[i].inc = f(1 / dt); o.d[at + i] = f(dt * 1024) | 0; var bg = f(f(tg[r] * (b ? mf : f(1 - mf))) * c.gain(v)); o.g[at + i] = f(bg * this.env[i].run(sh)); if (bg > loud) { loud = bg; li = i; }
        }
        o.gate[s] = this.env[li].p < .5 ? 1 : 0;
      }
      this.frozen = !!freeze[s];
    }
  };
  function Multitap() { this.ph = new Int32Array(8); this.fl = new Svf(); this.fr = new Svf(); }
  Multitap.prototype.reset = function () { this.ph.fill(0); };
  Multitap.prototype.render = function (line, o, at, speed, bw) {
    var g = clamp(f(100 * f(Math.abs(f(speed - 1)) - f(.01))), 0, 1), g1 = f(1 - g), step = f(1024 * f(speed - 1)) | 0, ml = 0, mr = 0, W = 2097152, H = W / 2;
    for (var i = 0; i < 8; i++) {
      var d = o.d[at + i], k = o.g[at + i], a, x, l, r; if (d === 0) continue; var p = this.ph[i] + step; if (p >= W) p -= W; else if (p < 0) p += W; this.ph[i] = p; a = f(k * g);
      if (a !== 0) {
        x = Math.max(W + 1, d + H); p = this.ph[i]; var t = f(p / W); t = t < .5 ? f(2 * t) : f(2 - f(2 * t)); x -= p; line.read(x >> 10, (x & 1023) / 1024); l = line.l; r = line.r;
        x = Math.max(W + 1, d + H) - (p + H) % W; line.read(x >> 10, (x & 1023) / 1024); ml = f(ml + f(f(line.l + f(f(l - line.l) * t)) * a)); mr = f(mr + f(f(line.r + f(f(r - line.r) * t)) * a));
      }
      a = f(k * g1); if (a !== 0) { line.read(d >> 10, (d & 1023) / 1024); ml = f(ml + f(a * line.l)); mr = f(mr + f(a * line.r)); }
    }
    var am = Math.abs(f(f(2 * bw) - 1)), oct = bw < .5 ? f(-7 + f(bw * 10)) : f(-8 + f(f(bw - .5) * 10)), hz = f(f(.49) * ratioOf(f(12 * oct))), q = f(1 + f(f(16 * am) * hz)), ws = f(am * f(2 - am)), wa = f(ws * f(2 - ws)), L = this.fl, R = this.fr;
    L.set(hz, q); R.g = L.g; R.r = L.r; R.h = L.h; L.run(ml); R.run(mr); l = bw < .5 ? L.lp : L.hp; r = bw < .5 ? R.lp : R.hp;
    acc[0] = acc[0] + f(ml + f(f(l - ml) * wa)); acc[1] = acc[1] + f(mr + f(f(r - mr) * wa));
  };

  // ---- halving and doubling the rate around the clean tape (48-tap filters; the numbers are half of a mirror image)
  var DOWN = [-2.143728787e-04, -4.113243578e-04, 3.550026182e-04, 1.123588805e-03, 2.013790146e-04, -2.135889966e-03, -1.946536068e-03, 2.421957824e-03, 5.099674271e-03, -4.847193956e-04, -8.638296788e-03, -5.137744633e-03, 1.000597441e-02, 1.464501735e-02, -5.419339385e-03, -2.582247866e-02, -9.106955536e-03, 3.335521514e-02, 3.702172341e-02, -2.802414194e-02, -8.416883646e-02, -1.192656678e-02, 1.955030744e-01, 3.837045956e-01];
  var UP = [-4.287457573e-04, -8.226487157e-04, 7.100052364e-04, 2.247177610e-03, 4.027580292e-04, -4.271779932e-03, -3.893072135e-03, 4.843915649e-03, 1.019934854e-02, -9.694387912e-04, -1.727659358e-02, -1.027548927e-02, 2.001194882e-02, 2.929003471e-02, -1.083867877e-02, -5.164495731e-02, -1.821391107e-02, 6.671043028e-02, 7.404344683e-02, -5.604828388e-02, -1.683376729e-01, -2.385313356e-02, 3.910061488e-01, 7.674091912e-01];
  function mirror(h) { return new Float32Array(h.concat(h.slice().reverse())); } DOWN = mirror(DOWN); UP = mirror(UP);
  function Src() { this.x = new Float32Array(96); this.i = 47; this.u = new Float32Array(48); this.j = 23; }
  Src.prototype.down = function (a, o, n) { var x = this.x; for (var i = 0; i < n; i += 2) { for (var k = 0; k < 2; k++) { x[this.i] = x[this.i + 48] = a[i + k]; if (--this.i < 0) this.i += 48; } var s = 0, p = this.i + 1; for (k = 47; k >= 0; k--) s = f(f(x[p + k] * DOWN[k]) + s); o[i >> 1] = s; } };
  Src.prototype.up = function (a, o, n) { var u = this.u; for (var i = 0; i < n; i++) { u[this.j] = u[this.j + 24] = a[i]; var p = this.j; for (var q = 0; q < 2; q++) { var s = 0; for (var k = 23; k >= 0; k--) s = f(f(u[p + k] * UP[q + 2 * k]) + s); o[2 * i + q] = s; } if (--this.j < 0) this.j += 24; } };

  // ---- recording, playing, feedback
  var LP = [f(.75), f(.9), f(.999)], SOFT = [1.75, f(1.3), 0];
  function Granular(bits, max, ratio, sr, buffer) {
    this.bits = bits; this.max = max; this.ratio = ratio; this.sr = sr; this.stereo = new DelayLine(bits, max, 2, buffer); this.mono = new DelayLine(bits, max * 2, 1, buffer); this.player = new Player(sr); this.taps = new Multitap();
    this.fb = 0; this.speed = 0; this.bw = 0; this.pl = this.pr = 0; this.dl = new Svf(); this.dr = new Svf(); this.dl.set(f(40 / sr), .5); this.dr.set(f(40 / sr), .5); this.walk = new RandomWalk(f(FIFTH / sr)); this.lim = new Limiter(f(1 / sr), .95);
    if (ratio === 2) { this.sl = new Src(); this.sr2 = new Src(); this.tl = new Src(); this.tr = new Src(); this.a = new Float32Array(6); this.b = new Float32Array(6); this.c = new Float32Array(6); this.d = new Float32Array(6); this.t2 = new Triggers(6); this.p2 = new Taps(6); this.f2 = new Uint8Array(6); }
    this.x = new Float32Array(1); this.y = new Float32Array(1);
  }
  Granular.prototype.reset = function () { this.mono.reset(); this.stereo.reset(); this.player.reset(); this.taps.reset(); };
  Granular.prototype.process = function (tg, tp, freeze, p, fb, mono, iL, iR, oL, oR, n) {
    if (this.ratio === 1) { this.inner(tg, tp, freeze, p, fb, mono, iL, iR, oL, oR, n); return; }
    var m = n >> 1, i, k, a = this.t2, b = this.p2; for (i = 0; i < m; i++) this.f2[i] = freeze[2 * i] | freeze[2 * i + 1];
    if (tg) for (i = 0; i < m; i++) { a.reg[i] = tg.reg[2 * i]; a.trig[i] = tg.trig[2 * i] | tg.trig[2 * i + 1]; a.gate[i] = tg.gate[2 * i] | tg.gate[2 * i + 1]; a.frac[i] = tg.trig[2 * i] ? f(tg.frac[2 * i] * .5) : tg.trig[2 * i + 1] ? f(f(tg.frac[2 * i + 1] + 1) * .5) : 0; }
    if (tp) for (i = 0; i < m; i++) for (k = 0; k < 8; k++) { b.d[8 * i + k] = tp.d[16 * i + k] / 2 | 0; b.g[8 * i + k] = tp.g[16 * i + k]; }
    this.sl.down(iL, this.a, n); this.sr2.down(iR, this.b, n); this.inner(tg ? a : null, tp ? b : null, this.f2, p, fb, mono, this.a, this.b, this.c, this.d, m); this.tl.up(this.c, oL, m); this.tr.up(this.d, oR, m);
  };
  Granular.prototype.inner = function (tg, tp, freeze, p, fb, mono, iL, iR, oL, oR, n) {
    var line = mono ? this.mono : this.stereo, X = this.x, Y = this.y, speed = ratioOf(pval(p.pitch, this.walk, n, 24, false)), bw = clamp(f(f(.5 * f(1 + p.size.att)) + (p.size.has ? p.size.cv : 0)), 0, 1);
    var dB = f(f(bw - this.bw) / n), dF = f(f(fb - this.fb) / n), dS = f(f(speed - this.speed) / n), max = tp ? 1.5 : 3, lp = LP[this.bits], sg = SOFT[this.bits], g = sg ? f(max / sg) : 0;
    for (var i = 0; i < n; i++) {
      var k = this.fb = f(this.fb + dF), a = iL[i], b = iR[i], l, r;
      if (sg) { l = f(a + f(f(this.pl * k) * g)); r = f(b + f(f(this.pr * k) * g)); } else { l = f(a + f(f(f(this.pl * k) * k) * max)); r = f(b + f(f(f(this.pr * k) * k) * max)); }
      X[0] = l; Y[0] = r; this.lim.run(X, Y, 1); l = X[0]; r = Y[0]; if (sg) { l = softClip(f(l * sg)); r = softClip(f(r * sg)); l = f(a + f(f(l - a) * k)); r = f(b + f(f(r - b) * k)); }
      acc[0] = acc[1] = 0; line.write(l, r, !!freeze[i]); if (tg) this.player.renderDelay(line, tg.trig[i], tg.frac[i], tg.reg[i], p);
      if (tp) { this.speed = f(this.speed + dS); this.bw = f(this.bw + dB); this.taps.render(line, tp, 8 * i, this.speed, this.bw); }
      l = oL[i] = acc[0]; r = oR[i] = acc[1]; this.dl.run(l); this.dr.run(r); this.pl = f(this.pl + f(lp * f(this.dl.hp - this.pl))); this.pr = f(this.pr + f(lp * f(this.dr.hp - this.pr)));
    }
  };

  // ---- the reverb: four all-pass filters, then a loop of two halves (each two all-passes and a delay), in 16 bits
  var AP1 = 0, L1 = 150, AP2 = 151, L2 = 214, AP3 = 366, L3 = 319, AP4 = 686, L4 = 527, DA1 = 1214, N1 = 2182, DB1 = 3397, N2 = 2690, DE1 = 6088, DA2 = 10590, N3 = 2525, DB2 = 13116, N4 = 2197, DE2 = 15314, M = 32767;
  function Reverb(buf) { this.b = buf; this.w = 0; }
  Reverb.prototype.reset = function (sr) { this.o1 = new CosOsc(f(f(.5 / sr) * 32)); this.o2 = new CosOsc(f(f(f(.3) / sr) * 32)); this.lp = f(.7); this.l1 = this.l2 = 0; this.mix = this.dry = this.wet = this.send = 0; };
  Reverb.prototype.run = function (L, R, n) {
    var B = this.b, kap = .625, klp = this.lp, krt = this.time, mix = this.mix, ig = f(FIFTH * f(1 - f(f(.333) * krt))), og = f(f(.4) / ig), ss = f(mix * f(2 - mix)), sa = f(ss * f(2 - ss)), dW = f(f(og - this.wet) / n), dD = f(f(f(f(1 - mix) * f(1 + mix)) - this.dry) / n), dS = f(f(f(sa * ig) - this.send) / n);
    var dry = this.dry, wet = this.wet, send = this.send, w = this.w, l1 = this.l1, l2 = this.l2;
    for (var i = 0; i < n; i++) {
      dry = f(dry + dD); wet = f(wet + dW); send = f(send + dS); if (--w < 0) w += 32768; if ((w & 31) === 0) { this.o1.next(); this.o2.next(); } var v1 = f(this.o1.y1 + .5), v2 = f(this.o2.y1 + .5), a, b, o, t, p, x, ap;
      o = f(10 + f(80 * v1)); t = o | 0; a = B[w + t + AP1 & M] / 32768; b = B[w + t + AP1 + 1 & M] / 32768; B[w + AP1 + 100 & M] = clip16(f(a + f(f(b - a) * f(o - t))) * 32768);
      x = f(f(L[i] + R[i]) * send);
      p = B[w + AP1 + L1 - 1 & M] / 32768; x = f(x + f(p * kap)); B[w + AP1 & M] = clip16(x * 32768); x = f(f(x * -kap) + p);
      p = B[w + AP2 + L2 - 1 & M] / 32768; x = f(x + f(p * kap)); B[w + AP2 & M] = clip16(x * 32768); x = f(f(x * -kap) + p);
      p = B[w + AP3 + L3 - 1 & M] / 32768; x = f(x + f(p * kap)); B[w + AP3 & M] = clip16(x * 32768); x = f(f(x * -kap) + p);
      p = B[w + AP4 + L4 - 1 & M] / 32768; x = f(x + f(p * kap)); B[w + AP4 & M] = clip16(x * 32768); x = f(f(x * -kap) + p); ap = x;
      o = f(6261 + f(50 * v2)); t = o | 0; a = B[w + t + DE2 & M] / 32768; b = B[w + t + DE2 + 1 & M] / 32768; x = f(x + f(f(a + f(f(b - a) * f(o - t))) * krt)); l1 = f(l1 + f(klp * f(x - l1))); x = l1;
      p = B[w + DA1 + N1 - 1 & M] / 32768; x = f(x + f(p * -kap)); B[w + DA1 & M] = clip16(x * 32768); x = f(f(x * kap) + p);
      p = B[w + DB1 + N2 - 1 & M] / 32768; x = f(x + f(p * kap)); B[w + DB1 & M] = clip16(x * 32768); x = f(f(x * -kap) + p);
      B[w + DE1 & M] = clip16(x * 32768); L[i] = f(f(L[i] * dry) + f(x * wet)); x = ap;
      o = f(4460 + f(40 * v1)); t = o | 0; a = B[w + t + DE1 & M] / 32768; b = B[w + t + DE1 + 1 & M] / 32768; x = f(x + f(f(a + f(f(b - a) * f(o - t))) * krt)); l2 = f(l2 + f(klp * f(x - l2))); x = l2;
      p = B[w + DA2 + N3 - 1 & M] / 32768; x = f(x + f(p * kap)); B[w + DA2 & M] = clip16(x * 32768); x = f(f(x * -kap) + p);
      p = B[w + DB2 + N4 - 1 & M] / 32768; x = f(x + f(p * -kap)); B[w + DB2 & M] = clip16(x * 32768); x = f(f(x * kap) + p);
      B[w + DE2 & M] = clip16(x * 32768); R[i] = f(f(R[i] * dry) + f(x * wet));
    }
    this.dry = dry; this.wet = wet; this.send = send; this.w = w; this.l1 = l1; this.l2 = l2;
  };

  // ---- the unsteady speed of the worn tape
  function Wow(sr) { this.a = new Float32Array(128); this.b = new Float32Array(128); this.w = 0; this.hz = f(1 / sr); this.rf = f(.125 * this.hz); this.delay = 0; this.lp = f(.95); this.l = this.r = 0; this.o1 = new Sine(); this.o2 = new Sine(); this.o3 = new Sine(); }
  Wow.prototype.run = function (L, R, n) {
    var was = this.o1.p, m = this.o1.at(f(this.rf * n)); if (this.o1.p >= .25 && was < .25) this.rf = f(this.hz * f(f(.05) + f(rnd() * FIFTH)));
    var fm = f(.5 + f(f(1.5 * m) * m)), am = f(1 - f(f(.4) * m)), wow = this.o2.at(f(f(f(this.hz * f(.23)) * n) * fm)), fl = this.o3.at(f(f(this.hz * f(1.99)) * n)), dD = f(f(f(1 + f(f(f(105 * wow) + f(17 * fl)) * am)) - this.delay) / n), a = this.a, b = this.b, w = this.w;
    for (var i = 0; i < n; i++) {
      var d = this.delay = f(this.delay + dD), k = d | 0, t = f(d - k), x; a[w] = L[i]; b[w] = R[i]; w = w - 1 & 127; x = a[w + k & 127]; x = f(x + f(f(a[w + k + 1 & 127] - x) * t)); this.l = f(this.l + f(this.lp * f(x - this.l)));
      x = b[w + k & 127]; x = f(x + f(f(b[w + k + 1 & 127] - x) * t)); this.r = f(this.r + f(this.lp * f(x - this.r))); L[i] = this.l; R[i] = this.r;
    }
    this.w = w;
  };

  // ---- the whole chain. media: 0 worn tape, 1 clean tape, 2 early digital, 3 digital
  // p: { time, size, shape, pitch, one, density: { base, cv }, feedback, mix, reverb, gateOut, noDry (ours) }
  var RATES = [24000, 48000, 32000, 48000];
  function expoAmount(d) { return clamp(f(20 * f(Math.abs(f(d.base - .5)) - f(.225))), 0, 1); }
  function gateOut(L, R, g, n) { for (var i = 0; i < n; i++) { L[i] = f(L[i] + R[i]) * .5; R[i] = g[i] ? -.8 : 0; } }
  function Processor(reverbBuffer) {
    var b = new Float32Array(2 * 384004); this.proc = [new Granular(0, 384000, 1, 24000, b), new Granular(1, 256000, 2, 24000, b), new Granular(1, 256000, 1, 32000, b), new Granular(2, 192000, 1, 48000, b)];
    this.dry = this.wet = 0; this.reverb = new Reverb(reverbBuffer); this.wow = new Wow(24000); this.pre = new Limiter(0, .9); this.post = new Limiter(0, .9); this.tg = new TriggerGen(); this.dc = new DelayControl(); this.trig = new Triggers(); this.taps = new Taps(); this.dL = new Float32Array(N); this.dR = new Float32Array(N);
    this.configure(3, false); this.tr = -1.5;
  }
  Processor.prototype.configure = function (media, mono) {
    this.media = media; this.mono = mono; var g = this.g = this.proc[media], sr = this.sr = RATES[media]; g.reset(); this.pre.init(f(1 / (sr * 4)), .9); this.post.init(f(1 / (sr * 6)), .9); this.tg.init(sr); this.dc.init(sr, g.max * g.ratio * (mono ? 2 : 1)); this.reverb.reset(sr);
  };
  Processor.prototype.line = function () { return this.mono ? this.g.mono : this.g.stereo; };
  Processor.prototype.trim = function () { this.line().trim(); };
  Processor.prototype.reserve = function () { var l = this.line(), r = l.max - l.since, d = this.sr * .15 / this.g.ratio; return r >= d ? 1 : r / d; };   // overwrite_reserve
  Processor.prototype.process = function (button, ext, freeze, p, iL, iR, oL, oR, n) {
    var delay = this.delayMode = this.tr > 0, i, media = this.media, ex = expoAmount(p.density), cv = p.density.cv, li = f(f(1 - ex) * cv), xp = f(ex * cv);
    this.tr = clamp(f(this.tr + f((p.size.base > (delay ? f(.98) : f(.99)) ? n : -n) / this.sr)), -1.5, 1.5);
    if (delay) this.dc.render(button, ext, freeze, p.density.base, li, xp, p.time, p.shape, this.taps, n); else this.tg.render(button, ext, p.density.base, li, xp, this.trig, n);
    this.gates = delay ? this.taps.gate : this.trig.gate;
    this.g.process(delay ? null : this.trig, delay ? this.taps : null, freeze, p, p.feedback, this.mono, iL, iR, oL, oR, n);
    var dw = p.mix, fade = smooth(Math.min(1, f(Math.abs(this.tr) / .75))), dry = p.noDry ? 0 : f(f(f(1 - dw) * f(1 + dw)) * .75), wet = f(f(f(dw * f(2 - dw)) * 1.5) * fade), dD = f(f(dry - this.dry) / n), dW = f(f(wet - this.wet) / n);
    for (i = 0; i < n; i++) {
      var l = iL[i], r = iR[i]; if (media === 2) { l = (l * 4096 | 0) / 4096; r = (r * 4096 | 0) / 4096; } else if (media === 0) { l = ULAW[muLaw(clip16(l * 32768))]; r = ULAW[muLaw(clip16(r * 32768))]; }
      this.dry = f(this.dry + dD); this.wet = f(this.wet + dW); oL[i] = f(this.dry * l) + f(this.wet * oL[i]); oR[i] = f(this.dry * r) + f(this.wet * oR[i]);
    }
    if (media === 0) this.wow.run(oL, oR, n); this.pre.run(oL, oR, n);
    var v = p.reverb, v3 = f(f(v * v) * v), R = this.reverb; R.mix = f(f(v * v) * f(.9)); R.time = media !== 3 ? f(f(.45) + f(.5 * v3)) : f(f(.3) + f(f(.6) * v3)); R.lp = media !== 3 ? f(.4) : f(.6); R.run(oL, oR, n);
    this.post.run(oL, oR, n); if (p.gateOut) gateOut(oL, oR, this.gates, n);
  };

  // ---- the waves: what the original plays when nothing is plugged in
  function Voice(sr) { this.p = 0; this.root = f(ROOT / sr); this.walk = new RandomWalk(f(f(1.01) / sr)); this.lp = this.lp2 = this.prev = 0; this.freq = this.root; this.wl = 0; this.bank = this.next = 0; this.xf = 0; this.xd = f(sr * f(.025)) | 0; }
  Voice.prototype.run = function (bank, shift, freeze, p, L, R, n) {
    var up = Math.pow(2, shift), down = 1 / up, half = this.xd / 2 | 0, g = f(f(down * 2) / this.xd), d; if (bank !== this.bank && !this.xf) { this.next = bank; this.xf = this.xd; }
    d = f(f(Math.min(f(ratioOf(p.pitch.base) * this.root), .25) - this.freq) / n);
    for (var i = 0; i < n; i++) {
      this.wl = f(this.wl + f(f(.025) * f(pval(p.time, this.walk, freeze[i] ? 0 : 1, 1, true) - this.wl))); var w = f(this.wl * 15), k = w | 0, hz = this.freq = f(this.freq + d); this.p = f(this.p + hz); if (this.p >= 1) this.p = f(this.p - 1);
      if (this.xf) { this.xf--; if (this.xf === half) this.bank = this.next; }
      var s = waves((k + this.bank * 16) * 260, this.p, f(w - k)), c = Math.min(f(256 * hz), 1); this.lp = f(this.lp + f(c * f(f(f(s - this.prev) * f(1 / f(hz * 131072))) - this.lp))); this.lp2 = f(this.lp2 + f(c * f(this.lp - this.lp2))); this.prev = s;
      var o = clamp(f(f(f(f(this.lp2 * up) | 0) * Math.abs(this.xf - half)) * g), -1, 1); L[i] += o; R[i] += o;
    }
  };
  var SH1 = [4, 16, 7, 16], SH2 = [4, 6, 7, 16];
  function Synth(reverbBuffer) { var sr = this.sr = 48000; this.reverb = new Reverb(reverbBuffer); this.reverb.reset(sr); this.dry = this.wet = 0; this.tg = new TriggerGen(); this.tg.init(sr); this.pre = new Limiter(f(1 / (sr * 4)), .9); this.post = new Limiter(f(1 / (sr * 6)), .9); this.player = new Player(sr); this.voice = new Voice(sr); this.quant = new Quantizer(12, .048); this.trig = new Triggers(); this.gates = this.trig.gate; this.q = { time: null, size: null, shape: null, one: false, pitch: { base: 0, att: 0, cv: 0, has: false } }; }
  Synth.prototype.process = function (button, ext, freeze, res, p, L, R, n) {
    var q = this.q, ex = expoAmount(p.density), cv = p.density.cv, t = this.trig, i; q.time = p.time; q.size = p.size; q.shape = p.shape; q.one = p.one; q.pitch.base = f(p.pitch.base + (p.pitch.has ? p.pitch.cv : 0)); q.pitch.att = p.pitch.att; q.pitch.cv = p.pitch.cv;
    this.tg.render(button, ext, p.density.base, f(f(1 - ex) * cv), f(ex * cv), t, n); var bank = this.bank = this.quant.process(p.feedback); L.fill(0, 0, n); R.fill(0, 0, n); this.voice.run(bank, SH1[res], freeze, q, L, R, n);
    var dw = p.mix, dD = f(f(f(f(f(1 - dw) * f(1 + dw)) * .5) - this.dry) / n), dW = f(f(f(dw * f(2 - dw)) - this.wet) / n);
    for (i = 0; i < n; i++) { acc[0] = acc[1] = 0; this.player.renderWave(bank, SH2[res], t.trig[i], t.frac[i], t.reg[i], !!freeze[i], q); this.dry = f(this.dry + dD); this.wet = f(this.wet + dW); L[i] = f(this.dry * L[i]) + f(acc[0] * this.wet); R[i] = f(this.dry * R[i]) + f(acc[1] * this.wet); }
    this.pre.run(L, R, n); var v = p.reverb, v3 = f(f(v * v) * v), V = this.reverb; V.mix = f(f(v * v) * f(.8)); V.time = f(f(.3) + f(f(.6) * v3)); V.lp = f(.6); V.run(L, R, n); this.post.run(L, R, n); if (p.gateOut) gateOut(L, R, t.gate, n);
  };

  // ---- the input level (gain_control.cc). soft: 0 off, 1 on, 2 by level. setting: 0 automatic, 1..255 by hand
  function InputGain() { this.manual = 0; this.time = 0; this.active = 0; this.init(48000, 0, true); }
  InputGain.prototype.init = function (sr, soft, reset) { if (reset) { this.stable = this.agc = this.peak = .5; this.gain = 1; this.sa = 0; } this.soft = soft; this.ignore = sr; var keep = !reset && this.time && this.time >= this.active; this.active = sr * 6; this.time = keep ? this.active : 0; this.hz = f(1 / sr); };
  InputGain.prototype.restart = function () { this.time = this.ignore; };
  InputGain.prototype.quiet = function () { this.peak = 0; this.agc = this.stable = .5; this.gain = 1; this.time = 0; };   // nothing plugged in
  InputGain.prototype.process = function (active, setting, mono, L, R, n) {
    var hz = f(n * this.hz), e, up, dn; if (this.time < this.ignore) this.agc = .5;
    else { e = f(this.peak - this.agc); if (this.time < this.active) { up = f(10 * hz); dn = f(2 * hz); } else { up = f(5 * hz); dn = f((this.peak > this.stable ? .5 : f(.01)) * hz); } this.agc = f(this.agc + f((e > 0 ? up : dn) * e)); if (this.time < this.active) this.stable = this.agc; }
    if (active) { if (this.time > this.ignore || this.peak > f(.001)) this.time += n; if (this.time >= this.active) this.time = this.active; }
    var auto = setting === 0, m = f(setting / 255); m = f(m * m); m = f(m * m); m = f(1 + f(39 * m)); this.manual = f(this.manual + f(f(.01) * f(m - this.manual)));
    var best = Math.min(f(f(.9) / Math.min(this.agc, f(.9))), 40), dG = f(f((auto ? best : this.manual) - this.gain) / n), sa = this.soft === 0 ? 0 : this.soft === 1 ? 1 : clamp(f(2 * f(f(this.manual / best) - .75)), 0, 1), dA = f(f(sa - this.sa) / n), K = f(.05), J = f(1 - K);
    for (var i = 0; i < n; i++) {
      var l = L[i], r = mono ? l : R[i]; if (active) { e = f(Math.max(Math.abs(l), Math.abs(r)) - this.peak); this.peak = f(this.peak + f((e > 0 ? P1 : f(2 * this.hz)) * e)); }
      this.gain = f(this.gain + dG); l = f(l * this.gain); r = f(r * this.gain);
      if (!auto) { if (this.soft === 0) { l = clamp(l, -1, 1); r = clamp(r, -1, 1); } else { this.sa = f(this.sa + dA); var a = f(f(J * softClip(f(l + K))) - K), b = f(f(J * softClip(f(r + K))) - K); l = clamp(l, -1, 1); r = clamp(r, -1, 1); l = f(l + f(f(a - l) * this.sa)); r = f(r + f(f(b - r) * this.sa)); } }
      L[i] = l; R[i] = r;
    }
  };
  // ---- the curves of the knobs (cv_reader.h). x: 0..1
  var STEPS = [0, 1, 3, 4, 7, 12, 24, 24];
  function attCurve(x) { x = f(x - .5); return f(f(f(2 / f(.47)) * x) * Math.max(f(Math.abs(x) - f(.03)), 0)); }
  function pitchCurve(x) { var d = f(f(2 * x) - 1), s = d < 0 ? -1 : 1, i, t; d = f(f(d * s) * 6); i = d | 0; t = Math.max(f(f(f(d - i) - THIRD) * 1.5), 0); return f(f(STEPS[i] + f((STEPS[i + 1] - STEPS[i]) * smooth(t))) * s); }

  G.FxBeads = { Processor: Processor, Synth: Synth, InputGain: InputGain, attCurve: attCurve, pitchCurve: pitchCurve, gateFlags: gateFlags, RATES: RATES, WAVES: WAVES, seed: function (x) { rng = x >>> 0; }, waves: waves };

  // ======== Part 2, ours: the module
  if (!G.FxCore) return;
  var HALF = 24, FINE = 256;
  // our resampler, between the browser's rate and the port's: a Kaiser-windowed sinc; h = its half width in samples of the side it reads
  function Kernel(from, to) {
    var k = Math.max(1, from / to), h = this.h = Math.ceil(HALF * k), c = .455 / k, n = h * FINE, t = this.t = new Float32Array(n + 2), i, x, y;
    function bes(z) { var s = 1, q = 1; for (var j = 1; j < 40; j++) { q *= z * z / (4 * j * j); s += q; } return s; }
    for (i = 0; i <= n; i++) { x = i / FINE; y = i / n; t[i] = (i ? Math.sin(2 * Math.PI * c * x) / (Math.PI * x) : 2 * c) * bes(8 * Math.sqrt(1 - y * y)) / bes(8); }
  }
  Kernel.prototype.at = function (b, M, t) { var i0 = Math.floor(t), h = this.h, T = this.t, s = 0; for (var i = i0 - h + 1; i <= i0 + h; i++) { var d = (i > t ? i - t : t - i) * FINE, j = d | 0, a = T[j]; if (d <= h * FINE) s += b[i & M] * (a + (T[j + 1] - a) * (d - j)); } return s; };

  // a knob as the original reads it: its curve, a short glide (a one-pole at 4000 a second), and for some a dead zone against noise
  function Pot(curve, hyst) { this.c = curve; this.v = null; this.h = new HystFilter(hyst || 0); this.x = -1; this.y = 0; }
  Pot.prototype.run = function (x) { if (x !== this.x) { this.x = x; this.y = this.c ? this.c(f(Math.min(x, .99998))) : f(x); } if (this.v === null) { this.v = this.y; if (this.h.t) this.h.v = this.y; } this.v = f(this.v + f(f(.05) * f(this.y - this.v))); return this.h.process(this.v); };

  function st(x) { var v = pitchCurve(f(Math.min(x, .99998))), r = Math.round(v * 10) / 10; return (r > 0 ? "+" : "") + r + (Math.abs(r) === 1 ? " semitone" : " semitones"); }
  function spread(x) { var a = Math.round(attCurve(f(Math.min(x, .99998))) * 100); return a ? (a > 0 ? "Anywhere " : "Nearby ") + Math.abs(a) + "%" : "None"; }
  function secs(s) { return s < .1 ? Math.round(s * 1000) + " ms" : s.toFixed(s < 1 ? 2 : 1) + " s"; }
  function long(v) { if (v > .99) return "Echo"; var b = v < 1 / 3, s = b ? v * 3 * (2 - v * 3) : 1 - 1.5 * (v - 1 / 3); return (b ? "Backwards " : "") + secs(4 * Math.pow(2, -9 * Math.min(1, 1.025 * s))); }
  function often(v) { if (v >= .48 && v <= .52) return "By hand"; var r = v < .5, h = r ? 130.81 * Math.pow(2, -16 * v) : 65.41 * Math.pow(2, -16 * (1 - v)); return (r ? "Steady, " : "Uneven, ") + (h >= 1 ? (h < 10 ? h.toFixed(1) : Math.round(h)) + " a second" : "every " + (1 / h).toFixed(1) + " s"); }
  function db(v) { var m = Math.pow((1 + Math.min(254, v * 255 | 0)) / 255, 4); return "+" + (20 * Math.log10(1 + 39 * m)).toFixed(1) + " dB"; }
  function amountOf(name) { return { name: name + " spread", def: .5, fmt: spread }; }

  var CLOCK = [0, .5, 1, 2, 3, 4], BINS = 120;
    G.FxCore.define({
      id: "grainstring", name: "String of Grains", group: "pedal", about: "Records all the time and plays short pieces (grains) of what it heard, in any order, length and pitch. At full length it becomes an echo. It also has waves of its own.",
      ins: [{ id: "L" }, { id: "R", normal: "L" }, { id: "clock", name: "Clock", type: "cv", kind: "gate", normal: "none" }, { id: "hold", name: "Hold", type: "cv", kind: "gate", normal: "none" }, { id: "rate", name: "Rate", type: "cv", normal: "none" }, { id: "place", name: "Place", type: "cv", normal: "none" }, { id: "length", name: "Length", type: "cv", normal: "none" }, { id: "shape", name: "Shape", type: "cv", normal: "none" }, { id: "pitch", name: "Pitch", type: "cv", kind: "pitch", normal: "none" }],
      outs: [{ id: "L" }, { id: "R" }, { id: "grain", name: "Grain starts", type: "cv", kind: "gate" }],
      params: [
        { id: "quality", name: "Recorder", opts: ["Digital", "Early digital", "Clean tape", "Worn tape"], def: 0 },
        { id: "source", name: "Sound", opts: ["What you play", "Built-in waves"], def: 0 },
        { id: "rate", name: "Rate", def: .8, fmt: often }, { id: "place", name: "Place", def: .1 }, { id: "length", name: "Length", def: .6, fmt: long }, { id: "shape", name: "Shape", def: .5 }, { id: "pitch", name: "Pitch", def: .5, fmt: st },
        Object.assign({ id: "placeS" }, amountOf("Place")), Object.assign({ id: "lengthS" }, amountOf("Length")), Object.assign({ id: "shapeS" }, amountOf("Shape")), Object.assign({ id: "pitchS" }, amountOf("Pitch")),
        { id: "repeats", name: "Repeats", def: .2 }, { id: "mix", name: "Mix", def: .6 }, { id: "room", name: "Room", def: .3 },
        { id: "latch", name: "Keep going", opts: ["Off", "On"], def: 1 }, { id: "clockin", name: "Clock", opts: ["Off", "Half notes", "Quarter notes", "Eighth notes", "Eighth triplets", "Sixteenth notes"], def: 0, ui: "select" },
        { id: "memory", name: "Memory", opts: ["Stereo", "Mono, twice as long"], def: 0 }, { id: "voices", name: "Grains", opts: ["Overlap", "One at a time"], def: 0 },
        { id: "level", name: "Input level", opts: ["By hand", "Automatic"], def: 0 }, { id: "gain", name: "Input gain", def: 0, fmt: db }, { id: "dry", name: "Dry sound", opts: ["On", "Off"], def: 0 }],
      buttons: ["grain", "freeze", "forget"], create: create
    });
  function create(sr, env) {
    var rev = new Int16Array(32768), proc = new Processor(rev), syn = new Synth(rev), gc = new InputGain(), IN = {}, OUT = {}; [24000, 32000, 48000].forEach(function (r) { if (r !== sr) { IN[r] = new Kernel(sr, r); OUT[r] = new Kernel(r, sr); } });
    var M = 8191, bl = new Float32Array(M + 1), br = new Float32Array(M + 1), bc = new Uint8Array(M + 1), bh = new Uint8Array(M + 1), ol = new Float32Array(M + 1), or = new Float32Array(M + 1), og = new Uint8Array(M + 1), wi = 0, wo = 0, ro = 0, lag = 0, nr = 48000, n = 12, media = 3, mono = false, waves = false, started = false;
    var iL = new Float32Array(N), iR = new Float32Array(N), oL = new Float32Array(N), oR = new Float32Array(N), ext = new Uint8Array(N), fz = new Uint8Array(N), prev = 0, frozen = false, pressed = false, short = 0, mute = false, wipe = false, vol = 0, still = 0, forget = false, lastSource = -1, wait = 0;
    var pot = {}; ["rate", "length", "shape", "repeats", "mix", "room"].forEach(function (k) { pot[k] = new Pot(); }); pot.place = new Pot(null, .001); pot.pitch = new Pot(pitchCurve); ["placeS", "lengthS", "shapeS", "pitchS"].forEach(function (k) { pot[k] = new Pot(attCurve); });
    function rp() { return { base: 0, att: 0, cv: 0, has: false }; } var p = { time: rp(), size: rp(), shape: rp(), pitch: rp(), one: false, density: { base: 0, cv: 0 }, feedback: 0, mix: 0, reverb: 0, gateOut: false, noDry: false };
    var peaks = new Float32Array(BINS), bin = -1, tick = 0, msg = { grains: [], peaks: [], echo: false, frozen: false, waves: false, playing: false, level: 0, left: 1, secs: 4, echoAt: 0, bank: 0, count: 0 };
    function setup(P) {
      media = 3 - Math.round(P.quality); var w = P.source > .5, m = P.memory > .5, fresh = !started || waves || m !== mono; waves = w; mono = m; if (!w) proc.configure(media, m); nr = w ? 48000 : RATES[media]; n = nr / 4000;
      gc.init(nr, media === 0 ? 1 : media === 1 ? 2 : 0, fresh); wi = wo = ro = 0; lag = nr === sr ? n : Math.ceil((IN[nr].h + 2) * nr / sr) + n + OUT[nr].h + 2; bl.fill(0); br.fill(0); bc.fill(0); bh.fill(0); ol.fill(0); or.fill(0); og.fill(0); prev = 0; peaks.fill(0); bin = -1; started = true; wait = Math.ceil(lag * sr / nr) + 8;
    }
    function cv(b, at, max, old) { var x = b ? b[at] : 0; x = clamp(f(x === x ? x : 0), -max, max); return f(old + f(.5 * f(x - old))); }
    function knobs(I, P, at) {
      p.time.base = pot.place.run(P.place); p.size.base = pot.length.run(P.length); p.shape.base = pot.shape.run(P.shape); p.pitch.base = pot.pitch.run(P.pitch); p.time.att = pot.placeS.run(P.placeS); p.size.att = pot.lengthS.run(P.lengthS); p.shape.att = pot.shapeS.run(P.shapeS); p.pitch.att = pot.pitchS.run(P.pitchS);
      p.time.has = !!I.place; p.size.has = !!I.length; p.shape.has = !!I.shape; p.pitch.has = !!I.pitch; p.time.cv = cv(I.place, at, f(1.6), p.time.cv); p.size.cv = cv(I.length, at, f(1.6), p.size.cv); p.shape.cv = cv(I.shape, at, f(1.6), p.shape.cv);
      var x = I.pitch ? I.pitch[at] * 12 : 0; p.pitch.cv = clamp(f(x === x ? x : 0), -60, 60); x = I.rate ? I.rate[at] : 0; p.density.cv = clamp(f(x === x ? x : 0), -1, 1); p.density.base = pot.rate.run(P.rate);
      p.feedback = clamp(f(pot.repeats.run(P.repeats) * K1005), 0, 1); p.mix = clamp(f(pot.mix.run(P.mix) * K1005), 0, 1); p.reverb = clamp(f(pot.room.run(P.room) * K1005), 0, 1); p.one = P.voices > .5; p.noDry = P.dry > .5;
    }
    function block(I, P, at, clocked) {   // one block of the original: 1/4000 of a second
      var i, step = sr / nr, K = nr === sr ? null : IN[nr], t; knobs(I, P, at);
      for (i = 0; i < n; i++) { t = (wo + i) * step; if (K) { iL[i] = K.at(bl, M, t); iR[i] = K.at(br, M, t); } else { iL[i] = bl[wo + i & M]; iR[i] = br[wo + i & M]; } t = Math.floor(t) & M; fz[i] = frozen || bh[t] ? 1 : 0; if (clocked) prev = ext[i] = gateFlags(prev, bc[t]); }
      if (!clocked) prev = 0; if (forget) { forget = false; proc.trim(); } if (short > 0) short--;
      gc.process(true, P.level > .5 ? 0 : 1 + Math.min(254, P.gain * 255 | 0), false, iL, iR, n); var b = pressed || short > 0 ? ON : P.latch > .5 ? LOCKED : OFF;
      if (still > 0) { still--; oL.fill(0); oR.fill(0); } else if (waves) syn.process(b, clocked ? ext : null, fz, media, p, oL, oR, n); else { proc.process(b, clocked ? ext : null, fz, p, iL, iR, oL, oR, n); look(); }
      var g = still > 0 ? null : waves ? syn.gates : proc.gates; for (i = 0; i < n; i++) { ol[wo + i & M] = clamp(oL[i], -1, 1); or[wo + i & M] = clamp(oR[i], -1, 1); og[wo + i & M] = g ? g[i] : 0; } wo += n;
    }
    function look() { var l = proc.line(), k = Math.min(BINS - 1, Math.floor((l.w + 1) % l.max / l.max * BINS)); if (l.frozen) return; if (k !== bin) { bin = k; peaks[k] = 0; } for (var i = 0; i < n; i++) { var a = Math.abs(iL[i]), b = Math.abs(iR[i]); if (b > a) a = b; if (a > peaks[k]) peaks[k] = a; } }
    function report() {
      var i, l = proc.line(), s = proc.taps, g = [], pl = waves ? syn.player : proc.g.player, echo = !waves && proc.delayMode; for (i = 0; i < 32; i++) { var x = pl.g[i]; if (!echo && !x.done()) g.push([+(waves ? (x.wt / 260 % 16 + x.wf) / 15 : x.delay / 1024 / l.max).toFixed(3), +x.pan.toFixed(2), +x.env.toFixed(2)]); }
      if (echo) for (i = 0; i < 8; i++) if (s.g[i] > .01 && s.d[i]) g.push([+Math.min(1, s.d[i] / 1024 / proc.dc.max).toFixed(3), .5, +s.g[i].toFixed(2)]);
      msg.grains = g; msg.echo = !!echo; msg.frozen = frozen; msg.waves = waves; msg.playing = !mute; msg.level = Math.min(1, gc.peak * gc.gain); msg.adjusting = gc.time < gc.active && gc.time > 0; msg.left = waves ? 1 : proc.reserve(); msg.secs = l.max * proc.g.ratio / proc.sr; msg.bank = (syn.bank || 0) + 1; msg.count = pl.count;
      if (echo) { var bi = 0; for (i = 1; i < 8; i++) if (s.g[i] > s.g[bi]) bi = i; msg.echoAt = s.d[bi] / 1024 / proc.sr; }
      if (!waves) { msg.peaks = []; for (i = 0; i < BINS; i++) msg.peaks.push(Math.round(peaks[Math.floor((l.w + (i + .5) / BINS * l.max) % l.max / l.max * BINS)] * 99) / 99); } env.post(msg);
    }
    return {
      process: function (I, O, P, len, T) {
        var i, a, b, mult = CLOCK[Math.round(P.clockin)] || 0, clocked = !!I.clock || mult > 0, inc = T.playing ? T.bpm / 60 / sr : 0, down = 1 / (.005 * sr), H, step, K;
        if (!started) setup(P); var turn = 3 - Math.round(P.quality) !== media || P.source > .5 !== waves || P.memory > .5 !== mono;
        if (P.source !== lastSource) { if (lastSource >= 0) mute = false; lastSource = P.source; }
        if ((turn || wipe) && vol <= 0) { if (wipe) { rev.fill(0); proc.proc.forEach(function (g) { g.pl = g.pr = g.dl.s1 = g.dl.s2 = g.dr.s1 = g.dr.s2 = 0; }); } setup(P); if (turn) { still = 1000; frozen = false; } turn = wipe = false; }
        H = nr === sr ? 0 : IN[nr].h; step = sr / nr; K = nr === sr ? null : OUT[nr];
        for (i = 0; i < len; i++) {
          a = I.L[i]; b = I.R[i]; if (!(a > -8 && a < 8)) a = 0; if (!(b > -8 && b < 8)) b = 0; if (mute && (a > .001 || a < -.001)) mute = false;
          bl[wi & M] = a; br[wi & M] = b; bh[wi & M] = I.hold && I.hold[i] > .5 ? 1 : 0; if (I.clock) bc[wi & M] = I.clock[i] > .5 ? 1 : 0; else { a = (T.beat + i * inc) * mult; bc[wi & M] = inc && a - Math.floor(a) < .5 ? 1 : 0; } wi++;
          while (Math.floor((wo + n - 1) * step) + H + 1 <= wi) block(I, P, i, clocked);
          // silent until the new recorder's first sound comes out
          if (still > 0) wait = Math.ceil(lag * sr / nr) + 8; else if (wait > 0) wait--; a = turn || wipe || mute || wait > 0 ? 0 : 1; vol = a > vol ? Math.min(1, vol + down) : a < vol ? Math.max(0, vol - down) : vol;
          if (K) { a = ro / step - lag; if (a < 0) O.L[i] = O.R[i] = O.grain[i] = 0; else { O.L[i] = K.at(ol, M, a) * vol; O.R[i] = K.at(or, M, a) * vol; O.grain[i] = og[Math.floor(a) & M]; } }
          else { a = ro - lag; if (a < 0) O.L[i] = O.R[i] = O.grain[i] = 0; else { O.L[i] = ol[a & M] * vol; O.R[i] = or[a & M] * vol; O.grain[i] = og[a & M]; } } ro++;
        }
        if ((tick += len) >= sr / 15) { tick = 0; report(); }
      },
      message: function (m) {
        if (m.do && m.do !== "stop" && !m.up) mute = false;
        if (m.do === "seed") pressed = !m.up; else if (m.do === "grain") short = 200; else if (m.do === "freeze" && !m.up && !m.hold) frozen = !frozen; else if (m.do === "forget") { forget = true; frozen = false; }
        else if (m.do === "stop") { frozen = pressed = false; short = 0; if (waves) mute = true; else wipe = true; }
      }, free: function () {}
    };
  }
})(globalThis);
