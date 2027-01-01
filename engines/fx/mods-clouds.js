// mods-clouds.js: the Grain Processor: a port to JavaScript of the sound code of an open-source texture synthesizer module, "Clouds", by
// Emilie Gillet (github.com/pichenettes/eurorack, folder clouds/dsp, commit f4cfa769 of 2026-10-12, with the parts of stmlib it uses).
// Ported by this site, 2026-12-29. Not made or endorsed by Mutable Instruments. The licence of the original, which covers this port too:
//
// Copyright 2014 Emilie Gillet.
//
// Author: Emilie Gillet (emilie.o.gillet@gmail.com)
//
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
//
// See http://creativecommons.org/licenses/MIT/ for more information.
//
//
// -----------------------------------------------------------------------------
//
// HOW CLOSE. Every class, constant and buffer size is the original's, and every sum is rounded to a 32-bit float (Math.fround) in the same order, so
// that with the same input, settings and random numbers the samples are the same, bit for bit, as the C++ compiled on a computer
// (tests/fx/clouds.test.js, reference made by tests/fx/clouds-ref/). Two memory blocks of 118784 and 65408 bytes hold everything, shared as there.
// One line is not in that commit: Win.start sets `done` to false. Two changes of March 2023 to window.h each took out one of two equal lines
// `done_ = false;`, and together they took out both, so that the stretch mode of the published source makes no sound. The line was there in every
// version from 2015 to then, the module's own among them; it is put back here and in the reference build.
// The two places that differ from the module are ours and are off in the tests: `dryOn = false` leaves the player's own sound out, and `spread_`
// (the work of a spectral frame shared over several blocks, in the time the original leaves for it; the result is the same sound).
//   globalThis.FxClouds = { GranularProcessor, Random, Resampler, table }   (page, worklet, node)
//   module "grains": the processor at its 32 kHz, 16 bits in and out, 32 samples a block, between two resamplers, with the module's knob
//   smoothing (clouds/cv_scaler.cc) and its four sound memories. Messages: { do: "freeze" }, { do: "trigger" }, { do: "trigger", up: true },
//   { do: "save" }, { do: "recall" }, { do: "stop" }. Posts { back (how many times a store came back; its mode and quality
//   are then the ones to show), mode, quality, frozen, held, pos, secs, wave, grains, spec, stored, semis }.
(function () {
  "use strict";
  var F = globalThis.FxCore; if (!F && typeof require === "function") F = require("./core.js");
  var f = Math.fround, PI = Math.PI;
  // ---- lookup tables (clouds/resources/lookup_tables.py, stmlib/dsp/units.cc, atan.cc): the formulas, rounded as printed there. All checked equal
  // (one more entry than there: a setting of exactly 1 also reads the entry after the last, times 0)
  function table(n, g) { var t = new Float32Array(n + 1); for (var i = 0; i < n; i++) t[i] = Number(g(i).toExponential(9)); t[n] = t[n - 1]; return t; }
  var lut_sin = table(1281, function (i) { return Math.sin(i / 1024 * PI * 2); }), lut_window = table(4097, function (i) { return 1 - (Math.cos(i / 4096 * PI) + 1) / 2; });
  var lut_grain_size = table(257, function (i) { return Math.floor(1024 * Math.pow(2, i / 256 * 4)); });
  var lut_high = table(257, function (i) { return i > 255 ? 0 : Math.pow(2, (i - 128) / 12); }), lut_low = table(257, function (i) { return i > 255 ? 0 : Math.pow(2, i / 256 / 12); });
  function xf(i) { var t = 1.04 * (i / 16) - .02; return (t < 0 ? 0 : t >= 1 ? 1 : t) * PI / 2; }
  var lut_xfade_in = table(17, function (i) { return Math.sin(xf(i)) * Math.pow(2, -.5); }), lut_xfade_out = table(17, function (i) { return Math.cos(xf(i)) * Math.pow(2, -.5); });
  function pw(i) { var t = 2 * i / 4096 - 1; return Math.pow(1 - t * t, 1.25); }
  var lut_sine_window = table(4096, function (i) { var a = pw(i % 2048), b = pw(i % 2048 + 2048); return pw(i) / Math.sqrt(a * a + b * b); });
  var atan_lut = new Uint16Array(513); for (var ai = 0; ai < 512; ai++) atan_lut[ai] = Math.floor(Math.asin(ai / 512) * 32768 / PI); atan_lut[512] = 16383;
  // the PITCH knob: it lingers on the octaves, fifths, thirds and semitones
  var NOTCH = [-24, -12, -7, -4, -3, -1, -.1, 0, 0, .1, 1, 3, 4, 7, 12, 24], lut_quantized_pitch = (function () {
    var q = new Float64Array(1025); for (var i = 0; i < 15; i++) { var a = Math.floor(i / 15 * 1025), n = Math.floor((i + 1) / 15 * 1025) - a; for (var j = 0; j < n; j++) { var x = j / (n - 1); q[a + j] = NOTCH[i] + (NOTCH[i + 1] - NOTCH[i]) * (.8 * (.5 - .5 * Math.cos(x * PI)) + .2 * x); } }
    return table(1025, function (i) { return q[i]; });
  })();
  var src_filter_1x_2_45 = new Float32Array([-6.928606892e-04, -5.894682972e-03, 4.393903915e-04, 5.352009980e-03, 1.833575577e-03, -7.103853054e-03, -5.275577768e-03, 7.999060050e-03,
    1.029879712e-02, -7.191125897e-03, -1.675763381e-02, 3.628265970e-03, 2.423749384e-02, 4.020326715e-03, -3.208822586e-02, -1.775516900e-02, 3.947412082e-02, 4.200610725e-02, -4.553678524e-02, -9.270618476e-02,
    4.952442102e-02, 3.157869177e-01, 4.528032253e-01, 3.157869177e-01, 4.952442102e-02, -9.270618476e-02, -4.553678524e-02, 4.200610725e-02, 3.947412082e-02, -1.775516900e-02, -3.208822586e-02, 4.020326715e-03,
    2.423749384e-02, 3.628265970e-03, -1.675763381e-02, -7.191125897e-03, 1.029879712e-02, 7.999060050e-03, -5.275577768e-03, -7.103853054e-03, 1.833575577e-03, 5.352009980e-03, 4.393903915e-04, -5.894682972e-03, -6.928606892e-04]);
  // ---- stmlib
  function Random() { this.s = 0x21; }   // the original has one for the whole program; here each processor has its own
  Random.prototype.word = function () { return this.s = (Math.imul(this.s, 1664525) + 1013904223) | 0; };
  Random.prototype.float = function () { return f(f(this.word() >>> 0) / 4294967296); };
  Random.prototype.sample = function () { return this.word() >> 16; };
  function clip16(x) { return x < -32768 ? -32768 : x > 32767 ? 32767 : x; }
  function interpolate(t, index, size) { index = f(index * size); var i = index | 0, r = f(index - i), a = t[i]; return f(a + f(f(t[i + 1] - a) * r)); }
  function ratio(semi) { var p = f(semi + 128), i = p | 0; return f(lut_high[i] * lut_low[f(f(p - i) * 256) | 0]); }   // SemitonesToRatio
  function softLimit(x) { var q = f(x * x); return f(f(x * f(27 + q)) / f(27 + f(f(9 * x) * x))); }
  function softConvert(x) { return clip16(f(softLimit(f(x * .5)) * 32768) | 0); }
  var bf = new Float32Array(1), bu = new Uint32Array(bf.buffer);
  function rsqrt(x) { bf[0] = x; bu[0] = 0x5f3759df - (bu[0] >>> 1); var y = bf[0], x2 = f(x * .5); return f(y * f(1.5 - f(f(x2 * y) * y))); }   // fast_rsqrt_carmack
  var C6 = f(.6), C37 = f(.37), C35 = f(.35), C63 = f(.63), C54 = f(.54), C95 = f(.95), C14 = f(1.4), C12 = f(1.2), C05 = f(.05), C01 = f(.01), C02 = f(.2), C09 = f(.9), C01_ = f(.1), C499 = f(.499);
  var TA = f(f(.326) * PI * PI * PI), TB = f(f(.1823) * PI * PI * PI * PI * PI), PIF = f(PI);
  function Svf() { this.g = this.r = this.h = 0; this.a = this.b = 0; }
  Svf.prototype.set = function (c, q) { var c2 = f(c * c); this.g = f(c * f(PIF + f(c2 * f(TA + f(TB * c2))))); this.r = f(1 / q); this.h = f(1 / f(f(1 + f(this.r * this.g)) + f(this.g * this.g))); };
  Svf.prototype.copy = function (o) { this.g = o.g; this.r = o.r; this.h = o.h; };
  Svf.prototype.run = function (x, o, n, high) { var g = this.g, r = this.r, h = this.h, a = this.a, b = this.b; for (var i = 0; i < n; i++, o += 2) { var hp = f(f(f(f(x[o] - f(r * a)) - f(g * a)) - b) * h), bp = f(f(g * hp) + a); a = f(f(g * hp) + bp); var lp = f(f(g * bp) + b); b = f(f(g * bp) + lp); x[o] = high ? hp : lp; } this.a = a; this.b = b; };
  // ---- mu_law.h
  var ulaw = new Int16Array(256); (function () { for (var i = 0; i < 256; i++) { var u = ~i & 255, t = ((u & 15) << 3) + 0x84; t <<= (u & 0x70) >> 4; ulaw[i] = u & 0x80 ? 0x84 - t : t - 0x84; } })();
  function lin2mu(p) { var m; p >>= 2; if (p < 0) { p = -p; m = 0x7f; } else m = 0xff; if (p > 8159) p = 8159; p += 0x84 >> 2; var s = p <= 0x3f ? 0 : p <= 0x7f ? 1 : p <= 0xff ? 2 : p <= 0x1ff ? 3 : p <= 0x3ff ? 4 : p <= 0x7ff ? 5 : p <= 0xfff ? 6 : p <= 0x1fff ? 7 : 8; return s >= 8 ? 0x7f ^ m : ((s << 4) | ((p >> (s + 1)) & 15)) ^ m; }

  // ---- audio_buffer.h: 16-bit, or 8-bit mu-law. 8 more samples after the end repeat the start, so that reading needs no wrap
  function AudioBuffer() { this.lo = false; this.d = null; this.size = 0; this.head = 0; this.cf = 0; this.tail = null; }
  AudioBuffer.prototype.init = function (mem, at, size, lo, tail) { this.lo = lo; this.d = lo ? new Uint8Array(mem, at, size) : new Int16Array(mem, at, size); this.size = size - 8; this.head = 0; this.cf = 0; this.d.fill(lo ? 127 : 0, 0, this.size); this.tail = tail; };
  AudioBuffer.prototype.resync = function (h) { this.head = h; this.cf = 0; };
  AudioBuffer.prototype.write = function (x) { var s = clip16(f(x * 32768) | 0), h = this.head; if (this.lo) s = lin2mu(s); this.d[h] = s; if (h < 8) this.d[h + this.size] = this.d[h]; if (++h >= this.size) h = 0; this.head = h; };
  AudioBuffer.prototype.writeFade = function (x, o, n, write) {
    var i; if (!write) { while (n--) if (this.cf < 256) { this.tail[this.cf++] = clip16(f(x[o] * 32767) | 0); o += 2; } }   // goes on recording a little, to have something to fade from when it starts again
    else if (!this.cf && !this.lo && this.head >= 8 && this.head < this.size - n) { for (i = 0; i < n; i++, o += 2) this.d[this.head++] = clip16(f(x[o] * 32767) | 0); }
    else while (n--) { var s = x[o]; if (this.cf) { this.cf--; var t = this.tail[256 - this.cf] | 0, g = f(this.cf * .00390625); s = f(s + f(f(f(t / 32768) - s) * g)); } this.write(s); o += 2; }
  };
  AudioBuffer.prototype.linear = function (i, fr) { if (i >= this.size) i -= this.size; var d = this.d, a = d[i] | 0, b = d[i + 1] | 0; if (this.lo) { a = ulaw[a]; b = ulaw[b]; } return f(f(a + f(f(b - a) * f(fr / 65536))) * 3.0517578125e-05); };
  AudioBuffer.prototype.hermite = function (i, fr) {
    if (i >= this.size) i -= this.size; var d = this.d, m = d[i] | 0, x0 = d[i + 1] | 0, x1 = d[i + 2] | 0, x2 = d[i + 3] | 0, t = f(fr / 65536); if (this.lo) { m = ulaw[m]; x0 = ulaw[x0]; x1 = ulaw[x1]; x2 = ulaw[x2]; }
    var c = f((x1 - m) * .5), v = x0 - x1, w = f(c + v), a = f(f(w + v) + f((x2 - x0) * .5)), b = f(w + a); return f(f(f(f(f(f(f(a * t) - b) * t) + c) * t) + x0) * 3.0517578125e-05);
  };

  // ---- grain.h, granular_sample_player.h
  function Grain() { this.on = false; this.first = this.width = this.ph = this.inc = this.pre = 0; this.smooth = this.slope = 0; this.ep = 2; this.ei = 0; this.gl = this.gr = 0; this.q = 0; }
  Grain.prototype.start = function (pre, size, start, width, inc, shape, gl, gr, q) {
    this.pre = pre; this.width = width; this.first = (start + size) % size; this.inc = inc; this.ph = 0; this.ep = 0; this.ei = f(2 / width);
    if (shape >= .5) { this.smooth = f(f(shape - .5) * 2); this.slope = 0; } else { this.smooth = 0; this.slope = f(.5 / f(shape + C01)); } this.on = true; this.gl = gl; this.gr = gr; this.q = q;
  };
  // q: 1 medium (straight-line reading, plain slopes), 2 high (four-point reading, smooth window)
  Grain.prototype.add = function (bufs, out, env, n, mono) {
    if (!this.on) return; var o = 0; while (this.pre && n) { o += 2; n--; this.pre--; }
    var i, g, p = this.ep, inc = this.ei, sm = this.smooth, sl = this.slope, hi = this.q === 2;
    for (i = 0; i < n; i++) { g = p >= 1 ? f(2 - p) : p; if (sm !== 0) { if (hi) g = f(g + f(sm * f(interpolate(lut_window, g, 4096) - g))); } else if (this.q >= 1) { g = f(g * sl); if (g >= 1) g = 1; } p = f(p + inc); if (p >= 2) { env[i] = -1; break; } env[i] = g; } this.ep = p;
    var ph = this.ph, first = this.first, gl = this.gl, gr = this.gr, a = bufs[0], b = bufs[1], hl = f(1 - gl), hr = f(1 - gr);
    for (i = 0; i < n; i++) { g = env[i]; if (g === -1) { this.on = false; break; } var k = first + (ph >> 16), fr = ph & 65535, l = f((hi ? a.hermite(k, fr) : a.linear(k, fr)) * g);
      if (mono) { out[o] = f(out[o] + f(l * gl)); out[o + 1] = f(out[o + 1] + f(l * gr)); } else { var r = f((hi ? b.hermite(k, fr) : b.linear(k, fr)) * g); out[o] = f(out[o] + f(f(l * gl) + f(r * hr))); out[o + 1] = f(out[o + 1] + f(f(r * gr) + f(l * hl))); }
      o += 2; ph = (ph + this.inc) | 0; }
    this.ph = ph;
  };
  function GranularPlayer(rnd) { this.rnd = rnd; this.g = []; for (var i = 0; i < 64; i++) this.g.push(new Grain()); this.free = new Int32Array(64); this.env = new Float32Array(32); this.phasor = 0; this.max = this.mid = 0; this.num = this.norm = this.hint = 0; this.mono = false; }
  GranularPlayer.prototype.init = function (ch, max) { this.max = max; this.mid = 3 * max / 4 | 0; this.norm = 1; for (var i = 0; i < 64; i++) { this.g[i].on = false; this.g[i].ep = 2; } this.num = 0; this.mono = ch === 1; this.hint = 1024; };
  GranularPlayer.prototype.play = function (bufs, P, out, n) {
    var ov = P.overlap, i, t; ov = f(f(ov * ov) * ov); var target = f(this.max * ov), p = f(target / this.hint), space = f(this.hint / target); if (P.deterministic) p = -1; else this.phasor = -1000;
    var av = 0; for (i = 0; i < this.max; i++) if (!this.g[i].on) this.free[av++] = i;
    var trig = P.trigger, head = bufs[0].head; for (t = 0; t < n; t++) {
      this.phasor = f(this.phasor + 1); var a = this.rnd.float() < p && target > this.num, b = this.phasor >= space;
      if (av && (a || b || trig)) { av--; this.schedule(this.g[this.free[av]], P, t, bufs[0].size, head - n + t, av < this.mid ? 1 : 2); this.phasor = 0; trig = false; }
    }
    out.fill(0, 0, n * 2); for (i = 0; i < this.max; i++) this.g[i].add(bufs, out, this.env, n, this.mono);
    var e = f(this.max - av - this.num); this.num = f(this.num + f((e > 0 ? C09 : C02) * e));
    var norm = this.num > 2 ? rsqrt(f(this.num - 1)) : 1, wg = f(1 + f(2 * P.shape)); wg = wg < 1 ? 1 : wg > 2 ? 2 : wg; norm = f(norm * f(1 + f(f(wg - 1) * P.overlap)));
    for (t = 0; t < n; t++) { this.norm = f(this.norm + f(C01 * f(norm - this.norm))); out[2 * t] = f(out[2 * t] * this.norm); out[2 * t + 1] = f(out[2 * t + 1] * this.norm); }
  };
  GranularPlayer.prototype.schedule = function (g, P, pre, size, head, q) {
    var gs = interpolate(lut_grain_size, P.size, 256), k = ratio(P.pitch), inv = ratio(-P.pitch), pan = f(.5 + f(P.stereo_spread * f(this.rnd.float() - .5))), gl, gr;
    if (this.mono) { gl = interpolate(lut_sin, pan, 256); gr = interpolate(lut_cos, pan, 256); } else if (pan < .5) { gl = 1; gr = f(2 * pan); } else { gr = 1; gl = f(2 * f(1 - pan)); }
    if (k > 1) gs = Math.min(gs, f(f(size * .25) * inv));   // the grain reads faster than the buffer is written: it must not overtake
    var eaten = f(gs * k), avail = f(f(size - eaten) - gs), w = (gs | 0) & ~1; g.start(pre, size, (head - (f(f(P.position * avail) + eaten) | 0)) | 0, w, f(k * 65536) | 0, P.shape, gl, gr, q); this.hint = f(this.hint + f(C01_ * f(gs - this.hint)));
  };
  var lut_cos = lut_sin.subarray(256);

  // ---- correlator.cc: the signs of 32 samples at a time
  function Correlator() { this.src = this.dst = null; this.off = this.inc = this.size = this.cand = this.score = this.best = 0; this.done = true; }
  Correlator.prototype.init = function (s, d) { this.src = s; this.dst = d; this.off = 0; this.best = 0; this.done = true; };
  Correlator.prototype.match = function () { return this.off + ((Math.imul(this.best, this.inc >> 4)) >> 12); };
  Correlator.prototype.some = function () { var n = (this.size >> 2) + 16; while (n-- && !this.done) this.next(); };
  Correlator.prototype.next = function () {
    var words = this.size >>> 5, o = this.cand >>> 5, b = this.cand & 31, s = this.src, d = this.dst, x = 0;
    for (var i = 0; i < words; i++) { var c = ~(s[i] ^ (b ? d[o + i] << b | d[o + i + 1] >>> (32 - b) : d[o + i])); c = c - ((c >>> 1) & 0x55555555); c = (c & 0x33333333) + ((c >>> 2) & 0x33333333); x += Math.imul((c + (c >>> 4)) & 0xf0f0f0f, 0x1010101) >>> 24; }
    if (x > this.score) { this.best = this.cand; this.score = x; } this.cand++; this.done = this.cand >= this.size;
  };
  Correlator.prototype.start = function (size, off, inc) { this.off = off; this.inc = inc; this.score = 0; this.best = 0; this.cand = 0; this.size = size; this.done = false; };

  // ---- window.h, wsola_sample_player.h
  function Win() { this.first = this.ph = this.inc = 0; this.ei = 0; this.done = true; this.half = this.re = false; }
  Win.prototype.init = function () { this.done = true; this.re = false; this.half = false; };
  Win.prototype.start = function (size, start, width, inc) { this.first = (start + size) % size; this.inc = inc; this.ph = 0; this.re = false; this.ei = f(2 / width); this.done = false; };
  Win.prototype.add = function (bufs, out, o, mono) { if (this.done) return; var k = this.ph >> 16, fr = this.ph & 65535, e = f(k * this.ei); this.done = e >= 2; this.half = e >= 1; var g = e >= 1 ? f(2 - e) : e, l = f(bufs[0].hermite(this.first + k, fr) * g), r = mono ? l : f(bufs[1].hermite(this.first + k, fr) * g); out[o] = f(out[o] + l); out[o + 1] = f(out[o + 1] + r); this.ph = (this.ph + this.inc) | 0; };
  function Wsola() { this.w = [new Win(), new Win()]; this.c = null; this.mono = false; this.size = 0; }
  Wsola.prototype.init = function (c, ch) { this.c = c; this.mono = ch === 1; this.pitch = this.position = this.sp = 0; this.w[0].init(); this.w[1].init(); this.k = 1; this.loaded = true; this.ss = this.st = 0; this.size = 2048; this.ep = 0; this.ei = .5; this.el = 0; this.sf = 0; };
  Wsola.prototype.play = function (bufs, P, out, n) {
    this.el++; if (P.trigger) { this.ep = 0; var e = f(1 / this.el); this.ei = e < f(.0001) ? f(.0001) : e > C01_ ? C01_ : e; this.el = 0; } this.ep = f(this.ep + this.ei); if (this.ep >= 1) this.ep = 1;
    var p = P.position; this.position = f(p + f(f(1 - this.ep) * f(1 - p))); this.pitch = P.pitch; this.sf = P.size; var w = this.w, i;
    if (w[0].done && w[1].done) { w[1].re = true; this.schedule(bufs[0], w[0]); }
    for (var o = 0; o < n * 2; o += 2) { out[o] = out[o + 1] = 0; for (i = 0; i < 2; i++) w[i].add(bufs, out, o, this.mono); for (i = 0; i < 2; i++) if (w[i].half && !w[i].re) { w[i].re = true; this.schedule(bufs[0], w[1 - i]); w[1 - i].add(bufs, out, o, this.mono); } }
  };
  Wsola.prototype.signs = function (bufs, inc, src, size, dst) {
    var ph = 0, bits = 0, c = 0, num = 0, a = bufs[0], b = this.mono ? null : bufs[1]; if (src < 0) src += a.size;
    while ((ph >> 16) < size) { var k = src + (ph >> 16), fr = ph & 65535, s = a.linear(k, fr); if (b) s = f(s + b.linear(k, fr)); if (s > 0) bits |= 1; if ((c & 31) === 31) { dst[c >> 5] = bits; num += 32; } c++; bits <<= 1; ph = (ph + inc) | 0; }
    while (c & 31) { if ((c & 31) === 31) { dst[c >> 5] = bits; num += 32; } c++; bits <<= 1; } return num;
  };
  Wsola.prototype.load = function (bufs) {
    if (this.loaded) return; var st = f(this.size / 2048); st = st < 1 ? 1 : st > 2 ? 2 : st; var inc = f(f(st * 65536) * (this.k < 1.25 ? 1.25 : this.k)) | 0, num = this.signs(bufs, inc, this.ss, this.size, this.c.src);
    this.signs(bufs, inc, this.st - this.size, this.size * 2, this.c.dst); this.c.start(num, this.st - this.size + (this.size >> 1), inc); this.loaded = true;
  };
  Wsola.prototype.schedule = function (buf, w) {
    var next = this.c.match(); this.loaded = false; w.start(buf.size, next - (this.size >> 1), this.size, f(this.k * 65536) | 0);
    var e = f(this.pitch - this.sp), sg = e < 0 ? -1 : 1; e = f(e * sg); if (e >= 12) e = 12; this.sp = f(this.sp + f(e * sg)); this.k = ratio(this.sp); var inv = ratio(-this.sp);
    var nw = f(ratio(f(f(this.sf - 1) * 60)) * 4096) | 0; if (Math.abs(nw - this.size) > 64) { nw = this.size + ((nw - this.size) >> 5); this.size = nw - nw % 4; }
    var lim = buf.size - (f(f(2 * this.size) * inv) | 0) - 2 * this.size; if (lim < 0) lim = 0; this.ss = next; this.st = buf.head - (f(lim * this.position) | 0) - this.size;
  };

  // ---- looping_sample_player.h
  var D4 = f(.00005);
  function Looper() { this.lr = this.ts = 0; }
  Looper.prototype.init = function (ch) { this.mono = ch === 1; this.ph = this.cd = this.lp = this.ld = 0; this.tap = this.tc = 0; this.sync = false; this.td = 1; };
  Looper.prototype.play = function (bufs, P, out, n) {
    var a = bufs[0], b = bufs[1], mono = this.mono, max = a.size - 64, o = 0, l, r, d, pos; this.tc += n; if (this.tc > max) { this.tap = 0; this.tc = 0; this.sync = false; }
    if (P.trigger) { this.tap = this.tc; this.tc = 0; this.sync = this.tap > 128; this.lr = this.ph; this.ph = 0; }
    if (!P.freeze) {
      while (n--) { var target = this.sync ? this.tap : f(P.position * max); this.cd = f(this.cd + f(D4 * f(target - this.cd))); d = ((a.head - 4 - n + a.size) << 12) - (f(this.cd * 4096) | 0) | 0; l = a.hermite(d >> 12, (d << 4) & 65535); r = mono ? l : b.hermite(d >> 12, (d << 4) & 65535); out[o++] = l; out[o++] = r; }
      this.ph = 0; return;
    }
    var lp = f(f(f(f(P.position * max) * 15) / 16) + 64), s = P.size, ld = f(f(C01 + f(f(f(f(.99) * s) * s) * s)) * max); if (this.sync) ld = this.tap; if (f(lp + ld) >= max) lp = f(max - ld); var inc = this.sync ? 1 : ratio(P.pitch);
    d = (a.head - 4 + a.size) << 12;
    while (n--) {
      if (this.ph >= this.ld || this.ph === 0) { if (this.ph >= this.ld) this.lr = this.ld; if (this.lr >= this.ld) this.lr = this.ld; this.ts = f(f(this.ld - this.lr) + this.lp); this.ph = 0; this.td = Math.min(64, f(64 * inc)); this.lp = lp; this.ld = ld; }
      this.ph = f(this.ph + inc); var g = 1; if (this.td !== 0) { g = f(this.ph / this.td); g = g < 0 ? 0 : g > 1 ? 1 : g; }
      pos = d - (f(f(f(this.ld - this.ph) + this.lp) * 4096) | 0) | 0; l = a.hermite(pos >> 12, (pos << 4) & 65535); r = mono ? l : b.hermite(pos >> 12, (pos << 4) & 65535); l = f(l * g); r = f(r * g);
      if (g !== 1) { g = f(1 - g); pos = d - (f(f(-this.ph + this.ts) * 4096) | 0) | 0; var l2 = a.hermite(pos >> 12, (pos << 4) & 65535), r2 = mono ? l2 : b.hermite(pos >> 12, (pos << 4) & 65535); l = f(l + f(l2 * g)); r = f(r + f(r2 * g)); }
      out[o++] = l; out[o++] = r;
    }
  };

  // ---- stmlib/fft/shy_fft.h, 4096 points: real input; output real parts 0..2047, then the imaginary parts
  var N = 4096, PASSES = 12, R2 = f(Math.SQRT1_2), REV = new Uint16Array(1024), PC = new Float32Array(PASSES), PS = new Float32Array(PASSES);
  (function () { function rev8(x) { var y = 0; for (var i = 0; i < 8; i++) { y = y << 1 | x & 1; x >>= 1; } return y; } for (var i = 0; i < N; i += 4) REV[i >> 2] = ((rev8(i & 255) << 8) | rev8(i >> 8)) >> 4; for (var p = 3; p < PASSES; p++) { var a = f(PIF / (1 << p)); PC[p] = Math.cos(a); PS[p] = Math.sin(a); } })();
  function direct(x, y) {   // x is used as working space
    var s = x, d = y, i, j, v, t; for (i = 0; i < N; i += 4) { var r0 = REV[i >> 2], a0 = s[r0], a1 = s[r0 + 2048], a2 = s[r0 + 1024], a3 = s[r0 + 3072], a = f(a0 + a1), b = f(a2 + a3); d[i + 1] = a0 - a1; d[i + 3] = a2 - a3; d[i] = a + b; d[i + 2] = a - b; }
    s = y; d = x; for (i = 0; i < N; i += 8) { d[i] = s[i] + s[i + 4]; d[i + 4] = s[i] - s[i + 4]; d[i + 2] = s[i + 2]; d[i + 6] = s[i + 6]; v = f(f(s[i + 5] - s[i + 7]) * R2); d[i + 1] = s[i + 1] + v; d[i + 3] = s[i + 1] - v; v = f(f(s[i + 5] + s[i + 7]) * R2); d[i + 5] = v + s[i + 3]; d[i + 7] = v - s[i + 3]; }
    for (var pass = 3; pass < PASSES; pass++) {
      t = s; s = d; d = t; var n = 1 << pass, h = n >> 1, re = PC[pass], im = PS[pass];
      for (i = 0; i < N; i += n << 1) {
        var s2 = i + n, si = i + h, sj = si + n; d[i] = s[i] + s[s2]; d[s2] = s[i] - s[s2]; d[i + h] = s[i + h]; d[s2 + h] = s[s2 + h]; var c = re, q = im;
        for (j = 1; j < h; j++) { var u = s[s2 + j], w = s[sj + j]; v = f(f(u * c) - f(w * q)); d[i + j] = s[i + j] + v; d[s2 - j] = s[i + j] - v; v = f(f(u * q) + f(w * c)); d[s2 + j] = v + s[si + j]; d[s2 + n - j] = v - s[si + j]; t = f(f(c * re) - f(q * im)); q = f(f(c * im) + f(q * re)); c = t; }
      }
    }
    if (d !== y) y.set(d);
  }
  function inverse(x, y) {
    var s = x, d = y, i, j; for (var pass = PASSES - 1; pass >= 3; pass--) {
      var n = 1 << pass, h = n >> 1, re = PC[pass], im = PS[pass];
      for (i = 0; i < N; i += n << 1) {
        var si = i + n, d2 = i + n, di = i + h, dj = di + n; d[i] = s[i] + s[si]; d[d2] = s[i] - s[si]; d[i + h] = s[i + h] * 2; d[d2 + h] = s[si + h] * 2; var c = re, q = im;
        for (j = 1; j < h; j++) { var a = s[i + j], b = s[si - j], e = s[si + j], g = s[si + n - j]; d[i + j] = a + b; d[di + j] = e - g; var vr = f(a - b), vi = f(e + g); d[d2 + j] = f(vr * c) + f(vi * q); d[dj + j] = f(vi * c) - f(vr * q); var t = f(f(c * re) - f(q * im)); q = f(f(c * im) + f(q * re)); c = t; }
      }
      if (d === y) { s = y; d = x; } else { s = x; d = y; }
    }
    if (d === y) y.set(s); s = y; d = x;
    for (i = 0; i < N; i += 8) { d[i] = s[i] + s[i + 4]; d[i + 4] = s[i] - s[i + 4]; d[i + 2] = s[i + 2] * 2; d[i + 6] = s[i + 6] * 2; d[i + 1] = s[i + 1] + s[i + 3]; d[i + 3] = s[i + 5] - s[i + 7]; var r = f(s[i + 1] - s[i + 3]), m = f(s[i + 5] + s[i + 7]); d[i + 5] = f(r + m) * R2; d[i + 7] = f(m - r) * R2; }
    s = x; d = y; for (i = 0; i < N; i += 4) { var r0 = REV[i >> 2], b0 = f(s[i] + s[i + 2]), b2 = f(s[i] - s[i + 2]), b1 = f(s[i + 1] * 2), b3 = f(s[i + 3] * 2); d[r0] = b0 + b1; d[r0 + 2048] = b0 - b1; d[r0 + 1024] = b2 + b3; d[r0 + 3072] = b2 - b3; }
  }

  // ---- pvoc/frame_transformation.cc: magnitudes kept in 2 (stereo) to 6 (mono) pages that Position moves through
  var SZ = 2048 - 16, WP = [[10.5882, -14.8824, 5.29412, 0], [-7.3333, 9, -1.79167, .125], [0, 0, 1, 0], [0, .5, .5, 0], [-7.3333, 9.5, -2.416667, .25], [-7.3333, 9.5, -2.416667, .25]].map(function (r) { return new Float32Array(r); });
  function peak(x) { var k = 0; for (var i = 1; i < SZ; i++) if (x[i] > x[k]) k = i; return k; }
  function Frame(rnd) { this.rnd = rnd; this.tx = []; this.num = 0; this.ph = this.dl = null; this.glitch = 0; this.co = new Float32Array(4); }
  Frame.prototype.init = function (mem, at, num) { this.tx = []; for (var i = 0; i < num; i++) this.tx.push(new Float32Array(mem, at + i * SZ * 4, SZ)); var p = at + (num - 1) * SZ * 4; this.ph = new Uint16Array(mem, p, SZ); this.dl = new Uint16Array(mem, p + SZ * 2, SZ); this.num = num - 1; this.glitch = 0; for (i = 0; i < this.num; i++) this.tx[i].fill(0); };
  Frame.prototype.process = function (P, x, y, yu) {
    x[0] = 0; x[2048] = 0; var k = ratio(P.pitch); if (!P.freeze) { this.polar(x); this.store(x, P.position, P.refresh); }
    this.replay(y, P.position); this.warp(y, x, P.warp); this.shift(x, y, k); if (P.gate) this.breakUp(y); this.quantize(y, P.quantization); this.phases(yu, P.randomize, k); this.rect(y, yu); if (!P.gate) this.glitch = this.rnd.sample() & 3; y[0] = 0; y[2048] = 0;
  };
  Frame.prototype.polar = function (x) {
    for (var i = 1; i < SZ; i++) { var re = x[i], im = x[i + 2048], m = f(f(re * re) + f(im * im)), an = 0; if (m === 0) x[i] = 0; else { var ri = rsqrt(m); x[i] = ri * m; var nx = re < 0 || (re === 0 && 1 / re < 0), ny = im < 0 || (im === 0 && 1 / im < 0); re = nx ? -re : re; im = ny ? -im : im; an = im > re ? 16384 - atan_lut[f(f(f(re * ri) * 512) + .5) | 0] : atan_lut[f(f(f(im * ri) * 512) + .5) | 0]; if (nx !== ny) an = -an; if (nx) an += 32768; } an &= 65535; this.dl[i] = an - this.ph[i]; this.ph[i] = an; }
  };
  Frame.prototype.phases = function (yu, r, k) { var ph = this.ph, dl = this.dl, i; for (i = 0; i < SZ; i++) { yu[2048 + i] = ph[i]; ph[i] += f(dl[i] * k) | 0; } r = f(f(r - C05) * f(1.06)); r = r < 0 ? 0 : r > 1 ? 1 : r; r = f(r * r); var am = f(r * 32768) | 0; for (i = 0; i < SZ; i++) yu[2048 + i] += Math.imul(this.rnd.sample(), am) >> 14; };
  Frame.prototype.rect = function (y, yu) { for (var i = 1; i < SZ; i++) { var m = y[i], a = (yu[2048 + i] & 65535) >> 6; y[i] = m * lut_sin[a + 256]; y[2048 + i] = m * lut_sin[a]; } for (i = SZ; i < 2048; i++) y[i] = y[2048 + i] = 0; };
  Frame.prototype.breakUp = function (x) {   // AddGlitch
    var i, r = this.rnd; if (this.glitch === 0) { var held = 0; for (i = 0; i < SZ; i++) { if ((r.sample() & 15) === 0) held = x[i]; x[i] = held; held = f(held * f(1.01)); } }
    else if (this.glitch === 1) { var fa = f(1 + (r.sample() & 7) / 4), s = 0; for (i = 0; i < SZ; i++) { s = f(s + fa); if (s >= SZ) s = 0; x[i] = x[s | 0]; } }
    else if (this.glitch === 2) { x[peak(x)] = 0; x[peak(x)] *= 8; } else for (i = 0; i < SZ; i++) if ((r.sample() & 15) === 0) x[i] *= f(i / 16);
  };
  Frame.prototype.quantize = function (x, am) {
    var i; if (am <= f(.48)) { am = f(am * 2); var dn = f(f(.5 * ratio(f(-108 * f(1 - f(am * am))))) / 4096), up = f(1 / dn); for (i = 0; i < SZ; i++) x[i] = up * (f(dn * x[i]) | 0); }
    else if (am >= f(.52)) { am = f(f(am - f(.52)) * 2); var no = x[peak(x)], iv = f(1 / f(no + f(.0001))); for (i = 1; i < SZ; i++) { var v = f(x[i] * iv), u = f(1 - v), w = f(f(f(f(4 * v) * u) * u) * u); x[i] = f(v + f(f(w - v) * am)) * no; } }
  };
  Frame.prototype.warp = function (s, d, am) {
    var bw = f(1 / SZ), p = 0, co = this.co; am = f(am * 4); var k = am | 0, r = f(am - k), i; for (i = 0; i < 4; i++) co[i] = WP[k][i] + f(f(WP[k + 1][i] - WP[k][i]) * r); var a = co[0], b = co[1], c = co[2], e = co[3];
    for (i = 1; i < SZ; i++) { p = f(p + bw); var w = f(f(e + f(p * f(c + f(p * f(b + f(a * p)))))) * SZ), j = w | 0, u = s[j]; d[i] = u + f(f(s[j + 1] - u) * f(w - j)); }
  };
  Frame.prototype.shift = function (s, d, k) {
    var i, j, x = 1, o = SZ, r; if (k === 1) for (i = 0; i < SZ; i++) d[o + i] = s[i];
    else if (k > 1) { var inc = f(1 / k); for (i = 1; i < SZ; i++) { j = x | 0; d[o + i] = s[j] + f(f(s[j + 1] - s[j]) * f(x - j)); x = f(x + inc); } }
    else { d.fill(0, o, o + SZ); for (i = 1; i < SZ; i++) { j = x | 0; r = f(x - j); d[o + j] = d[o + j] + f(f(1 - r) * s[i]); d[o + j + 1] = d[o + j + 1] + f(r * s[i]); x = f(x + k); } }
    d.copyWithin(0, o, o + SZ);
  };
  Frame.prototype.store = function (x, pos, fb) {
    var fi = f(pos * (this.num - 1)), k = fi | 0, gb = f(fi - k), ga = f(1 - gb), a = this.tx[k], b = this.tx[k + (pos === 1 ? 0 : 1)] || a, i;
    if (fb >= .5) { fb = f(2 * f(fb - .5));
      if (fb < .5) { ga = f(ga * f(1 - fb)); gb = f(gb * f(1 - fb)); for (i = 0; i < SZ; i++) { a[i] = a[i] + f(f(x[i] - a[i]) * ga); b[i] = b[i] + f(f(x[i] - b[i]) * gb); } }
      else { var t = f(f(f(fb - .5) * f(.7)) + .5), gn = f(t - .5); gn = f(f(f(gn * gn) * 2) + .5); var na = f(ga * gn), nb = f(gb * gn), oa = f(1 - f(ga * f(1 - t))), ob = f(1 - f(gb * f(1 - t))); for (i = 0; i < SZ; i++) { a[i] = f(a[i] * oa) + f(x[i] * na); b[i] = f(b[i] * ob) + f(x[i] * nb); } }
    } else { fb = f(fb * 2); fb = f(fb * fb); var th = f(fb * 65535) & 65535; for (i = 0; i < SZ; i++) { var g = (this.rnd.sample() & 65535) <= th ? 1 : 0; a[i] = a[i] + f(f(x[i] - a[i]) * f(ga * g)); b[i] = b[i] + f(f(x[i] - b[i]) * f(gb * g)); } }
  };
  Frame.prototype.replay = function (y, pos) { var fi = f(pos * (this.num - 1)), k = fi | 0, r = f(fi - k), a = this.tx[k], b = this.tx[k + (pos === 1 ? 0 : 1)] || a; for (var i = 0; i < SZ; i++) y[i] = a[i] + f(f(b[i] - a[i]) * r); };

  // ---- pvoc/stft.cc: frames of 4096, a new one every 1024 samples
  var HOP = 1024, BUF = N + HOP, IWS = f(1 / 8192);
  function Stft(fr) { this.fr = fr; }
  Stft.prototype.init = function (a, b, bu32, mem, at) { this.fin = a; this.fout = b; this.finU = bu32; this.an = new Int16Array(mem, at, BUF); this.sy = new Int16Array(mem, at + BUF * 2, BUF); this.bp = 0; this.pp = 2 * HOP % BUF; this.bs = 0; this.an.fill(0); this.sy.fill(0); this.ready = this.did = 0; this.step = 0; this.P = null; };
  Stft.prototype.process = function (P, x, y, o, n) { this.P = P; for (var i = 0; i < n; i++, o += 2) { this.an[this.bp] = clip16(f(x[o] * 32768) | 0); y[o] = this.sy[this.bp] / 16384; if (++this.bp >= BUF) this.bp = 0; if (++this.bs >= HOP) { this.bs = 0; this.ready++; } } };
  // one of the three parts of a frame's work; true while there is more to do
  Stft.prototype.part = function () {
    var i, p = this.pp; if (this.step === 0) { if (this.ready === this.did) return false; for (i = 0; i < N; i++) { this.fin[i] = lut_sine_window[i] * this.an[p]; if (++p >= BUF) p = 0; } direct(this.fin, this.fout); this.step = 1; return true; }
    if (this.step === 1) { this.fr.process(this.P, this.fout, this.fin, this.finU); this.step = 2; return true; }
    inverse(this.fin, this.fout); for (i = 0; i < N; i++) { var x = f(f(this.fout[i] * lut_sine_window[i]) * IWS) | 0; if (i < N - HOP) x += this.sy[p]; this.sy[p] = clip16(x); if (++p >= BUF) p = 0; } this.did++; this.pp = (this.pp + HOP) % BUF; this.step = 0; return false;
  };
  function Vocoder(rnd) { this.st = [new Stft(new Frame(rnd)), new Stft(new Frame(rnd))]; this.ch = 2; this.turn = 0; }
  Vocoder.prototype.init = function (mem, at, size, ch) {
    var next = [at[0], at[1]], end = [at[0] + size[0], at[1] + size[1]], a, b, i, num = 7, S = this.st, sa = []; function take(k, bytes) { var x = next[k]; next[k] += bytes; return x; }
    a = take(0, N * 4); var kb = ch - 1; b = take(kb, N * 4); var fa = new Float32Array(mem[0], a, N), fu = new Uint32Array(mem[0], a, N), fb = new Float32Array(mem[kb], b, N); this.ch = ch; this.turn = 0;
    for (i = 0; i < ch; i++) { sa[i] = take(i, BUF * 0 + (N + (N >> 1)) * 4); num = Math.min(Math.floor((end[i] - next[i]) / (4 * SZ)), num); S[i].init(fa, fb, fu, mem[i], sa[i]); } for (i = 0; i < ch; i++) S[i].fr.init(mem[i], take(i, num * SZ * 4), num);
  };
  Vocoder.prototype.process = function (P, x, y, n) { for (var i = 0; i < this.ch; i++) this.st[i].process(P, x, y, i, n); };
  Vocoder.prototype.buffer = function (spread) { if (!spread) { for (var i = 0; i < this.ch; i++) { var s = this.st[i]; while (s.part()); } return; } if (!this.st[this.turn].part()) this.turn = (this.turn + 1) % this.ch; };

  // ---- fx/diffuser.h, fx/pitch_shifter.h, fx/reverb.h (the delay lines of fx_engine.h follow one another in one ring, one sample apart)
  function bases(l) { var b = [0]; for (var i = 1; i < l.length; i++) b[i] = b[i - 1] + l[i - 1] + 1; return b; }
  var DL = [126, 180, 269, 444, 151, 205, 245, 405], DB = bases(DL), KAP = f(.625);
  function Diffuser() { this.b = null; this.w = 0; }
  Diffuser.prototype.init = function (mem, at) { this.b = new Float32Array(mem, at, 2048); this.b.fill(0); this.w = 0; };
  Diffuser.prototype.run = function (x, n, am) { var b = this.b, w = this.w, o = 0; while (n--) { w = w ? w - 1 : 2047; for (var c = 0; c < 2; c++, o++) { var y = x[o]; for (var k = c * 4; k < c * 4 + 4; k++) { var at = w + DB[k], r = b[(at + DL[k] - 1) & 2047]; y = f(y + f(r * KAP)); b[at & 2047] = y; y = f(f(y * -KAP) + r); } x[o] = x[o] + f(am * f(y - x[o])); } } this.w = w; };
  function Shifter() { this.b = null; this.w = 0; this.ph = 0; this.size = 0; }
  Shifter.prototype.init = function (mem, at) { this.b = new Int16Array(mem, at, 4096); this.clear(); this.ph = 0; this.size = 2047; };
  Shifter.prototype.clear = function () { if (this.b) this.b.fill(0); this.w = 0; };
  Shifter.prototype.run = function (x, n, k, size) {
    this.size = f(this.size + f(C05 * f(f(128 + f(f(f(1919 * size) * size) * size)) - this.size))); var b = this.b, w = this.w, z = this.size, p = this.ph, inc = f(f(1 - k) / z);
    for (var o = 0; o < 2 * n; o += 2) {
      w = w ? w - 1 : 4095; p = f(p + inc); if (p >= 1) p = f(p - 1); if (p <= 0) p = f(p + 1); var tri = f(2 * (p >= .5 ? f(1 - p) : p)), tr2 = f(1 - tri), q = f(p * z), h = f(q + f(z * .5)); if (h >= z) h = f(h - z); var qi = q | 0, qf = f(q - qi), hi = h | 0, hf = f(h - hi);
      for (var c = 0; c < 2; c++) { var e = w + c * 2048; b[e & 4095] = clip16(f(x[o + c] * 32768) | 0); var a1 = f(b[(e + qi) & 4095] / 32768), a2 = f(b[(e + qi + 1) & 4095] / 32768), y = f(f(a1 + f(f(a2 - a1) * qf)) * tri); a1 = f(b[(e + hi) & 4095] / 32768); a2 = f(b[(e + hi + 1) & 4095] / 32768); x[o + c] = f(y + f(f(a1 + f(f(a2 - a1) * hf)) * tr2)); }
    }
    this.w = w; this.ph = p;
  };
  function Lfo(fr) { fr = f(f(fr) * 32); var s = 16; fr = f(fr - .25); if (fr < 0) fr = -fr; else if (fr > .5) fr = f(fr - .5); else s = -16; this.k = f(f(s * fr) * f(1 - f(2 * fr))); this.a = f(this.k * .25); this.y1 = this.a; this.y0 = .5; }   // cosine_oscillator.h
  Lfo.prototype.next = function () { var t = this.y0; this.y0 = f(f(this.k * this.y0) - this.y1); this.y1 = t; };
  var RL = [113, 162, 241, 399, 1653, 2038, 3411, 1913, 1663, 4782], RB = bases(RL), Q = 1 / 4096;
  function Reverb() { this.b = null; this.w = 0; this.l1 = this.l2 = 0; }
  Reverb.prototype.init = function (mem, at) { this.b = new Int16Array(mem, at, 16384); this.b.fill(0); this.w = 0; this.o1 = new Lfo(f(f(.5) / 32000)); this.o2 = new Lfo(f(f(.3) / 32000)); };
  // 12-bit sound in 16-bit words, on a scale that leaves 8 times full level: Griesinger's layout, as in Dattorro's paper
  function c12(x) { x = f(x * 4096) | 0; return x < -32768 ? -32768 : x > 32767 ? 32767 : x; }
  Reverb.prototype.run = function (x, n, amount, gain, krt, kap, klp) {
    var b = this.b, w = this.w, M = 16383, l1 = this.l1, l2 = this.l2, a, r, k, i, j, t, p, q, nk = -kap;
    for (var o = 0; o < 2 * n; o += 2) {
      w = w ? w - 1 : M; if ((w & 31) === 0) { this.o1.next(); this.o2.next(); } var v1 = f(this.o1.y1 + .5), v2 = f(this.o2.y1 + .5);
      t = f(10 + f(60 * v1)); i = t | 0; p = f(b[(w + i) & M] * Q); q = f(b[(w + i + 1) & M] * Q); b[(w + 100) & M] = c12(f(p + f(f(q - p) * f(t - i))));
      a = f(f(x[o] + x[o + 1]) * gain); for (k = 0; k < 4; k++) { j = w + RB[k]; r = f(b[(j + RL[k] - 1) & M] * Q); a = f(a + f(r * kap)); b[j & M] = c12(a); a = f(f(a * nk) + r); } var ap = a;
      j = w + RB[9]; t = f(4680 + f(100 * v2)); i = t | 0; p = f(b[(j + i) & M] * Q); q = f(b[(j + i + 1) & M] * Q); a = f(ap + f(f(p + f(f(q - p) * f(t - i))) * krt)); l1 = f(l1 + f(klp * f(a - l1))); a = l1;
      j = w + RB[4]; r = f(b[(j + 1652) & M] * Q); a = f(a + f(r * nk)); b[j & M] = c12(a); a = f(f(a * kap) + r); j = w + RB[5]; r = f(b[(j + 2037) & M] * Q); a = f(a + f(r * kap)); b[j & M] = c12(a); a = f(f(a * nk) + r); b[(w + RB[6]) & M] = c12(a); a = f(a * 2); x[o] = x[o] + f(f(a - x[o]) * amount);
      r = f(b[(w + RB[6] + 3410) & M] * Q); a = f(ap + f(r * krt)); l2 = f(l2 + f(klp * f(a - l2))); a = l2;
      j = w + RB[7]; r = f(b[(j + 1912) & M] * Q); a = f(a + f(r * kap)); b[j & M] = c12(a); a = f(f(a * nk) + r); j = w + RB[8]; r = f(b[(j + 1662) & M] * Q); a = f(a + f(r * nk)); b[j & M] = c12(a); a = f(f(a * kap) + r); b[(w + RB[9]) & M] = c12(a); a = f(a * 2); x[o + 1] = x[o + 1] + f(f(a - x[o + 1]) * amount);
    }
    this.w = w; this.l1 = l1; this.l2 = l2;
  };

  // ---- sample_rate_converter.h: 32 to 16 kHz and back, 45 coefficients
  function Src() { this.h = new Float32Array(180); this.p = 44; }
  Src.prototype.down = function (x, y, n) { var h = this.h, p = this.p, c = src_filter_1x_2_45, o = 0; for (var i = 0; i < n * 2;) { for (var k = 0; k < 2; k++) { h[2 * p] = h[2 * p + 90] = x[i++]; h[2 * p + 1] = h[2 * p + 91] = x[i++]; if (--p < 0) p += 45; } var l = 0, r = 0, q = 2 * (p + 1); for (var j = 0; j < 45; j++) { l = f(l + f(h[q++] * c[j])); r = f(r + f(h[q++] * c[j])); } y[o++] = l; y[o++] = r; } this.p = p; };
  Src.prototype.up = function (x, y, n) { var h = this.h, p = this.p, c = src_filter_1x_2_45, o = 0; for (var i = 0; i < n * 2;) { h[2 * p] = h[2 * p + 90] = x[i++]; h[2 * p + 1] = h[2 * p + 91] = x[i++]; if (--p < 0) p += 45; for (var k = 0; k < 2; k++) { var l = 0, r = 0, q = 2 * (p + 1); for (var j = k; j < 45; j += 2) { l = f(l + f(h[q++] * c[j])); r = f(r + f(h[q++] * c[j])); } y[o++] = l * 2; y[o++] = r * 2; } } this.p = p; };

  // ---- granular_processor.cc
  var LARGE = 118784, SMALL = 65536 - 128;
  function Processor() {
    this.random = new Random(); this.mem = [new ArrayBuffer(LARGE), new ArrayBuffer(SMALL)]; this.P = { position: 0, size: 0, pitch: 0, density: 0, texture: 0, dry_wet: 0, stereo_spread: 0, feedback: 0, reverb: 0, freeze: false, trigger: false, gate: false, overlap: 0, shape: 0, deterministic: false, quantization: 0, refresh: 0, randomize: 0, warp: 0 };
    this.mode = 0; this.was = 4; this.ch = 2; this.lo = false; this.reset = true; this.silence = false; this.dw = 0; this.fl = 0; this.dryOn = true; this.spread_ = false;
    this.corr = new Correlator(); this.player = new GranularPlayer(this.random); this.ws = new Wsola(); this.looper = new Looper(); this.voc = new Vocoder(this.random); this.diff = new Diffuser(); this.rev = new Reverb(); this.shift = new Shifter();
    this.fb = [new Svf(), new Svf()]; this.hp = [new Svf(), new Svf()]; this.lp = [new Svf(), new Svf()]; this.b8 = [new AudioBuffer(), new AudioBuffer()]; this.b16 = [new AudioBuffer(), new AudioBuffer()]; this.tails = [new Int16Array(256), new Int16Array(256)];
    this.x = new Float32Array(64); this.xd = new Float32Array(32); this.yd = new Float32Array(32); this.y = new Float32Array(64); this.fbk = new Float32Array(64); this.dn = new Src(); this.up = new Src(); this.size = [0, 0]; this.at = [0, 0]; this.onReset = null;
  }
  Processor.prototype.setQuality = function (q) { var ch = q & 1 ? 1 : 2, lo = q >> 1 ? true : false; if (ch !== this.ch || lo !== this.lo) this.reset = true; this.ch = ch; this.lo = lo; };
  Processor.prototype.quality = function () { return (this.ch === 1 ? 1 : 0) | (this.lo ? 2 : 0); };
  Processor.prototype.bufs = function () { return this.lo ? this.b8 : this.b16; };
  Processor.prototype.granular = function (x, y, n) {
    var P = this.P, B = this.bufs(), i; if (this.mode !== 3) for (i = 0; i < this.ch; i++) B[i].writeFade(x, i, n, !P.freeze);
    if (this.mode === 0) { P.deterministic = P.density < .5; P.overlap = P.density >= f(.53) ? f(f(P.density - f(.53)) * f(2.12)) : P.density <= f(.47) ? f(f(f(.47) - P.density) * f(2.12)) : 0; P.shape = P.texture < .75 ? f(P.texture * f(1.333)) : 1; this.player.play(B, P, y, n); }
    else if (this.mode === 1) this.ws.play(B, P, y, n); else if (this.mode === 2) this.looper.play(B, P, y, n);
    else { P.quantization = P.texture; P.refresh = f(C01 + f(f(.99) * P.density)); var w = f(P.size - .5); P.warp = f(f(f(f(4 * w) * w) * w) + .5); var r = f(P.density - .5); r = f(r * f(r * f(4.2))); r = f(r - C05); P.randomize = r < 0 ? 0 : r > 1 ? 1 : r; this.voc.process(P, x, y, n); if (this.ch === 1) for (i = 0; i < n; i++) y[2 * i + 1] = y[2 * i]; }
  };
  // inp, out: Int16Array of n frames, left and right in turn; n = 32
  Processor.prototype.process = function (inp, out, n) {
    var i, x = this.x, y = this.y, P = this.P, fbk = this.fbk; if (this.silence || this.reset || this.was !== this.mode) { out.fill(0); return; }
    for (i = 0; i < 2 * n; i++) x[i] = inp[i] / 32768; if (this.ch === 1) for (i = 0; i < 2 * n; i += 2) x[i] = x[i + 1] = f(x[i] + x[i + 1]) * .5;
    this.fl = f(this.fl + f(f(.0005) * f((P.freeze ? 1 : 0) - this.fl))); var fb = P.feedback, sr = this.lo ? 16000 : 32000; this.fb[0].set(f(f(20 + f(f(100 * fb) * fb)) / sr), 1); this.fb[1].copy(this.fb[0]); this.fb[0].run(fbk, 0, n, true); this.fb[1].run(fbk, 1, n, true);
    var g = f(fb * f(1 - this.fl)), g2 = f(g * C14); for (i = 0; i < 2 * n; i++) x[i] = x[i] + f(g * f(softLimit(f(f(g2 * fbk[i]) + x[i])) - x[i]));
    if (this.lo) { this.dn.down(x, this.xd, n); this.granular(this.xd, this.yd, n >> 1); this.up.up(this.yd, y, n >> 1); } else this.granular(x, y, n);
    if (this.mode !== 3) { var tx = P.texture; this.diff.run(y, n, this.mode === 0 ? tx > .75 ? f(f(tx - .75) * 4) : 0 : P.density); }
    if (this.mode === 2 && (!P.freeze || this.looper.sync)) this.shift.run(y, n, ratio(P.pitch), P.size);
    if (this.mode === 2 || this.mode === 1) {
      var c = P.texture, lc = f(.5 * ratio(f((c < .5 ? f(c - .5) : 0) * 216))), hc = f(.25 * ratio(f((c < .5 ? -.5 : f(c - 1)) * 216))); lc = lc < 0 ? 0 : lc > C499 ? C499 : lc; hc = hc < 0 ? 0 : hc > C499 ? C499 : hc;
      this.lp[0].set(lc, f(1 + f(f(3 * f(1 - fb)) * f(.5 - lc)))); this.lp[0].run(y, 0, n, false); this.lp[1].copy(this.lp[0]); this.lp[1].run(y, 1, n, false); this.hp[0].set(hc, 1); this.hp[0].run(y, 0, n, true); this.hp[1].copy(this.hp[0]); this.hp[1].run(y, 1, n, true);
    }
    fbk.set(y); var ra = f(P.reverb * C95); ra = f(ra + f(f(fb * f(2 - fb)) * this.fl)); ra = ra < 0 ? 0 : ra > 1 ? 1 : ra; this.rev.run(y, n, f(ra * C54), C02, f(C35 + f(C63 * ra)), f(.7), f(C6 + f(C37 * fb)));
    var d = this.dw, inc = f(f(P.dry_wet - d) / n), dry = this.dryOn; for (i = 0; i < 2 * n; i += 2) { d = f(d + inc); var fi = interpolate(lut_xfade_in, d, 16), fo = dry ? interpolate(lut_xfade_out, d, 16) : 0; out[i] = softConvert(f(f(f(inp[i] / 32768) * fo) + f(f(y[i] * C12) * fi))); out[i + 1] = softConvert(f(f(f(inp[i + 1] / 32768) * fo) + f(f(y[i + 1] * C12) * fi))); } this.dw = d;
  };
  Processor.prototype.prepare = function () {
    var changed = this.was !== this.mode, benign = this.was !== 3 && this.mode !== 3 && this.was !== 4, i;
    if (!this.reset && changed && benign) { for (i = 0; i < 2; i++) [this.fb, this.lp, this.hp].forEach(function (q) { q[i].a = q[i].b = 0; }); this.shift.clear(); this.was = this.mode; }
    if (this.reset || (changed && !benign)) {
      this.P.freeze = false; var ws, m = this.mem; if (this.ch === 1) { this.size = [LARGE, 0]; ws = [m[1], 0]; } else { this.size = [SMALL, SMALL]; ws = [m[0], SMALL]; }
      this.diff.init(ws[0], ws[1]); this.rev.init(ws[0], ws[1] + 8192); var co = ws[1] + 8192 + 32768; this.corr.init(new Int32Array(ws[0], co, 130), new Int32Array(ws[0], co + 520, 260)); this.shift.init(ws[0], co);
      if (this.mode === 3) this.voc.init([m[0], m[1]], [0, 0], this.size, this.ch);
      else { for (i = 0; i < this.ch; i++) this.bufs()[i].init(m[i], 0, this.lo ? this.size[i] : this.size[i] >> 1, this.lo, this.tails[i]); this.player.init(this.ch, ((this.ch === 1 ? 40 : 32) * (this.lo ? 23 : 16)) >> 4); this.ws.init(this.corr, this.ch); this.looper.init(this.ch); }
      this.reset = false; this.was = this.mode; if (this.onReset) this.onReset();
    }
    if (this.mode === 3) this.voc.buffer(this.spread_); else if (this.mode === 1) { this.ws.load(this.bufs()); this.corr.some(); }
  };
  // the sound memories: the whole recording and where it was up to (GetPersistentData, LoadPersistentData)
  Processor.prototype.save = function () { var B = this.bufs(), d = []; for (var i = 0; i < this.ch; i++) d.push(new Uint8Array(this.mem[i].slice(0, this.size[this.ch - 1]))); return { head: [B[0].head, B[1].head], quality: this.quality(), spectral: this.mode === 3, data: d }; };
  Processor.prototype.load = function (s) { if ((this.mode === 3) !== s.spectral) this.mode = s.spectral ? 3 : 0; this.setQuality(s.quality); this.prepare(); for (var i = 0; i < this.ch; i++) new Uint8Array(this.mem[i]).set(s.data[i]); var B = this.bufs(); B[0].resync(s.head[0]); B[1].resync(s.head[1]); this.P.freeze = true; };

  // ---- ours: a windowed-sinc resampler for the way from the browser's rate to 32 kHz and back (Kaiser window, about 80 dB)
  // push(l, r) one sample in; ready() / pull() leaves the next sample out in .l .r
  var RT = 512, RH = 24;
  function i0(x) { var s = 1, t = 1; for (var k = 1; k < 40; k++) { t *= x / (2 * k) * (x / (2 * k)); s += t; } return s; }
  function Resampler(from, to) {
    this.step = from / to; this.cut = Math.min(1, to / from) * .94; var half = this.half = Math.ceil(RH / this.cut), n = this.n = half * 2, T = this.t = new Float32Array((RT + 1) * n);
    for (var p = 0; p <= RT; p++) { var sum = 0, j; for (j = 0; j < n; j++) { var x = j - half + 1 - p / RT, u = x / half, s = x === 0 ? 1 : Math.sin(PI * x * this.cut) / (PI * x * this.cut); T[p * n + j] = Math.abs(u) >= 1 ? 0 : s * i0(8 * Math.sqrt(1 - u * u)); sum += T[p * n + j]; } for (j = 0; j < n; j++) T[p * n + j] /= sum; }
    this.L = new Float32Array(4096); this.R = new Float32Array(4096); this.w = 0; this.p = half; this.l = this.r = 0;
  }
  Resampler.prototype.push = function (l, r) { this.L[this.w & 4095] = l; this.R[this.w & 4095] = r; this.w++; if (this.w > 1e9) { this.w -= 4096 * 2e5; this.p -= 4096 * 2e5; } };
  Resampler.prototype.ready = function () { return Math.floor(this.p) + this.half < this.w; };
  Resampler.prototype.pull = function () { var i = Math.floor(this.p), q = (this.p - i) * RT, a = Math.floor(q), g = q - a, n = this.n, o = a * n, l = 0, r = 0, s = i - this.half + 1, T = this.t; for (var j = 0; j < n; j++) { var c = T[o + j]; c += (T[o + n + j] - c) * g; var k = (s + j) & 4095; l += this.L[k] * c; r += this.R[k] * c; } this.l = l; this.r = r; this.p += this.step; };

  var SECS = [[1.02, "1 s"], [1.86, "1.9 s"], [4.09, "4.1 s"], [7.42, "7.4 s"]];
  function semi(v) { var s = interpolate(lut_quantized_pitch, f(v), 1024); return s; }
  function words(s) { var a = Math.abs(s); return a < .05 ? "0" : (s > 0 ? "+" : "−") + (Math.abs(a - Math.round(a)) < .05 ? Math.round(a) : a.toFixed(1)); }
  F.define({ id: "grains", name: "Grain Processor", group: "pedal", about: "Records what you play, over and over, into a short memory, and plays it back in pieces: grains, stretched time, a loop, or frozen spectrum.",
    ins: [{ id: "L", name: "Left" }, { id: "R", name: "Right", normal: "L" }, { id: "trig", name: "Trigger", type: "cv", kind: "gate" }, { id: "hold", name: "Freeze", type: "cv", kind: "gate" }, { id: "note", name: "Pitch", type: "cv", kind: "pitch" }], outs: [{ id: "L", name: "Left" }, { id: "R", name: "Right" }],
    buttons: ["freeze", "trigger", "save", "recall"],
    params: [{ id: "mode", name: "Mode", opts: ["Grains", "Stretch", "Delay and loop", "Spectrum"], redraw: true }, { id: "quality", name: "Memory", opts: ["1 s, stereo, clear", "2 s, mono, clear", "4 s, stereo, rough", "7 s, mono, rough"], ui: "select" },
      { id: "position", name: "Position", def: .2 }, { id: "size", name: "Size", def: .55 }, { id: "pitch", name: "Pitch", def: .5, fmt: function (v) { return words(semi(v)); } }, { id: "density", name: "Density", def: .75 }, { id: "texture", name: "Texture", def: .6 },
      { id: "mix", name: "Mix", def: .5 }, { id: "spread", name: "Spread", def: .5 }, { id: "feedback", name: "Feedback", def: .15 }, { id: "reverb", name: "Reverb", def: .3 }, { id: "transpose", name: "Transpose", min: -24, max: 24, step: 1, def: 0, fmt: function (v) { return words(v); } },
      { id: "gain", name: "Input level", min: -18, max: 6, step: .5, def: 0, fmt: function (v) { return (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(1) + " dB"; } }, { id: "slot", name: "Sound store", opts: ["1", "2", "3", "4"], ui: "radio" }, { id: "dry", name: "Dry sound", opts: ["On", "Off"] }],
    create: function (sr, env) {
      var G = new Processor(), P = G.P, inR = new Resampler(sr, 32000), outR = new Resampler(32000, sr), ib = new Int16Array(64), ob = new Int16Array(64), k = 0, i, B = 128, trig = false, gate = false, trigWas = false, holdWas = false, slots = [null, null, null, null], pend = null, slot = 0, tick = 0, note = 0, S = null, K = ["position", "size", "pitch", "density", "texture", "mix", "spread", "feedback", "reverb"], CO = [.05, .01, .01, .01, .01, .05, .05, .05, .05], W = 120, wave = new Float32Array(W), fresh = false, back = 0;
      G.spread_ = true; G.onReset = function () { wave.fill(0); }; for (i = 0; i < 200; i++) outR.push(0, 0); outR.p = 200 - 90;   // enough in hand for a block of 32 and both filters: about 3 ms in all
      function state() {
        var B0 = G.bufs()[0], sp = null, gr = []; if (G.mode === 3) { sp = []; var T = G.voc.st[0].fr.tx, n = G.voc.st[0].fr.num, pos = P.position * (n - 1), a = T[Math.floor(pos)], b = T[Math.min(n - 1, Math.floor(pos) + 1)] || a, r = pos % 1; if (a) for (var j = 0; j < 64; j++) { var lo = Math.floor(8 * Math.pow(2, j / 8)), hi = Math.max(lo + 1, Math.min(2032, Math.floor(8 * Math.pow(2, (j + 1) / 8)))), m = 0; for (var q = lo; q < hi; q++) m = Math.max(m, a[q] + (b[q] - a[q]) * r); sp.push(+m.toPrecision(3)); } }
        else { var z = B0.size, add = function (first, len) { gr.push(+((((first % z) + z) % z) / z).toFixed(4), +(len / z).toFixed(4)); }; if (G.mode === 0) G.player.g.forEach(function (g) { if (g.on) add(g.first + (g.ph >> 16), (g.width * g.inc - g.ph) / 65536); }); else if (G.mode === 1) G.ws.w.forEach(function (w) { if (!w.done) add(w.first + (w.ph >> 16), G.ws.size * w.inc / 65536 / 4); }); else if (P.freeze) add(B0.head - G.looper.ld - G.looper.lp + G.looper.ph, 64); else add(B0.head - G.looper.cd, 64); }
        env.post({ back: back, mode: G.mode, quality: G.quality(), frozen: P.freeze, held: gate, pos: B0.size ? B0.head / B0.size : 0, secs: SECS[G.quality()][0], wave: G.mode === 3 ? null : Array.from(wave, function (v) { return +v.toFixed(3); }), grains: gr, spec: sp, stored: slots.map(function (s) { return !!s; }), semis: P.pitch, sync: G.mode === 2 && G.looper.sync });
      }
      function block() {
        for (var j = 0; j < 9; j++) S[j] += CO[j] * (T9[j] - S[j]); P.position = f(S[0]); P.size = f(S[1]); P.density = f(S[3]); P.texture = f(S[4]); P.dry_wet = f(Math.max(0, Math.min(1, S[5] * 1.05 - .025))); P.stereo_spread = f(S[6]); P.feedback = f(S[7]); P.reverb = f(S[8]);
        note = Math.abs(T9[9] - note) > .5 ? T9[9] : note + .2 * (T9[9] - note); P.pitch = f(Math.max(-48, Math.min(48, semi(S[2]) + note))); P.trigger = trig; P.gate = gate; trig = false; G.process(ib, ob, 32);
        if (pend) { G.load(pend); pend = null; back++; } G.prepare();
        var b = G.bufs()[0]; if (G.mode !== 3 && !P.freeze && b.size) { var at = Math.min(W - 1, Math.floor(b.head / b.size * W)), m = 0; for (j = 0; j < 64; j += 4) m = Math.max(m, Math.abs(ib[j])); if (at !== wave.at) { wave.at = at; wave[at] = 0; } wave[at] = Math.max(wave[at], m / 32768); }
        for (j = 0; j < 64; j += 2) outR.push(ob[j] / 11585, ob[j + 1] / 11585);   // ours: with Mix down your own sound keeps its level (the module's converter gets it at .35)
      }
      var T9 = new Float64Array(10), lastM = -1, lastQ = -1;
      return { process: function (I, O, Q, n) {
        // mode and quality are passed on only when they change: a store brings its own
        for (var j = 0; j < 9; j++) T9[j] = Q[K[j]]; if (!S) S = Float64Array.from(T9); if (Q.mode !== lastM) { lastM = Q.mode; G.mode = Math.round(lastM); } if (Q.quality !== lastQ) { lastQ = Q.quality; G.setQuality(Math.round(lastQ)); } G.dryOn = Q.dry < .5; slot = Math.round(Q.slot); T9[9] = Q.transpose + I.note[0] * 12; if (!fresh) { fresh = true; note = T9[9]; G.prepare(); }
        var tg = I.trig[n >> 1] > .5, lv = Math.pow(10, Q.gain / 20) * 32768, hd = I.hold[n >> 1] > .5; if (tg && !trigWas) trig = true; if (tg !== trigWas) gate = tg; trigWas = tg; if (hd !== holdWas) P.freeze = hd; holdWas = hd;
        for (var s = 0; s < n; s++) {
          var l = I.L[s], r = I.R[s]; inR.push(l === l ? l : 0, r === r ? r : 0);
          while (inR.ready()) { inR.pull(); ib[k++] = clip16(Math.round(inR.l * lv)); ib[k++] = clip16(Math.round(inR.r * lv)); if (k === 64) { k = 0; block(); } }
          if (outR.ready()) { outR.pull(); O.L[s] = outR.l; O.R[s] = outR.r; } else O.L[s] = O.R[s] = 0;
        }
        tick += n; if (tick > sr / 15) { tick = 0; state(); }
      }, message: function (m) {
        if (m.do === "freeze") P.freeze = !P.freeze; else if (m.do === "trigger") { if (m.up) gate = false; else { trig = true; gate = true; } } else if (m.do === "save") { G.mode === G.was && !G.reset && (slots[slot] = G.save()); } else if (m.do === "recall") { if (slots[slot]) { pend = slots[slot]; } } else if (m.do === "stop") { P.freeze = false; gate = false; }
      } };
    } });
  var E = globalThis.FxClouds = { GranularProcessor: Processor, Random: Random, Resampler: Resampler, semi: semi, words: words };
  if (typeof module === "object" && module.exports) module.exports = E;
})();
