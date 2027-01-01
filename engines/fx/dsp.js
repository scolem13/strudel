// dsp.js: sound-processing parts shared by the pedal modules (mods-*.js). No window, no document: runs in the page, the worklet and node.
// Load after core.js and before any mods file. Everything is made once in create(); the run functions allocate nothing.
//   Line(sr, secs)  stereo tape that only moves on: .put(l, r) .rd(buf, pos) linear .hr(buf, pos) four-point; positions are absolute, .w = now
//   Grains(line, n) a pool of windowed pieces: .add(pos, speed, speedAtEnd, len, level, pan, edge, wait) .run() -> .a .b  .cut()
//   Clock()         the beat, sample by sample    Attack(sr) .run(x) true at a note's start    Follow(sr, up, down) level of a sound
//   Rnd(seed)       0..1, repeatable              Mixer(sr) wet low-pass, dry against wet (P.tone, P.mix, P.dry)
//   Smooth(sr, secs) .to(v) .run()                Svf(sr) .set(hz, q) .run(x) -> .lp .bp .hp (stays stable when swept)
//   VarClock(sr)    runs an inner effect at another sample rate, so its times, pitch and grit all move together (a clocked delay chip)
//   Stretch(sr, read) plays read(pos) at one speed and another pitch (WSOLA: each piece is lined up with the last before it is joined)
//   Shift(sr, ms)   two-window pitch shifter       Stft(n, over, fn) frames of spectrum: fn(re, im) changes them; .run(x)
//   Freeze(sr, n)   holds one instant for ever, from its spectrum with moving phases: .catch(line, ch, pos), .run()
//   Wow(sr, seed)   the speed error of a tape: .run(wow 0..1, flutter 0..1) in samples   crush(x, bits)   sat(x, drive)
(function () {
  "use strict";
  if (globalThis.FxDsp) return;
  var HP = Math.PI / 2, TAU = Math.PI * 2;
  // ten seconds or more of stereo sound; positions are absolute (they only grow), wrapped when read
  function Line(sr, secs) { var N = 1; while (N < sr * (secs || 10)) N *= 2; this.N = N; this.M = N - 1; this.L = new Float32Array(N); this.R = new Float32Array(N); this.w = 0; }
  Line.prototype.rd = function (b, p) { var i = Math.floor(p), f = p - i, M = this.M, a = b[i & M]; return a + (b[(i + 1) & M] - a) * f; };
  Line.prototype.put = function (l, r) { var i = this.w & this.M; this.L[i] = l; this.R[i] = r; this.w++; };
  // a pool of grains; edge = the share of the length that fades at each end (.5 = one smooth hill)
  function Grains(line, n) { this.l = line; this.g = []; for (var i = 0; i < n; i++) this.g.push({ on: false, p: 0, k: 1, k2: 1, len: 1, i: 0, gl: 0, gr: 0, e: .5, wait: 0 }); this.a = this.b = 0; this.count = 0; }
  // from position p, speed k (sliding to k2; negative = backwards), len samples, level, pan 0..1, wait samples first
  Grains.prototype.add = function (p, k, k2, len, lev, pan, e, wait) {
    for (var j = 0; j < this.g.length; j++) { var g = this.g[j]; if (g.on) continue;
      // a grain faster than the tape must start far enough back not to run past the present
      var w = this.l.w + (wait || 0), over = p + Math.max(0, len * Math.max(k, (k + k2) / 2)) - (w + len) + 4; if (over > 0) p -= over; if (w - p > this.l.N - len * 2 - 8) return false;
      g.on = true; g.p = p; g.k = k; g.k2 = k2; g.len = Math.max(64, Math.floor(len)); g.i = 0; g.gl = lev * Math.cos(pan * HP) * 1.414; g.gr = lev * Math.sin(pan * HP) * 1.414; g.e = Math.max(1, Math.min(.5, e) * g.len); g.wait = wait || 0; return true; }
    return false;
  };
  Grains.prototype.run = function () {
    var a = 0, b = 0, c = 0, l = this.l;
    for (var j = 0; j < this.g.length; j++) { var g = this.g[j]; if (!g.on) continue; if (g.wait > 0) { g.wait--; continue; } c++;
      var d = Math.min(g.i + .5, g.len - g.i - .5) / g.e, u = d >= 1 ? 1 : Math.sin(d * HP); u *= u; a += l.rd(l.L, g.p) * u * g.gl; b += l.rd(l.R, g.p) * u * g.gr; g.p += g.k + (g.k2 - g.k) * g.i / g.len; if (++g.i >= g.len) g.on = false; }
    this.a = a; this.b = b; this.count = c;
  };
  Grains.prototype.cut = function () { for (var j = 0; j < this.g.length; j++) { var g = this.g[j]; if (g.on && g.wait > 0) g.on = false; else if (g.on && g.len - g.i > 240) { g.len = g.i + 240; g.e = Math.min(g.e, 240); } } };
  // the beat, sample by sample; tick(div) once at each multiple of div beats
  function Clock() { this.b = 0; this.db = 0; this.last = null; this.own = 0; this.d = 0; }
  Clock.prototype.block = function (T) { this.db = T.bpm / 60 / T.sr; if (T.playing) this.b = T.beat; };
  Clock.prototype.tick = function (div) { this.b += this.db; if (div !== this.d) { this.d = div; this.last = null; } var i = Math.floor(this.b / div + 1e-9), l = this.last; if (l !== null && (i === l || i === l - 1)) return false; this.last = i; return true; };
  // a note's attack: the quick level jumps over the slow one
  function Attack(sr) { this.q = this.s = 0; this.a = 1 - Math.exp(-1 / (.003 * sr)); this.c = 1 - Math.exp(-1 / (.08 * sr)); this.h = 0; this.hold = Math.round(.09 * sr); }
  Attack.prototype.run = function (x) { x = Math.abs(x); this.q += (x - this.q) * this.a; this.s += (x - this.s) * this.c; if (this.h > 0) { this.h--; return false; } if (this.q > this.s * 1.8 + .004) { this.h = this.hold; return true; } return false; };
  function Rnd(s) { var x = s | 0 || 1; return function () { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return (x >>> 0) / 4294967296; }; }
  // the wet sound's low-pass, and dry against wet (equal power), smoothed
  function Mixer(sr) { this.l = this.r = this.l2 = this.r2 = 0; this.d = null; this.w = 0; this.sr = sr; }
  Mixer.prototype.block = function (P) { this.c = 1 - Math.exp(-2 * Math.PI * Math.min(P.tone, this.sr * .45) / this.sr); this.td = P.dry > .5 ? 0 : Math.cos(P.mix * HP); this.tw = Math.sin(P.mix * HP); if (this.d === null) { this.d = this.td; this.w = this.tw; } };
  Mixer.prototype.tone = function (a, b) { this.l += (a - this.l) * this.c; this.l2 += (this.l - this.l2) * this.c; this.r += (b - this.r) * this.c; this.r2 += (this.r - this.r2) * this.c; };
  Mixer.prototype.out = function (I, O, s, duck) { this.d += (this.td - this.d) * .002; this.w += (this.tw - this.w) * .002; var d = this.d * (duck == null ? 1 : duck); O.L[s] = I.L[s] * d + this.l2 * this.w; O.R[s] = I.R[s] * d + this.r2 * this.w; };
  // ---- parts added for the other pedals
  // four-point interpolation (Hermite): less dull than linear when a tape runs off speed
  function herm(a, b, c, d, f) { var u = (c - a) * .5, v = b - c, w = u + v, x = w + v + (d - b) * .5, y = w + x; return (((x * f) - y) * f + u) * f + b; }
  Line.prototype.hr = function (b, p) { var i = Math.floor(p), M = this.M; return herm(b[(i - 1) & M], b[i & M], b[(i + 1) & M], b[(i + 2) & M], p - i); };
  function Smooth(sr, secs, v) { this.c = 1 - Math.exp(-1 / ((secs || .02) * sr)); this.v = v || 0; this.t = this.v; this.first = v == null; }
  Smooth.prototype.to = function (t) { this.t = t; if (this.first) { this.v = t; this.first = false; } return this; };
  Smooth.prototype.run = function () { return this.v += (this.t - this.v) * this.c; };
  function Follow(sr, up, down) { this.u = 1 - Math.exp(-1 / ((up || .005) * sr)); this.d = 1 - Math.exp(-1 / ((down || .15) * sr)); this.v = 0; }
  Follow.prototype.run = function (x) { x = x < 0 ? -x : x; return this.v += (x - this.v) * (x > this.v ? this.u : this.d); };
  // state variable filter, trapezoidal
  function Svf(sr) { this.sr = sr; this.a = this.b = this.lp = this.bp = this.hp = 0; this.set(1000, .707); }
  Svf.prototype.set = function (hz, q) { var g = Math.tan(Math.PI * Math.max(10, Math.min(this.sr * .47, hz)) / this.sr), k = 1 / Math.max(.3, q); this.k = k; this.g = g; this.h = 1 / (1 + g * (g + k)); return this; };
  Svf.prototype.run = function (x) { var g = this.g, hp = (x - (this.k + g) * this.a - this.b) * this.h, bp = g * hp + this.a, lp = g * bp + this.b; this.a = g * hp + bp; this.b = g * bp + lp; this.hp = hp; this.bp = bp; this.lp = lp; return lp; };
  // rate = inner rate / sr, .02 to 1. tick(l, r) is called once per inner sample and leaves its answer in c.l, c.r. Two filters at the inner
  // Nyquist (amount 0..1: 0 lets the aliasing through) before and after; the answer is joined up by straight lines
  function VarClock(sr) { this.ph = 1; this.f = [new Svf(sr), new Svf(sr), new Svf(sr), new Svf(sr)]; this.sr = sr; this.l = this.r = this.pl = this.pr = 0; this.a = this.b = 0; this.rate = -1; this.clean = 1; }
  VarClock.prototype.run = function (l, r, rate, tick) {
    if (Math.abs(rate - this.rate) > 1e-4) { this.rate = rate; for (var i = 0; i < 4; i++) this.f[i].set(this.sr * .42 * rate, .707); }
    var k = rate < .999 ? this.clean : 0, F = this.f; if (k) { l += (F[0].run(l) - l) * k; r += (F[1].run(r) - r) * k; }
    this.ph += rate; if (this.ph >= 1) { this.ph -= 1; this.pl = this.l; this.pr = this.r; tick(l, r, this); }
    var f = Math.min(1, this.ph / 1), a = this.pl + (this.l - this.pl) * f, b = this.pr + (this.r - this.pr) * f; if (rate >= .999) { a = this.l; b = this.r; }
    this.a = k ? a + (F[2].run(a) - a) * k : a; this.b = k ? b + (F[3].run(b) - b) * k : b;
  };
  // read(pos) gives the mono sound that is lined up; readB (may be null) the other side, moved with it. speed: how fast the place moves on (0 stands
  // still, negative goes back); pitch: the ratio. win: seconds of a piece
  function Stretch(sr, read, readB, win) { this.sr = sr; this.read = read; this.rb = readB || null; this.W = Math.round(sr * (win || .06)); this.H = this.W >> 1; this.pos = 0; this.i = this.H; this.p = [0, 0]; this.a = this.b = 0; this.dir = 1; }
  Stretch.prototype.seek = function (p) { this.pos = p; this.i = this.H; this.p[1] = p; };
  Stretch.prototype.run = function (speed, pitch) {
    var H = this.H, R = this.read, j;
    if (this.i >= H) {
      // the piece now ending goes on for H more; the new one starts near pos, where it fits the old one best
      var old = this.p[1] + H * pitch, S = Math.round(this.sr * .012), best = 0, top = -1e9; this.i = 0; this.p[0] = old;
      for (var d = -S; d <= S; d += 4) { var c = 0, e = 1e-9; for (j = 0; j < H; j += 16) { var u = R(old + j * pitch), v = R(this.pos + d + j * pitch); c += u * v; e += v * v; } c /= Math.sqrt(e); if (c > top) { top = c; best = d; } }
      for (d = best - 3, c = best, top = -1e9; d <= best + 3; d++) { var q = 0, z = 1e-9; for (j = 0; j < H; j += 8) { u = R(old + j * pitch); v = R(this.pos + d + j * pitch); q += u * v; z += v * v; } q /= Math.sqrt(z); if (q > top) { top = q; c = d; } }
      this.p[1] = this.pos + c;
    }
    var f = (this.i + .5) / H, g1 = .5 - .5 * Math.cos(Math.PI * f), g0 = 1 - g1, x0 = this.p[0] + this.i * pitch, x1 = this.p[1] + this.i * pitch;
    this.a = R(x0) * g0 + R(x1) * g1; if (this.rb) this.b = this.rb(x0) * g0 + this.rb(x1) * g1; else this.b = this.a; this.i++; this.pos += speed; return this.a;
  };
  function Shift(sr, ms) { this.W = Math.round(sr * (ms || 80) / 1000); var N = 1; while (N < this.W + 8) N *= 2; this.b = new Float32Array(N); this.M = N - 1; this.w = 0; this.ph = 0; }
  Shift.prototype.run = function (x, ratio) {
    this.b[this.w & this.M] = x; var y = 0, W = this.W; if (Math.abs(ratio - 1) < 1e-4) { this.w++; return x; }
    this.ph += (1 - ratio) / W; this.ph -= Math.floor(this.ph);
    for (var j = 0; j < 2; j++) { var p = (this.ph + j * .5) % 1, v = Math.sin(Math.PI * p), q = this.w - 1 - p * W, i = Math.floor(q), f = q - i, a = this.b[i & this.M]; y += (a + (this.b[(i + 1) & this.M] - a) * f) * v * v; } this.w++; return y;
  };
  // ---- spectrum
  function Fft(n) { this.n = n; this.c = new Float64Array(n / 2); this.s = new Float64Array(n / 2); this.r = new Uint32Array(n); for (var i = 0; i < n / 2; i++) { this.c[i] = Math.cos(TAU * i / n); this.s[i] = -Math.sin(TAU * i / n); } var b = Math.log2(n); for (i = 0; i < n; i++) { var x = i, y = 0; for (var k = 0; k < b; k++) { y = y << 1 | x & 1; x >>= 1; } this.r[i] = y; } }
  // in place; inv = true also divides by n
  Fft.prototype.run = function (re, im, inv) {
    var n = this.n, i, j, k, t; for (i = 0; i < n; i++) { j = this.r[i]; if (j > i) { t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (var h = 1; h < n; h *= 2) { var st = n / (2 * h); for (i = 0; i < n; i += 2 * h) for (j = 0, k = 0; j < h; j++, k += st) { var c = this.c[k], s = inv ? -this.s[k] : this.s[k], a = i + j, b = a + h, x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c; re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y; } }
    if (inv) for (i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
  };
  // frames of n samples, `over` of them on top of each other (4), square-root Hann twice: untouched frames give the sound back, n samples late.
  // fn(re, im, n) changes bins 0..n/2; the mirror half is filled in here
  function Stft(n, over, fn) { this.n = n; this.h = n / (over || 4); this.fn = fn; this.f = new Fft(n); this.x = new Float32Array(n); this.y = new Float32Array(n * 2); this.re = new Float64Array(n); this.im = new Float64Array(n); this.win = new Float32Array(n); this.i = 0; this.c = 0; this.g = 2 / (over || 4); for (var i = 0; i < n; i++) this.win[i] = Math.sqrt(.5 - .5 * Math.cos(TAU * i / n)); }
  Stft.prototype.run = function (x) {
    var n = this.n, m = n - 1; this.x[this.i & m] = x; this.i++; if (++this.c >= this.h) { this.c = 0; this.frame(); } var k = this.i & (2 * n - 1), y = this.y[k]; this.y[k] = 0; return y;
  };
  Stft.prototype.frame = function () { var n = this.n, m = n - 1, re = this.re, im = this.im, w = this.win, i; for (i = 0; i < n; i++) { re[i] = this.x[(this.i + i) & m] * w[i]; im[i] = 0; } this.f.run(re, im); this.fn(re, im, n); mirror(re, im, n); this.f.run(re, im, true); var M = 2 * n - 1; for (i = 0; i < n; i++) this.y[(this.i + i) & M] += re[i] * w[i] * this.g; };
  function mirror(re, im, n) { im[0] = 0; im[n / 2] = 0; for (var i = 1; i < n / 2; i++) { re[n - i] = re[i]; im[n - i] = -im[i]; } }
  // one instant held: its magnitudes, each bin's phase going on at the bin's own true frequency (measured from two frames), a little loose so it does not buzz
  function Freeze(sr, n) { n = n || 4096; this.n = n; this.sr = sr; this.f = new Fft(n); this.h = n / 4; this.mag = new Float64Array(n / 2 + 1); this.w = new Float64Array(n / 2 + 1); this.ph = new Float64Array(n / 2 + 1); this.re = new Float64Array(n); this.im = new Float64Array(n); this.y = new Float32Array(2 * n); this.i = 0; this.c = 0; this.on = false; this.win = new Float32Array(n); this.rnd = Rnd(99); this.loose = .15; for (var i = 0; i < n; i++) this.win[i] = .5 - .5 * Math.cos(TAU * i / n); }
  // the n samples of line's channel buffer up to pos
  Freeze.prototype.catch = function (line, ch, pos) {
    var n = this.n, d = 64, re = this.re, im = this.im, i, a = this.p0 || (this.p0 = new Float64Array(n / 2 + 1));
    for (var t = 0; t < 2; t++) { for (i = 0; i < n; i++) { re[i] = ch[(pos - n - d + t * d + i) & line.M] * this.win[i]; im[i] = 0; } this.f.run(re, im); for (i = 0; i <= n / 2; i++) { var p = Math.atan2(im[i], re[i]); if (!t) a[i] = p; else { var e = p - a[i] - TAU * i * d / n; e -= TAU * Math.round(e / TAU); this.w[i] = TAU * i / n + e / d; this.mag[i] = Math.hypot(re[i], im[i]); this.ph[i] = p; } } }
    this.on = true; this.c = this.h;
  };
  Freeze.prototype.run = function () {
    if (!this.on) return 0; var n = this.n, M = 2 * n - 1, i;
    if (++this.c >= this.h) { this.c = 0; var re = this.re, im = this.im; for (i = 0; i <= n / 2; i++) { var p = this.ph[i] += this.w[i] * this.h + (this.rnd() - .5) * this.loose; if (p > 1e4 || p < -1e4) this.ph[i] = p % TAU; re[i] = this.mag[i] * Math.cos(p); im[i] = this.mag[i] * Math.sin(p); } mirror(re, im, n); this.f.run(re, im, true); for (i = 0; i < n; i++) this.y[(this.i + i) & M] += re[i] * this.win[i] * (2 / 3); }
    var k = this.i++ & M, y = this.y[k]; this.y[k] = 0; return y;
  };
  // ---- tape
  function Wow(sr, seed) { this.sr = sr; this.r = Rnd(seed || 5); this.a = this.b = this.c = 0; this.n = this.m = 0; this.t = 0; this.d = 0; }
  // the delay, in samples, that gives a tape's uneven speed: slow turns and drift (wow, under 2 Hz), quick shake (flutter, 6 to 12 Hz)
  Wow.prototype.run = function (wow, flut) {
    var sr = this.sr; this.a += .55 / sr; this.b += 1.3 / sr; this.c += 8.3 / sr; if (this.a >= 1) this.a -= 1; if (this.b >= 1) this.b -= 1; if (this.c >= 1) this.c -= 1;
    if (--this.t <= 0) { this.t = sr / 20 | 0; this.n = this.r() * 2 - 1; } this.m += (this.n - this.m) * 12 / sr; this.d += (this.m - this.d) * 6 / sr;
    var y = wow * wow * .0042 * (Math.sin(TAU * this.a) + .35 * Math.sin(TAU * this.b) + 2.2 * this.d) + flut * flut * .00022 * (Math.sin(TAU * this.c) + 1.5 * this.m); return (y + wow * wow * .013 + flut * flut * .0006) * sr;
  };
  function crush(x, bits) { var q = Math.pow(2, bits - 1); return Math.round(x * q) / q; }
  function sat(x, drive) { var g = 1 + drive * 8; return Math.tanh(x * g) / Math.tanh(g) * (1 - .35 * drive); }

  var D = globalThis.FxDsp = { Line: Line, Grains: Grains, Clock: Clock, Attack: Attack, Rnd: Rnd, Mixer: Mixer, Smooth: Smooth, Follow: Follow, Svf: Svf, VarClock: VarClock, Stretch: Stretch, Shift: Shift, Fft: Fft, Stft: Stft, Freeze: Freeze, Wow: Wow, crush: crush, sat: sat, herm: herm };
  if (typeof module === "object" && module.exports) module.exports = D;
})();
