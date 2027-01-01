// mods-mood.js: three pedals built on short loops (notes and sources: based-on/two-rooms.md, pedal-loop-or-hold.md, pedal-twin-loops.md).
//   tworooms    Two Rooms: a wet channel (reverb, delay, slip) and an always-listening micro-loop, both run by one Clock (2 to 64 kHz)
//   looporhold  Loop or Hold: eight modes on one short recording, at a sample rate of 10 to 40 kHz
//   twinloops   Twin Loops: two stereo loopers of a minute with speeds, slices and five effects; feed, link, wait
// Everything inside the first two counts in samples of their own clock, so lowering it makes loops longer, lower and rougher at once.
(function () {
  "use strict";
  var F = globalThis.FxCore, D = globalThis.FxDsp; if (!F && typeof require === "function") F = require("./core.js"); if (!D && typeof require === "function") D = require("./dsp.js");
  var IN = [{ id: "L", name: "Left" }, { id: "R", name: "Right", normal: "L" }], OUT = [{ id: "L", name: "Left" }, { id: "R", name: "Right" }], TAU = Math.PI * 2, HP = Math.PI / 2, OFFON = ["Off", "On"], DRY = { id: "dry", name: "Dry sound", opts: ["On", "Off"], ui: "hide" };
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function soft(v) { var a = v < 0 ? -v : v; return a <= .9 ? v : (v < 0 ? -1 : 1) * (.9 + .35 * Math.tanh((a - .9) / .35)); }

  // ---- parts
  // An effect run at hz instead of the computer's rate; above it (64 kHz) the inside is called twice for some samples. tick(l, r, c) sets c.l, c.r
  function Clocked(sr) { this.sr = sr; this.v = new D.VarClock(sr); this.ph = 0; this.x = this.y = 0; this.l = this.r = 0; this.a = this.b = 0; this.hz = sr; }
  Clocked.prototype.run = function (l, r, hz, tick) {
    this.hz = hz; var k = hz / this.sr, v = this.v;
    if (k <= 1) { v.run(l, r, k, tick); this.a = v.a; this.b = v.b; }
    else { this.ph += k; var n = Math.floor(this.ph), a = 0, b = 0; this.ph -= n; for (var i = 1; i <= n; i++) { var f = i / n; tick(this.x + (l - this.x) * f, this.y + (r - this.y) * f, this); a += this.l; b += this.r; } this.a = a / n; this.b = b / n; v.l = v.pl = this.l; v.r = v.pr = this.r; }
    this.x = l; this.y = r;
  };
  // The always-listening loop: a ring keeps the last `max` samples; catch(n) makes them a loop with a joined seam; release(pos) hands the loop back
  // to the ring, the oldest part first, so what is recorded next replaces it from where it was playing
  function Micro(max) { this.max = max; var N = 1; while (N < max + 600) N *= 2; this.M = N - 1; this.rl = new Float32Array(N); this.rr = new Float32Array(N); this.w = N; this.L = new Float32Array(max); this.R = new Float32Array(max); this.n = max; this.f = 0; this.fx = 0; this.at = 0; }
  Micro.prototype.put = function (l, r) {
    if (this.f > 0) { var u = this.f / this.fx, i = this.at; l = l * (1 - u) + this.L[i] * u; r = r * (1 - u) + this.R[i] * u; if (++this.at >= this.n) this.at = 0; this.f--; }
    var k = this.w++ & this.M; this.rl[k] = l; this.rr[k] = r;
  };
  Micro.prototype.catch = function (n) {
    n = Math.round(clamp(n, 64, this.max)); this.n = n; var a = this.w - n, M = this.M, X = Math.min(256, n >> 2), i, k; for (i = 0; i < n; i++) { k = (a + i) & M; this.L[i] = this.rl[k]; this.R[i] = this.rr[k]; }
    for (i = 0; i < X; i++) { var f = Math.sin((i + 1) / X * HP), g = Math.cos((i + 1) / X * HP), j = n - X + i; f *= f; g *= g; k = (a - X + i) & M; this.L[j] = this.L[j] * g + this.rl[k] * f; this.R[j] = this.R[j] * g + this.rr[k] * f; }
  };
  Micro.prototype.release = function (pos) { var n = this.n, p = Math.floor(pos) % n; if (p < 0) p += n; for (var i = 0; i < n; i++) { var j = p + i; if (j >= n) j -= n; var k = (this.w + i) & this.M; this.rl[k] = this.L[j]; this.rr[k] = this.R[j]; } this.w += n; this.at = p; this.f = this.fx = Math.min(256, n >> 2); };
  Micro.prototype.wipe = function () { this.rl.fill(0); this.rr.fill(0); this.L.fill(0); this.R.fill(0); this.f = 0; };
  Micro.prototype.rd = function (b, p) { var n = this.n, i = Math.floor(p), f = p - i; i %= n; if (i < 0) i += n; if (f === 0) return b[i]; return D.herm(b[i ? i - 1 : n - 1], b[i], b[i + 1 < n ? i + 1 : 0], b[(i + 2) % n], f); };
  // add x, y into the loop from place p over `step` places (a slow head writes each place several times, a fast one fills the ones it skips)
  Micro.prototype.write = function (p, step, x, y, amt, keep) {
    var h = Math.abs(step), n = this.n, k = h > 1 ? Math.round(h) : 1, i = Math.floor(p) % n; if (h > 1) h = 1; if (i < 0) i += n; var kp = 1 - (1 - keep) * amt * h, a = amt * h, d = step < 0 ? -1 : 1;
    while (k--) { this.L[i] = soft(this.L[i] * kp + x * a); this.R[i] = soft(this.R[i] * kp + y * a); i += d; if (i >= n) i = 0; else if (i < 0) i = n - 1; }
  };
  // the loudness of the loop (or of what is being recorded) in 96 columns, for the picture
  Micro.prototype.peaks = function (rec, len) { var o = [], n = rec ? len : this.n, a = rec ? this.w - n : 0; for (var i = 0; i < 96; i++) { var m = 0; for (var j = 0; j < 14; j++) { var k = Math.floor((i + j / 14) * n / 96), v = rec ? Math.abs(this.rl[(a + k) & this.M]) + Math.abs(this.rr[(a + k) & this.M]) : Math.abs(this.L[k]) + Math.abs(this.R[k]); if (v > m) m = v; } o.push(Math.round(m * 500) / 1000); } return o; };

  // A play head on a loop, whose jumps are cross-faded over X samples
  function Head(m) { this.m = m; this.p = 0; this.q = 0; this.x = this.X = 0; this.a = this.b = 0; }
  Head.prototype.jump = function (to, X) { this.q = this.p; this.p = to; this.x = this.X = Math.max(1, Math.floor(X)); };
  Head.prototype.read = function (step) { var m = this.m, a = m.rd(m.L, this.p), b = m.rd(m.R, this.p); if (this.x > 0) { var u = this.x / this.X; a = a * (1 - u) + m.rd(m.L, this.q) * u; b = b * (1 - u) + m.rd(m.R, this.q) * u; this.q += step; this.x--; } this.a = a; this.b = b; };
  // Slices played at the recorded pitch while the place moves on by f of the normal speed: 1 is the loop itself, 0 stands still, below 0 backwards
  function Slicer(m) { this.m = m; this.pos = 0; this.i = 0; this.H = 1; this.p0 = this.p1 = 0; this.d = 1; this.a = this.b = 0; }
  Slicer.prototype.seek = function (p) { this.pos = p; this.p0 = this.p1 = p; this.i = 0; };
  Slicer.prototype.run = function (f, H) {
    var m = this.m, n = m.n; if (this.i >= this.H) { this.p0 = this.p1 + this.d * this.H; this.H = Math.max(32, Math.round(H)); this.d = f < 0 ? -1 : f > 0 ? 1 : this.d; this.p1 = this.pos; this.i = 0; }
    var u = Math.sin((this.i + .5) / this.H * HP); u *= u; var o = this.p0 + this.d * this.i, k = this.p1 + this.d * this.i;
    this.a = m.rd(m.L, o) * (1 - u) + m.rd(m.L, k) * u; this.b = m.rd(m.R, o) * (1 - u) + m.rd(m.R, k) * u; this.i++; this.pos += f; if (this.pos >= n) this.pos -= n; else if (this.pos < 0) this.pos += n;
  };
  function Allpass(n) { this.b = new Float32Array(n); this.n = n; this.i = 0; }
  Allpass.prototype.run = function (x, g) { var z = this.b[this.i], y = z - g * x; this.b[this.i] = x + g * y; if (++this.i >= this.n) this.i = 0; return y; };

  // ---- Two Rooms
  var RATES = [2000, 3000, 4000, 6000, 8000, 12000, 16000, 24000, 32000, 48000, 64000], LOOP = 64000;   // 64,000 samples: 1 s at 64 kHz, 32 s at 2 kHz
  // the knob positions where Tape and Stretch step, from the maker's list (0 to 127)
  var TAPE = [[4, -4], [23, -2], [42, -1], [61, -.5], [84, .5], [97, 1], [119, 2], [127, 4]], STR = [[15, -1], [30, -1 / 1.5], [46, -.5], [60, -.25], [80, 0], [96, .25], [111, .5], [126, 1 / 1.5], [127, 1]], DIVS = [[12, 1 / 32], [36, 1 / 16], [61, 1 / 8], [84, 1 / 4], [110, 1 / 2], [128, 1]];
  function step(T, x) { var c = Math.round(clamp(x, 0, 1) * 127), i = 0; while (i < T.length - 1 && c > T[i][0]) i++; return T[i][1]; }
  function snap(hz) { var b = RATES[0]; RATES.forEach(function (r) { if (Math.abs(Math.log(r / hz)) < Math.abs(Math.log(b / hz))) b = r; }); return b; }
  // Slip: noon is the plain sound; each half goes from an octave down to an octave up in semitones, right forwards, left backwards
  function slip(x) { var d = x * 2 - 1, a = Math.abs(d); if (a < .04) return 1; var s = Math.round(-12 + 24 * (a - .04) / .96); return (d < 0 ? -1 : 1) * Math.pow(2, s / 12); }
  var RT = [.11, .17, .29, .41, .53, .67, .83, .97], RP = [.1, .85, .3, .95, .6, .05, .75, .4], RG = [.62, .56, .52, .47, .43, .39, .36, .33];
  function Wet() {
    var N = this.N = 65536; this.L = new Float32Array(N); this.R = new Float32Array(N); this.w = N; this.a = this.b = 0; this.mode = -1;
    var mk = function (l) { return l.map(function (n) { return new Allpass(n); }); }; this.il = mk([101, 263, 467, 691]); this.ir = mk([113, 251, 487, 673]); this.ll = mk([347, 809, 1531]); this.lr = mk([367, 787, 1583]);
    this.sz = 0; this.d = 0; this.dn = 0; this.xf = 0; this.ph = 0; this.v = { s: 0, i: 0 }; this.o = { s: 0, i: 0 }; this.x = this.X = 0; this.cnt = 0; this.size = 1000; this.pan = 0; this.va = this.vb = 0; this.za = this.zb = 0; this.fz = 0;
  }
  Wet.prototype.clear = function () { this.L.fill(0); this.R.fill(0); [this.il, this.ir, this.ll, this.lr].forEach(function (q) { q.forEach(function (a) { a.b.fill(0); }); }); this.sz = 0; this.d = 0; this.xf = 0; this.x = 0; this.cnt = 1e9; this.v.s = this.w; this.v.i = 0; this.za = this.zb = 0; };
  Wet.prototype.lin = function (b, p) { var i = Math.floor(p), f = p - i, M = this.N - 1, a = b[i & M]; return f ? a + (b[(i + 1) & M] - a) * f : a; };
  // once a block: q = { mode, time 0..1, len (samples, or 0), mod, freeze, spread, width, classic }
  Wet.prototype.set = function (q) { this.q = q; if (q.mode !== this.mode) { this.mode = q.mode; this.clear(); } var t = q.time;
    if (q.mode === 0) { this.goal = Math.round(q.len || 700 * Math.pow(26, t)); this.fb = q.freeze ? 1 : .22 + .7 * Math.pow(t, .7); this.sm = Math.min(1, q.mod * 2.5); this.g = q.mod * (q.classic ? .84 : .7); if (!this.sz) this.sz = this.goal; }
    else if (q.mode === 1) { this.goal = Math.round(q.len || 160 * Math.pow(200, t)); this.fb = q.freeze ? 1 : q.mod; if (!this.d) this.d = this.goal; }
    else { this.goal = Math.round(Math.min(32000, q.len || 256 * Math.pow(125, t))); this.sp = slip(q.mod); } };
  Wet.prototype.run = function (x, y) {
    var q = this.q, i, a = 0, b = 0; this.fz += ((q.freeze ? 1 : 0) - this.fz) * .004; var op = this.fz > .999 ? 0 : 1 - this.fz, wi = q.width;
    if (q.mode === 0) {
      // a cluster of eight echoes that goes round; Smear turns each echo into a spray, before the line and inside the circle
      var u = x, v = y, g = this.g; for (i = 0; i < 4; i++) { u = this.il[i].run(u, .62); v = this.ir[i].run(v, .62); } var m = this.sm; x = (x * Math.cos(m * HP) + u * Math.sin(m * HP)) * op; y = (y * Math.cos(m * HP) + v * Math.sin(m * HP)) * op;
      var e = this.goal - this.sz; if (e > 1 || e < -1) this.sz += clamp(e * .0004, -.75, .75); else this.sz = this.goal; var s = this.sz, w = this.w, off = 2687;   // 2687: what the circle's own all-passes add
      var l = this.lin(this.L, w - Math.max(64, s - off)), r = this.lin(this.R, w - Math.max(64, s - off)); for (i = 0; i < 3; i++) { l = this.ll[i].run(l, g); r = this.lr[i].run(r, g); }
      if (q.classic) { this.za += (l - this.za) * .75; this.zb += (r - this.zb) * .75; l = q.freeze ? l : this.za * 1.04; r = q.freeze ? r : this.zb * 1.04; }
      this.L[w & 65535] = soft(x + l * this.fb); this.R[w & 65535] = soft(y + r * this.fb);
      this.ph += .00002; if (this.ph > 1) this.ph -= 1; var mo = q.classic ? 0 : (6 + s * .0006) * q.mod;
      for (i = 0; i < 8; i++) { var p = w - s * RT[i] - (mo ? mo * (1 + Math.sin(TAU * (this.ph * (1 + i * .37) + i * .13))) : 0), tl = this.lin(this.L, p) * RG[i], tr = this.lin(this.R, p) * RG[i]; if (q.spread) { var z = .5 + (RP[i] - .5) * wi, mn = (tl + tr) * .7071; a += mn * Math.cos(z * HP); b += mn * Math.sin(z * HP); } else { a += tl; b += tr; } }
      a *= .9; b *= .9;
    } else if (q.mode === 1) {
      w = this.w;
      if (q.classic) { this.d += clamp((this.goal - this.d) * .0003, -.9, .9); a = this.lin(this.L, w - this.d); b = this.lin(this.R, w - this.d); }
      else { if (this.xf <= 0 && this.goal !== this.d) { this.dn = this.goal; this.xf = 512; } this.d = Math.round(this.d); a = this.L[(w - this.d) & 65535]; b = this.R[(w - this.d) & 65535];
        if (this.xf > 0) { var f = this.xf / 512; a = a * f + this.L[(w - this.dn) & 65535] * (1 - f); b = b * f + this.R[(w - this.dn) & 65535] * (1 - f); if (--this.xf <= 0) this.d = this.dn; } }
      // Spread: every time round, the picture is turned over left to right
      if (q.spread && q.miso) y *= 1 - wi; var fa = a, fc = b; if (q.spread) { fa = a + (b - a) * wi; fc = b + (a - b) * wi; }
      this.L[w & 65535] = soft(x * op + fa * this.fb); this.R[w & 65535] = soft(y * op + fc * this.fb);
    } else {
      w = this.w; if (this.fz < .5) { this.L[w & 65535] = x; this.R[w & 65535] = y; } else this.w--;
      var S = this.size, X = q.classic ? 6 : Math.min(S >> 2, 400), sp = this.sp, as = sp < 0 ? -sp : sp, V = this.v;
      // a new sample every S; one that is used up before then starts again
      if (++this.cnt >= S && this.fz < .5) { this.size = S = this.goal; this.cnt = 0; this.o.s = V.s; this.o.i = V.i; V.s = w - S; V.i = 0; this.x = this.X = X; } else if (V.i >= S - X * as) { this.o.s = V.s; this.o.i = V.i; V.i = 0; this.x = this.X = X; }
      var P = V.s + (sp < 0 ? S - 1 - V.i : V.i); if (q.classic) P = Math.floor(P); a = this.lin(this.L, P); b = this.lin(this.R, P); V.i += as;
      if (this.x > 0) { var h = this.x / this.X, O = this.o.s + (sp < 0 ? S - 1 - this.o.i : this.o.i); a = a * (1 - h) + this.lin(this.L, O) * h; b = b * (1 - h) + this.lin(this.R, O) * h; this.o.i += as; this.x--; }
      if (q.spread) { this.pan += 1 / (S * 4); if (this.pan >= 1) this.pan -= 1; var c = .5 + .5 * Math.sin(TAU * this.pan) * wi, mo2 = (a + b) * .7071; a = mo2 * Math.cos(c * HP); b = mo2 * Math.sin(c * HP); }
    }
    this.w++; this.a = a; this.b = b;
  };
  var WAVES = ["Triangle", "Square", "Sine", "Random", "Smooth random"];
  function Ramp(sr) { this.sr = sr; this.ph = 0; this.r = D.Rnd(31); this.a = this.r(); this.b = this.r(); }
  Ramp.prototype.run = function (n, hz, wave, once) { this.ph += hz * n / this.sr; if (this.ph >= 1) { if (once) this.ph = 1; else { this.ph -= Math.floor(this.ph); this.a = this.b; this.b = this.r(); } } var p = this.ph; if (once) return p; return wave === 0 ? 1 - Math.abs(2 * p - 1) : wave === 1 ? (p < .5 ? 1 : 0) : wave === 2 ? .5 - .5 * Math.cos(TAU * p) : wave === 3 ? this.b : this.a + (this.b - this.a) * p * p * (3 - 2 * p); };

  F.define({ id: "tworooms", name: "Two Rooms", group: "pedal", about: "A short loop that is always listening, and a room of echoes. They feed each other, and one clock runs both.", ins: IN, outs: OUT, buttons: ["freeze", "dub", "loop", "wet"],
    params: [{ id: "mix", name: "Mix", def: .5 }, { id: "clock", name: "Clock", min: 2000, max: 64000, def: 32000, curve: "log", unit: "Hz" }, { id: "route", name: "Into the wet room", opts: ["Playing", "Both", "Loop"], def: 1 },
      { id: "wmode", name: "Room", opts: ["Reverb", "Delay", "Slip"] }, { id: "time", name: "Time", def: .5 }, { id: "mod", name: "Modify", def: .7 },
      { id: "lmode", name: "Loop plays as", opts: ["Env", "Tape", "Stretch"], def: 1 }, { id: "len", name: "Length", def: 1 }, { id: "lmod", name: "Modify", def: .72 },
      { id: "wet", name: "Wet room", opts: OFFON, def: 1, ui: "hide" }, { id: "loop", name: "Loop", opts: OFFON, ui: "hide" },
      { id: "tone", name: "Tone", def: 1 }, { id: "width", name: "Width", def: 1 }, { id: "fade", name: "Fade", def: 1 }, { id: "balance", name: "Balance", def: .5 }, { id: "direct", name: "Direct loop" },
      { id: "sync", name: "Sync", opts: ["Loop follows Time", "Off", "Time follows loop"], def: 1 }, { id: "half", name: "Loop size", opts: ["Full", "Half"] }, { id: "solo", name: "Spread on", opts: ["Wet room", "Both", "Loop"], def: 1 },
      { id: "spread", name: "Spread", opts: OFFON, ui: "select" }, { id: "miso", name: "One input, two sides", opts: OFFON, ui: "select" }, { id: "smooth", name: "Smooth clock", opts: OFFON, ui: "select" }, { id: "trails", name: "Trails", opts: OFFON, def: 1, ui: "select" }, { id: "latch", name: "Buttons stay down", opts: OFFON, def: 1, ui: "select" }, { id: "nodub", name: "Replace, not add", opts: OFFON, ui: "select" }, { id: "classic", name: "Classic", opts: OFFON, ui: "select" },
      { id: "ramp", name: "Moves", opts: ["Off", "Round and round", "Once"], ui: "select" }, { id: "rspeed", name: "Speed", min: .03, max: 6, def: .2, curve: "log", unit: "Hz" }, { id: "wave", name: "Shape", opts: WAVES, ui: "select" }, { id: "sweep", name: "Between the knob and", opts: ["Its lowest", "Its highest"], ui: "select" },
      { id: "rtime", name: "Time", opts: OFFON, ui: "select" }, { id: "rmod", name: "Wet Modify", opts: OFFON, ui: "select" }, { id: "rclock", name: "Clock", opts: OFFON, ui: "select" }, { id: "rlmod", name: "Loop Modify", opts: OFFON, ui: "select" }, { id: "rlen", name: "Length", opts: OFFON, ui: "select" }, DRY],
    create: function (sr, env) {
      var ck = new Clocked(sr), ml = new Micro(LOOP), wet = new Wet(), hd = new Head(ml), sl = new Slicer(ml), ramp = new Ramp(sr), rnd = D.Rnd(77), env0 = 0, trig = false, st = { wet: 1, loop: 0 }, pw = null, pl = null, frz = false, dub = false, lat = 0, od = 0, wg = 0, lg = 0, og = 0, said = 0, hz = 32000, ld = 0, ta = 0, tb = 0, ta2 = 0, tb2 = 0, chop = 0, pan = 0, slot = 0, dg = null, mg = null, cat = 0, auto = false, heard = 0;
      var q = { mode: 0, time: 0, len: 0, mod: 0, freeze: false, spread: false, width: 1, classic: false }, lmode = 1, spd = 1, L = 1, H = 1000, S = 1000, thr = 1, route = 1, cla = false, nod = false, keep = 1, wl = 1, ll = 1, dir = 0, tc = 1, spl = false, latc = 0, chp = 0;
      function size(P) { var n = P.half > .5 ? LOOP / 2 : LOOP; return P.sync < .5 ? clamp(P.wmode < .5 ? 700 * Math.pow(26, P.time) : P.wmode < 1.5 ? 160 * Math.pow(200, P.time) : 256 * Math.pow(125, P.time), 160, n) : n; }
      function tick(x, y, c) {
        // the ear of Env mode listens to the playing alone
        var e = Math.abs(x) + Math.abs(y); env0 += (e - env0) * (e > env0 ? .02 : .0012); if (heard || e > .01) heard++; var a = 0, b = 0;
        if (ld || lg > 0) {
          lg = clamp(lg + (ld ? 1 : -1) / 128, 0, 1); od = clamp(od + (dub && ld ? 1 : -1) / 128, 0, 1); var n = ml.n, at, sp = 1;
          if (lmode === 1) {
            sp = spd; hd.read(sp); a = hd.a; b = hd.b; if (spl) { var o = ml.rd(ml.L, L - 1 - hd.p); a = hd.x > 0 ? o * (1 - hd.x / hd.X) + ml.rd(ml.L, L - 1 - hd.q) * hd.x / hd.X : o; }
            at = hd.p; hd.p += sp; var X = Math.min(256, L >> 3); if (hd.p >= L) { if (L >= n) hd.p -= n; else hd.jump((hd.p - L) % L, X); } else if (hd.p < 0) { if (L >= n) hd.p += n; else hd.jump(hd.p + L, X); }
            if (chp < .99) { chop += 1 / Math.max(64, n * chp); if (chop >= 1) chop -= 1; var cg = chop < .5 ? 1 : 0; cat += (cg - cat) * .02; a *= cat; b *= cat; }
          } else if (lmode === 0) {
            var h = env0 > thr * (trig ? .7 : 1); if (h && !trig) slot = Math.floor(hd.p / S) * S; trig = h; hd.read(1); a = hd.a; b = hd.b; at = hd.p; hd.p += 1; if (trig && hd.p >= Math.min(n, slot + S)) hd.jump(slot, Math.min(128, S >> 2)); else if (hd.p >= n) hd.p -= n;
            if (spl) { pan += trig ? 1 / (S * 2) : (Math.round(pan) - pan) * .002; if (pan >= 1 && trig) pan -= 1; var z = .5 + .5 * Math.sin(TAU * pan), w1 = trig ? 1 : 0; cat += (w1 - cat) * .003; var mo = (a + b) * .7071; a += (mo * Math.cos(z * HP) - a) * cat; b += (mo * Math.sin(z * HP) - b) * cat; }
          } else {
            sp = spd; if (Math.abs(sp) === 1) sl.run(sp, 400); else sl.run(sp, H); a = sl.a; b = sl.b; at = sl.pos - sp; if (spl) { pan += (.06 + .2 * Math.abs(sp)) / 32000; if (pan >= 1) pan -= 1; z = .5 + .42 * Math.sin(TAU * pan); mo = (a + b) * .7071; a = mo * Math.cos(z * HP); b = mo * Math.sin(z * HP); }
          }
          if (od > 0) ml.write(at - (sp < 0 ? -1 : 1) * latc, sp, x, y, od, nod ? 0 : keep);
          if (cla) { // the first version's loops wear a little every time they are played
            var i = Math.floor(at) % n; if (i < 0) i += n; var j = i ? i - 1 : n - 1; ml.L[i] += (ml.L[j] - ml.L[i]) * .045 - ml.L[i] * ml.L[i] * ml.L[i] * .003 + (rnd() - .5) * 6e-5; ml.R[i] += (ml.R[j] - ml.R[i]) * .045 - ml.R[i] * ml.R[i] * ml.R[i] * .003 + (rnd() - .5) * 6e-5;
            if (nod) { a *= 1 - od; b *= 1 - od; }
          }
          a *= lg; b *= lg;
        }
        wg = clamp(wg + (st.wet ? 1 : -1) / 128, 0, 1); og += ((st.wet || q.trails ? 1 : 0) - og) * .01;
        var on = ld ? route : 0, pi = on === 2 ? 0 : 1, li = on ? 1 : 0, hear = st.wet && on ? dir : 1; mg = mg === null ? hear : mg + (hear - mg) * .004;
        wet.run((x * pi + a * li) * wg, (y * pi + b * li) * wg); ta += (wet.a - ta) * tc; ta2 += (ta - ta2) * tc; tb += (wet.b - tb) * tc; tb2 += (tb - tb2) * tc; var u = ta2 * og, v = tb2 * og;
        if (!ld) ml.put(soft(x + u), soft(y + v));   // listening: the wet room goes into the loop
        c.l = u * wl + a * ll * mg; c.r = v * wl + b * ll * mg; if (cla) { var nz = (rnd() - .5) * .012 * Math.max(0, 1 - Math.log(hz / 2000) / Math.log(24)); c.l += nz; c.r += nz; }
      }
      function setLoop(on, P) { if (on && !ld) { ml.catch(size(P)); hd.p = 0; hd.x = 0; sl.seek(0); trig = false; ld = 1; env.post({ peaks: ml.peaks(false) }); } else if (!on && ld) { ml.release(lmode === 2 ? sl.pos : hd.p); ld = 0; dub = false; lg = 0; } }
      var last = null;
      return {
        message: function (m) {
          if (m.lat != null) lat = Math.max(0, m.lat); if (!m.do || !last) { return; } var L_ = last.latch > .5;
          if (m.do === "freeze") frz = m.up ? (L_ ? frz : false) : m.hold ? frz : L_ ? !frz : true; else if (m.do === "dub") { if (!ld) { dub = false; } else dub = m.up ? (L_ ? dub : false) : m.hold ? dub : L_ ? !dub : true; }
          else if (m.do === "stop") { frz = false; dub = false; } else if (m.do === "loop" && !m.up && !m.hold) { st.loop = st.loop ? 0 : 1; } else if (m.do === "wet" && !m.up && !m.hold) st.wet = st.wet ? 0 : 1; said = 1e9;
        },
        process: function (I, O, P, n) {
          last = P; if (P.wet !== pw) { pw = P.wet; st.wet = pw > .5 ? 1 : 0; } if (P.loop !== pl) { auto = pl === null && P.loop > .5; pl = P.loop; st.loop = pl > .5 ? 1 : 0; } if (!st.wet) frz = false;
          var time = P.time, mod = P.mod, lmod = P.lmod, len = P.len, cp = Math.log(P.clock / 2000) / Math.log(32), s;
          if (P.ramp > .5) { var once = P.ramp > 1.5; if (once && !(st.wet || st.loop)) ramp.ph = 0; var r = ramp.run(n, P.rspeed, Math.round(P.wave), once), sw = function (v) { return P.sweep > .5 ? 1 + (v - 1) * r : v * r; }; if (P.rtime > .5) time = sw(time); if (P.rmod > .5) mod = sw(mod); if (P.rclock > .5) cp = sw(cp); if (P.rlmod > .5) lmod = sw(lmod); if (P.rlen > .5) len = sw(len); } else ramp.ph = 0;
          var want = 2000 * Math.pow(32, cp); if (P.smooth > .5) hz += (want - hz) * .12; else hz = snap(want);
          cla = P.classic > .5; nod = P.nodub > .5; keep = P.fade; route = Math.round(P.route); dir = P.direct; wl = Math.min(1, 2 * (1 - P.balance)); ll = Math.min(1, 2 * P.balance); ck.v.clean = cla ? 0 : .45; latc = Math.round(lat * hz / sr);
          tc = 1 - Math.exp(-TAU * Math.min(hz * .45, 500 * Math.pow(40, P.tone)) / hz); if (P.tone > .995) tc = 1;
          if (auto && heard >= size(P)) auto = false;   // a page opened with the loop on waits for a loop's length of sound first, so it does not loop silence
          if (st.loop !== ld && !(auto && st.loop)) setLoop(st.loop, P); var N = ml.n, sy = Math.round(P.sync), nm = Math.round(P.lmode);
          if (nm !== lmode) { if (nm === 2) sl.seek(hd.p); else if (lmode === 2) { hd.p = sl.pos; hd.x = 0; } lmode = nm; trig = false; cat = 0; }
          var both = Math.round(P.solo), sprd = P.spread > .5; spl = sprd && both > 0; q.mode = Math.round(P.wmode); q.time = time; q.mod = mod; q.len = sy === 2 ? step(DIVS, time) * N : 0; q.freeze = frz; q.spread = sprd && both < 2; q.width = P.width; q.classic = cla; q.trails = P.trails > .5; wet.set(q);
          if (lmode === 1) { spd = step(TAPE, lmod); chp = 1; var f = sy !== 1 ? step(DIVS, len) : Math.pow(64, len - 1); if (cla) { chp = f; f = 1; } var nl = Math.max(128, Math.round(N * f)); if (nl !== L) { L = nl; if (hd.p >= L) hd.jump(hd.p % L, Math.min(256, L >> 3)); } }
          else { S = Math.round(200 * Math.pow(N / 400, len)); H = S / 2; spd = lmode === 2 ? step(STR, lmod) : 1; thr = lmod < .01 ? 1e9 : 1.2 * Math.pow(.0015, lmod); }
          var live = st.wet || ld || (q.trails && Math.abs(wet.a) + Math.abs(wet.b) > 1e-5), kill = P.dry > .5, gd = kill ? 0 : live ? Math.cos(P.mix * HP) : 1, gm = Math.sin(P.mix * HP), miso = P.miso > .5; if (dg === null) dg = gd; q.miso = miso;
          for (s = 0; s < n; s++) {
            var x = I.L[s], y = I.R[s], dx = x, dy = y; if (miso) { x = (x + y) * .5; dx = dy = x; y = x; }
            ck.run(x, y, hz, tick); dg += (gd - dg) * .002; O.L[s] = dx * dg + ck.a * gm; O.R[s] = dy * dg + ck.b * gm;
          }
          said += n; if (said > sr / 14) { said = 0; env.post({ clock: hz, len: (ld ? N * (lmode === 1 ? L / N : 1) : size(P)) / hz, whole: (ld ? N : size(P)) / hz, pos: ld ? (lmode === 2 ? sl.pos : hd.p) / N : 0, part: ld && lmode === 1 ? L / N : 1, slice: ld && lmode !== 1 ? S / N : 0, loop: ld ? (dub ? "dub" : "play") : "rec", wet: !!st.wet, frozen: frz, trig: trig, speed: spd, mode: lmode, peaks: ml.peaks(!ld, Math.round(size(P))) }); }
        }
      };
    } });

  // ---- Loop or Hold
  var HM = ["Micro loop", "Stretch loop", "Glitch delay", "Tape loop", "Swell", "Pitch", "Filter", "Stutter"], TL = [-2, -1.5, -1, -.5, .5, 1, 1.5, 2], PT = [-12, -7, -5, 0, 5, 7, 12], HN = 32000;   // 0.8 s at 40 kHz, 3.2 s at 10 kHz
  F.define({ id: "looporhold", name: "Loop or Hold", group: "pedal", about: "Keeps the last moments you played. Four modes loop them, and four turn them into a reverb that never ends.", ins: IN, outs: OUT, buttons: ["on", "rec"],
    params: [{ id: "mode", name: "Mode", opts: HM, ui: "radio" }, { id: "control", name: "Control", def: .5 }, { id: "rate", name: "Sample rate", min: 10000, max: 40000, def: 28000, curve: "log", unit: "Hz" }, { id: "wetl", name: "Wet level", max: 2, def: 1 }, { id: "dryl", name: "Dry level", max: 2, def: 1 },
      { id: "tap", name: "Micro loop length", opts: ["Control", "Tapped tempo"] }, { id: "on", name: "On", opts: OFFON, ui: "hide" }, { id: "rec", name: "Record", opts: OFFON, ui: "hide" }, DRY],
    create: function (sr, env) {
      var ck = new Clocked(sr), ml = new Micro(HN), sl = new Slicer(ml), hd = new Head(ml), rnd = D.Rnd(41), on = 0, rec = 0, po = null, pr = null, mo = 0, mr = 0, g = 0, rg = 0, mode = -1, c = .5, hz = 28000, said = 0, sw = 0, swo = 0, lat = 0, i;
      var DN = 65536, dl = new Float32Array(DN), dw = DN, d = 8000, dg = 8000;   // micro loop: a line that goes round at a length you can bend
      var LN = [1423, 1777, 2137, 2473, 2851, 3251, 3643, 4099], T = LN.map(function (n) { return new Float32Array(n); }), ti = LN.map(function () { return 0; }), z = new Float32Array(8), lp = new Float32Array(8), dif = [new Allpass(142), new Allpass(379), new Allpass(277)], tin = 1;
      var sh = new D.Shift(28000, 90), fl = new D.Svf(28000), cg = 1, cn = 0, ct = 1, ps = 0;
      var A = { s: 0, n: 4000, i: 0, k: 0 }, Bv = { s: 0, n: 4000, i: 0, k: 0 }, ax = 0, bx = 0, sb = new Float32Array(16384), sw2 = 0, auto = false, heard = 0;
      function tank(x, fb, cut) { // eight lines and a Householder mirror: with fb 1 and no filter it keeps all it has
        x *= .35; for (var j = 0; j < 3; j++) x = dif[j].run(x, .6); var o = 0, s = 0; for (j = 0; j < 8; j++) { var v = T[j][ti[j]]; lp[j] += (v - lp[j]) * cut; z[j] = cut >= 1 ? v : lp[j]; s += z[j]; } s *= .25; for (j = 0; j < 8; j++) { o += (j & 1 ? -1 : 1) * z[j]; T[j][ti[j]] = x * (j & 2 ? -1 : 1) + (z[j] - s) * fb; if (++ti[j] >= LN[j]) ti[j] = 0; } return o * .8; }
      function pick(v) { v.k = Math.floor(rnd() * 4); v.n = Math.round(HN * (rnd() < .5 ? .03 + .12 * rnd() : .12 + .45 * rnd())); v.s = Math.floor(rnd() * (HN - v.n)); v.i = 0; }
      // one glitch voice: a random piece, played k more times, then another
      function glitch(v, sp) { var X = Math.min(200, v.n >> 2), e = Math.min(1, v.i / X, (v.n - v.i) / X), y = (ml.rd(ml.L, v.s + v.i)) * Math.max(0, e); v.i += sp; if (v.i >= v.n) { v.i = 0; if (--v.k < 0) pick(v); } return y; }
      function tick(x, y, k) {
        x = (x + y) * .5; if (heard || x > .005) heard++; var o = 0, hold = mode >= 4; g = clamp(g + (on ? 1 : -1) / 200, 0, 1); rg = clamp(rg + (on && rec ? 1 : -1) / 200, 0, 1);
        if (!on) { ml.put(x, x); }
        if (mode === 0) { // changing the length while it plays bends the pitch and is written back into the loop
          dg += clamp((d - dg) * .0008, -.8, .8); if (Math.abs(d - dg) < .6) dg = d; var p = dw - dg, q = Math.floor(p), f = p - q, a = dl[q & 65535]; if (f) a += (dl[(q + 1) & 65535] - a) * f; if (on) { dl[dw & 65535] = a; o = a; } else dl[dw & 65535] = x; dw++;
        } else if (!hold) {
          if (on) {
            var at, st = 1;
            if (mode === 1) { st = c <= .5 ? 1 - 2 * c : -(2 * c - 1); if (Math.abs(st) < .04) st = 0; sl.run(st, 1700); o = sl.a; at = sl.pos - st; }
            else if (mode === 3) { st = TL[Math.min(7, Math.floor(c * 8))]; hd.read(st); o = hd.a; at = hd.p; hd.p += st; if (hd.p >= HN) hd.p -= HN; else if (hd.p < 0) hd.p += HN; }
            else { var g1 = glitch(A, 1), amt = Math.min(1, c * 2), fb = Math.max(0, c * 2 - 1) * .85, src = glitch(Bv, 2), old = sb[(sw2 - 7000) & 16383]; sb[sw2++ & 16383] = soft(src + old * fb); o = g1 + (src + old * (fb > 0 ? 1 : 0)) * amt * .7; at = ps; ps = (ps + 1) % HN; }
            if (rg > 0) { var stp = mode === 1 ? 1 : st; if (mode === 1) { at = ps; ps = (ps + 1) % HN; } ml.write(at, stp, x + (mode === 2 ? o * .35 : 0), x + (mode === 2 ? o * .35 : 0), rg, .72); }
          }
        }
        if (hold || !on) {
          var open = on ? rg : 1; tin += (open - tin) * .003; var full = tin > .001, w = tank(x * tin, on && !rec ? .9998 : .9, on && !rec ? 1 : .55);
          if (hold) {
            if (mode === 4) { if (on) { sw += 1 / (28000 * .25 * Math.pow(32, 1 - c)); if (sw >= 1) sw -= 1; swo = .5 - .5 * Math.cos(TAU * sw); } else { sw = 0; swo *= 1 - 1 / (28000 * .06 * Math.pow(32, 1 - c)); } o = w * swo; }
            else if (mode === 5) o = sh.run(w, Math.pow(2, PT[Math.min(6, Math.floor(c * 7))] / 12));
            else if (mode === 6) { fl.run(w); var t = c * 2 - 1; o = t < 0 ? w + (fl.lp - w) * Math.min(1, -t * 6) : w + (fl.hp - w) * Math.min(1, t * 6); }
            else { if (--cn <= 0) { var per = 28000 * .4 * Math.pow(.05, c); cn = per * (.4 + 1.2 * rnd()); ct = rnd() < .55 ? 1 : 0; } cg += (ct - cg) * .02; o = w * cg; }
          }
        }
        k.l = k.r = o * (mode === 4 ? 1 : g);
      }
      function sync(P) {
        var v = (P.on > .5 ? 1 : 0) ^ mo, r = (P.rec > .5 ? 1 : 0) ^ mr; rec = r; if (heard >= HN || r) auto = false; if (auto) v = 0;
        if (v && !on) { ml.catch(HN); hd.p = 0; hd.x = 0; sl.seek(0); ps = 0; pick(A); pick(Bv); on = 1; dg = d; } else if (!v && on) { ml.release(mode === 1 ? sl.pos : mode === 3 ? hd.p : ps); on = 0; }
      }
      return {
        message: function (m) { if (m.lat != null) lat = m.lat; if (m.do === "stop") { mo = po; mr = pr; } if (m.do !== "on" && m.do !== "rec") return; if (m.hold) return; if (m.do === "on") mo ^= 1; else mr ^= 1; },   // down turns it over, letting go ({ up }) turns it back; without { up } (Patch Grid) each press is a switch
        process: function (I, O, P, n, Tm) {
          var pon = P.on > .5 ? 1 : 0, prc = P.rec > .5 ? 1 : 0; if (po !== pon) { auto = po === null && pon > 0; po = pon; mo = 0; } if (pr !== prc) { pr = prc; mr = 0; } hz = P.rate; c = P.control; var md = Math.round(P.mode);
          if (md !== mode) { mode = md; sw = swo = 0; if (on && md === 0) { for (i = 0; i < HN; i++) dl[(dw - HN + i) & 65535] = ml.L[i]; } dg = 0; }
          if (P.tap > .5) { d = 60 / Tm.bpm * hz / [8, 4, 2, 1][Math.min(3, Math.floor(c * 4))]; while (d > HN) d /= 2; } else d = 400 * Math.pow(80, c); d = Math.round(d); if (!dg) dg = d;
          sync(P); fl.set(c < .5 ? 180 * Math.pow(60, c * 2) : 60 * Math.pow(70, c * 2 - 1), .8); ck.v.clean = .8; var kd = P.dry > .5 ? 0 : P.dryl;
          for (var s = 0; s < n; s++) { ck.run(I.L[s], I.R[s], hz, tick); O.L[s] = I.L[s] * kd + soft(ck.a * P.wetl); O.R[s] = I.R[s] * kd + soft(ck.b * P.wetl); }
          said += n; if (said > sr / 14) { said = 0; env.post({ on: !!on, rec: !!rec, clock: hz, len: (mode === 0 ? d : HN) / hz, pos: on ? (mode === 0 ? (dw % Math.max(1, d)) / d : mode === 1 ? sl.pos / HN : mode === 3 ? hd.p / HN : mode === 2 ? A.s / HN : 0) : 0, gate: mode === 4 ? swo : mode === 7 ? cg : 1, peaks: ml.peaks(!on, HN), mode: mode }); }
        }
      };
    } });

  // ---- Twin Loops
  var SPD = [["Back 4x", -4], ["Back 2x", -2], ["Back 1x", -1], ["Back half", -.5], ["Half", .5], ["1x", 1], ["2x", 2], ["4x", 4]], FXN = ["Stretch", "Filter", "Lo-fi", "Reverb", "Pitch"], PI7 = [-24, -12, -7, .08, 7, 12, 24], PG = 4096;
  var pool = [];
  function Fx(sr) {
    var g = new D.Line(sr, 6), sa = null, sL = new D.Svf(sr), sR = new D.Svf(sr), hl = 0, hr = 0, hc = 0, p1 = new D.Shift(sr, 70), p2 = new D.Shift(sr, 70), LN = [1423, 1913, 2473, 3251, 1777, 2137, 2851, 3643].map(function (n) { return Math.round(n * sr / 48000); }), T = LN.map(function (n) { return new Float32Array(n * 2 + 4); }), w = 0, zz = new Float32Array(8), sz = 1, ap = [new Allpass(211), new Allpass(337), new Allpass(223), new Allpass(353)], i0 = 0, H = 1000, a0 = 0, a1 = 0, pt = 0; this.a = this.b = 0;
    // the stretcher on live sound: grains from the last seconds, the place moving slower or faster than time; when it runs out it comes back to now
    this.live = function (x, y, c1, c2) { g.put(x, y); var k = Math.pow(4, c2 * 2 - 1); if (i0 >= H) { a0 = a1 + H; H = Math.round(sr * .02 * Math.pow(50, c1)); i0 = 0; var lag = g.w - pt; if (lag > sr * 4 || lag < H + 2) pt = g.w - H * 2 - 4 - (k > 1 ? sr : 0); a1 = Math.floor(pt); } var u = Math.sin((i0 + .5) / H * HP); u *= u; this.a = g.rd(g.L, a0 + i0) * (1 - u) + g.rd(g.L, a1 + i0) * u; this.b = g.rd(g.R, a0 + i0) * (1 - u) + g.rd(g.R, a1 + i0) * u; i0++; pt += k; };
    this.run = function (type, x, y, c1, c2, wet) {
      var a = x, b = y, i;
      if (type === 1) { sL.run(x); sR.run(y); var t = c2 * 2 - 1, m = Math.min(1, Math.abs(t) * 5); a = x + ((t < 0 ? sL.lp : sL.hp) - x) * m; b = y + ((t < 0 ? sR.lp : sR.hp) - y) * m; }
      else if (type === 2) { hc += Math.pow(.02, c1); if (hc >= 1) { hc -= Math.floor(hc); hl = x; hr = y; } var bits = 16 - 13.5 * c2; a = c2 < .01 ? hl : D.crush(hl, bits); b = c2 < .01 ? hr : D.crush(hr, bits); }
      else if (type === 3) { sz += (.25 + .75 * c1 - sz) * .0002; var fb = .6 + .34 * c1, s = 0, l = 0, r = 0, u = ap[1].run(ap[0].run(x * .3, .6), .6), v = ap[3].run(ap[2].run(y * .3, .6), .6); for (i = 0; i < 8; i++) { var N = T[i].length, q = w - LN[i] * 2 * sz, k = Math.floor(q), f = q - k; k %= N; if (k < 0) k += N; var e = T[i][k]; e += (T[i][k + 1 < N ? k + 1 : 0] - e) * f; zz[i] += (e - zz[i]) * .45; s += zz[i]; if (i < 4) l += (i & 1 ? -1 : 1) * zz[i]; else r += (i & 1 ? -1 : 1) * zz[i]; } s *= .25; for (i = 0; i < 8; i++) T[i][w % T[i].length] = (i < 4 ? u : v) + (zz[i] - s) * fb; w++; a = x * Math.cos(c2 * HP) * wet + l * 1.2 * Math.sin(c2 * HP); b = y * Math.cos(c2 * HP) * wet + r * 1.2 * Math.sin(c2 * HP); }
      else if (type === 4) { var R = Math.pow(2, PI7[Math.min(6, Math.floor(c1 * 7))] / 12), cc = Math.cos(c2 * HP), ss = Math.sin(c2 * HP); a = x * cc + p1.run(x, R) * ss; b = y * cc + p2.run(y, R) * ss; }
      this.a = a; this.b = b;
    };
    this.tune = function (type, c1, c2) { if (type !== 1) return; var h = c2 < .5 ? 90 * Math.pow(180, c2 * 2) : 40 * Math.pow(200, c2 * 2 - 1); sL.set(h, .6 * Math.pow(18, c1)); sR.set(h, .6 * Math.pow(18, c1)); };
  }
  // One looper. st: empty, rec, play, dub, stop. Pages of 4096 samples are taken as they are needed, so an unused minute costs nothing
  function Looper(sr) { this.sr = sr; this.A = []; this.st = "empty"; this.len = 0; this.n = 0; this.pos = 0; this.g = 0; this.od = 0; this.jx = 0; this.jp = 0; this.wrap = false; this.want = null; this.a = this.b = 0; this.X = Math.round(sr * .006); this.sl = { i: 0, H: 1000, p0: 0, p1: 0 }; this.fx = new Fx(sr); this.pre = []; this.tail = -1; this.goal = 0; this.sp = 1; this.st0 = 0; this.spn = 0; this.clr = false; this.fg = 0; }
  Looper.prototype.rd = function (c, i) { var p = this.A[i >> 12]; return p ? p[c][i & 4095] : 0; };
  Looper.prototype.cell = function (i) { var q = i >> 12; if (!this.A[q]) { var p = pool.pop(); if (p) { p[0].fill(0); p[1].fill(0); } this.A[q] = p || [new Float32Array(PG), new Float32Array(PG)]; } return this.A[q]; };
  Looper.prototype.at = function (c, p) { var n = this.len, i = Math.floor(p), f = p - i; i %= n; if (i < 0) i += n; var a = this.rd(c, i); return f ? a + (this.rd(c, i + 1 < n ? i + 1 : 0) - a) * f : a; };
  Looper.prototype.wipe = function () { for (var i = 0; i < this.A.length; i++) if (this.A[i] && pool.length < 400) pool.push(this.A[i]); this.A = []; this.len = this.n = 0; this.pos = 0; this.st = "empty"; this.g = this.od = 0; this.tail = -1; this.goal = 0; this.jx = 0; };
  Looper.prototype.close = function () { this.len = Math.max(this.X * 4, this.n); this.tail = 0; this.pos = 0; this.st0 = 0; this.st = "play"; this.g = 1; this.goal = 0; this.sl.p0 = this.sl.p1 = 0; this.sl.i = 1e9; };
  var LP = function (k, n) { return [
    { id: "in" + k, name: "Records", opts: ["Playing", k === 1 ? "Looper 2" : "Looper 1", "Both"], ui: "select" }, { id: "dir" + k, name: "Direct level", max: 2, def: k === 1 ? 1 : 0 }, { id: "lvl" + k, name: "Loop level", max: 2, def: 1 }, { id: "fade" + k, name: "Overdub fade", def: 1 },
    { id: "spon" + k, name: "Speed", opts: OFFON, ui: "select" }, { id: "speed" + k, name: "Speed and way", opts: SPD.map(function (s) { return s[0]; }), def: 5, ui: "select" }, { id: "slon" + k, name: "Slice", opts: OFFON, ui: "select" }, { id: "slen" + k, name: "Slice length", def: .3 }, { id: "sst" + k, name: "Slice start" },
    { id: "fxon" + k, name: "Effect", opts: OFFON, ui: "select" }, { id: "fx" + k, name: "Effect kind", opts: FXN, ui: "select" }, { id: "ca" + k, name: "Control 1", def: .5 }, { id: "cb" + k, name: "Control 2", def: .5 }, { id: "fl" + k, name: "Effect on the loop", opts: OFFON, def: 1, ui: "select" }, { id: "fd" + k, name: "Effect on the direct sound", opts: OFFON, ui: "select" }, { id: "sum" + k, name: "Stretch adds to the direct sound", opts: OFFON, ui: "select" }]; };
  F.define({ id: "twinloops", name: "Twin Loops", group: "pedal", about: "Two loopers of up to a minute, each with its own speed, slice and effect. Run them apart, lock them together, or feed one into the other.", ins: IN, outs: OUT, buttons: ["loop1", "stop1", "clear1", "loop2", "stop2", "clear2"],
    params: LP(1).concat(LP(2), [{ id: "link", name: "Link", opts: ["Off", "Footswitches", "Controls", "Both"] }, { id: "wait", name: "Wait for the loop to come round", opts: OFFON }, { id: "sync", name: "Follow the tempo", opts: OFFON }, { id: "spread", name: "Spread the effects", opts: OFFON }, { id: "tail", name: "Effects ring out", opts: OFFON, def: 1 }, DRY]),
    create: function (sr, env) {
      var A = new Looper(sr), B = new Looper(sr), two = [A, B], MAX = 60 * sr, lat = 0, said = 0, Q = null, bpm = 100, beat = 0, od1 = 0, od2 = 0, hs = new Float32Array(1024), hw = 0, sg = 0, on = { a: 0, b: 0 };
      function say() { said = 1e9; }
      function doLoop(l) { if (l.st === "empty") { l.wipe(); l.st = "rec"; } else if (l.st === "rec") { if (Q && Q.sync > .5) { var b = 60 / bpm * sr, n = Math.max(1, Math.round(l.n / b)) * b; while (n > MAX) n -= b; n = Math.round(n); l.goal = n; if (l.n >= n) { l.n = n; l.close(); } } else l.close(); } else if (l.st === "play") l.st = "dub"; else if (l.st === "dub") l.st = "play"; else { l.st = "play"; l.pos = l.st0; l.sl.p0 = l.sl.p1 = l.pos; } say(); }
      function doStop(l) { if (l.st === "rec") { l.close(); l.st = "stop"; } else if (l.len) l.st = "stop"; say(); }
      // Wait: the first recordings line up with the loop already playing; overdubs wait for their own loop; stop and start for the longer one
      function ref(l, what) { var o = l === A ? B : A, op = o.len && (o.st === "play" || o.st === "dub"); if (l.st === "empty" || l.st === "rec") return op ? o : null; if (what === "stop" || l.st === "stop") return op ? (l.st === "stop" || o.len >= l.len ? o : l) : l.st === "stop" ? null : l; return l; }
      function press(l, what) { if (Q && Q.wait > .5) { var r = ref(l, what); if (r) { l.want = l.want ? null : { what: what, r: r }; say(); return; } } (what === "stop" ? doStop : doLoop)(l); }
      function go(l, what) { press(l, what); if (Q && (Math.round(Q.link) & 1) && l === A) { press(B, what); } }
      function one(l, k, x, y, ox, oy) {
        // ox, oy: the other looper. Leaves the loop in l.a, l.b and the direct sound in l.da, l.db
        var c = l === B && Q.link > 1.5 ? 1 : k, src = Math.round(Q["in" + k]), rx = (src !== 1 ? x : 0) + (src ? ox : 0), ry = (src !== 1 ? y : 0) + (src ? oy : 0), a = 0, b = 0, n = l.len, fxo = Q["fxon" + c] > .5, ty = Math.round(Q["fx" + c]), c1 = Q["ca" + c], c2 = Q["cb" + c], fL = fxo && Q["fl" + c] > .5, fD = fxo && Q["fd" + c] > .5; l.wrap = false;
        if (l.st === "rec") { var p = l.cell(l.n), j = l.n & 4095; p[0][j] = rx; p[1][j] = ry; l.n++; if (l.goal ? l.n >= l.goal : l.n >= MAX) l.close(); }
        else if (n) {
          if (l.tail >= 0) { var f = l.tail / l.X, h = l.tail; p = l.cell(h); p[0][h] = p[0][h] * f + rx * (1 - f); p[1][h] = p[1][h] * f + ry * (1 - f); if (++l.tail >= l.X) l.tail = -1; }   // the note that was sounding runs into the start
          var run = l.st !== "stop"; l.g = clamp(l.g + (run ? 1 : -1) / l.X, 0, 1); l.od = clamp(l.od + (l.st === "dub" ? 1 : -1) / l.X, 0, 1);
          if (l.g > 0) {
            var sp = l.sp, stre = fL && ty === 0, adv = stre ? sp * Math.pow(4, c2 * 2 - 1) : sp, slon = Q["slon" + c] > .5, S = n, s0 = 0;
            if (slon) { var ln = Q["slen" + c]; if (Q.sync > .5) { var bt = 60 / bpm * sr, m = Math.max(1, Math.round(n / bt)); S = Math.min(n, Math.max(1, Math.round(ln * m)) * n / m); } else S = Math.max(sr * .02, n * Math.pow(ln, 1.7)); s0 = Q["sst" + c] * (Q.sync > .5 ? n : n - S); }
            if (stre) { // grains at the loop's own speed, their starting place moving on at another
              var G = l.sl, dd = sp; if (G.i >= G.H) { G.p0 = G.p1 + dd * G.H; G.H = Math.round(sr * .012 * Math.pow(Math.max(2, n * .45 / (sr * .012)), c1)); G.p1 = l.pos; G.i = 0; } var u = Math.sin((G.i + .5) / G.H * HP); u *= u; a = l.at(0, G.p0 + dd * G.i) * (1 - u) + l.at(0, G.p1 + dd * G.i) * u; b = l.at(1, G.p0 + dd * G.i) * (1 - u) + l.at(1, G.p1 + dd * G.i) * u; G.i++; }
            else { a = l.at(0, l.pos); b = l.at(1, l.pos); if (l.jx > 0) { u = l.jx / l.X; a = a * (1 - u) + l.at(0, l.jp) * u; b = b * (1 - u) + l.at(1, l.jp) * u; l.jp += sp; l.jx--; } }
            if (l.od > 0) { var stp = Math.abs(adv), w = Math.min(1, stp), q = Math.max(1, Math.round(stp)), dr = adv < 0 ? -1 : 1, kp = 1 - (1 - Q["fade" + k]) * l.od * w, ip = (Math.floor(l.pos) - Math.round(dr * lat * stp)) % n; if (ip < 0) ip += n; while (q--) { p = l.cell(ip); j = ip & 4095; p[0][j] = soft(p[0][j] * kp + rx * l.od * w); p[1][j] = soft(p[1][j] * kp + ry * l.od * w); ip += dr; if (ip >= n) ip = 0; else if (ip < 0) ip = n - 1; } }
            l.pos += adv; var rel = l.pos - s0; if (S >= n) { if (l.pos >= n) { l.pos -= n; l.wrap = true; } else if (l.pos < 0) { l.pos += n; l.wrap = true; } }
            else { if (rel >= n) rel -= n; if (rel < 0 && adv > 0 && rel + n < S) rel += n; if (rel >= S || rel < 0) { l.jp = l.pos; l.jx = Math.min(l.X, Math.floor(S / 4)); l.pos = s0 + (adv > 0 ? 0 : S - 1); l.wrap = true; if (stre) l.sl.i = 1e9; } if (l.pos >= n && s0 + S <= n) l.pos -= n; }
            a *= l.g; b *= l.g;
          }
        }
        a *= Q["lvl" + k]; b *= Q["lvl" + k]; var dl = Q.dry > .5 ? 0 : Q["dir" + k], da = x * dl, db = y * dl;
        var ea = 0, eb = 0, any = ty > 0 && (fL || fD); l.ty = any ? ty : l.ty || 0;
        if (any) { if (fL) { ea += a; eb += b; a = b = 0; } if (fD) { ea += da; eb += db; da = db = 0; } }
        if (any || (Q.tail > .5 && l.ty === 3)) { l.fx.run(any ? ty : 3, ea, eb, c1, c2, any ? 1 : 0); ea = l.fx.a; eb = l.fx.b; } else ea = eb = 0;
        if (fD && ty === 0) { l.fx.live(x * dl, y * dl, c1, c2); ea = l.fx.a; eb = l.fx.b; if (Q["sum" + c] < .5) da = db = 0; }
        l.ea = ea; l.eb = eb; l.a = a; l.b = b; l.da = da; l.db = db; if (stre && l.g > 0) { l.ea = a; l.eb = b; l.a = l.b = 0; }
      }
      A.ea = A.eb = B.ea = B.eb = 0;
      return {
        message: function (m) { if (m.lat != null) lat = m.lat; if (!m.do) return; if (m.do === "stop") { if (A.len || A.st === "rec") doStop(A); if (B.len || B.st === "rec") doStop(B); A.want = B.want = null; return; } var l = /2$/.test(m.do) ? B : A, w = m.do.slice(0, -1); if (m.up) return; if (w === "clear" || (w === "stop" && m.hold)) { l.clr = true; if (l === A && Q && Math.round(Q.link) & 1) B.clr = true; } else if (!m.hold) go(l, w); },
        process: function (I, O, P, n, T) {
          Q = P; bpm = T.bpm; var bt0 = Math.floor(T.beat), nb = bt0 !== beat; beat = bt0; var i;
          for (i = 0; i < 2; i++) { var l = two[i], c = i && P.link > 1.5 ? 1 : i + 1, w = P["spon" + c] > .5 ? SPD[Math.round(P["speed" + c])][1] : 1; if (w !== l.sp && (P.sync < .5 || nb)) l.sp = w; l.fx.tune(Math.round(P["fx" + c]), P["ca" + c], P["cb" + c]); if (l.clr && !(l.g > 0 && l.st !== "stop")) { l.wipe(); l.clr = false; l.want = null; say(); } else if (l.clr) l.st = l.st === "rec" ? "rec" : "stop"; if (l.clr && l.st === "rec") { l.wipe(); l.clr = false; l.want = null; } }
          for (var s = 0; s < n; s++) {
            var x = I.L[s], y = I.R[s], ax = A.a + A.ea, ay = A.b + A.eb; one(A, 1, x, y, B.a + B.ea, B.b + B.eb); one(B, 2, x, y, ax, ay);
            for (i = 0; i < 2; i++) { l = two[i]; if (l.want && l.want.r.wrap) { var q = l.want; l.want = null; (q.what === "stop" ? doStop : doLoop)(l); } }
            var ea = A.ea + B.ea, eb = A.eb + B.eb; sg += ((P.spread > .5 ? 1 : 0) - sg) * .001; hs[hw & 1023] = eb; var eb2 = hs[(hw - Math.round(.013 * sr)) & 1023]; hw++; if (sg > .001) { var md = (ea + eb) * .5, dl2 = (ea + eb2) * .5; ea = ea * (1 - sg) + (md + dl2 * .8) * sg; eb = eb * (1 - sg) + (md - dl2 * .8) * sg; }
            O.L[s] = A.a + B.a + A.da + B.da + ea; O.R[s] = A.b + B.b + A.db + B.db + eb;
          }
          said += n; if (said > sr / 14) { said = 0; env.post({ loops: two.map(function (l, i) { var pk = []; if (l.st === "rec" || l.len) { var N = l.st === "rec" ? l.n : l.len; for (var j = 0; j < 80; j++) { var m = 0; for (var h = 0; h < 10; h++) { var z = Math.floor((j + h / 10) * N / 80); m = Math.max(m, Math.abs(l.rd(0, z))); } pk.push(Math.round(m * 1000) / 1000); } } var c = i && P.link > 1.5 ? 1 : i + 1; return { st: l.st, len: (l.st === "rec" ? l.n : l.len) / sr, pos: l.len ? l.pos / l.len : 0, want: !!l.want, peaks: pk, speed: l.sp }; }) }); }
        }
      };
    } });
  globalThis.FxMood = { RATES: RATES, snap: snap, step: step, TAPE: TAPE, STR: STR, DIVS: DIVS, slip: slip, HM: HM, TL: TL, PT: PT, SPD: SPD };
  if (typeof module === "object" && module.exports) module.exports = globalThis.FxMood;
})();
