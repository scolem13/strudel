// mods-models-drive.js: Drive (overdrive, distortion, fuzz) and Compressor: a Model menu each (as mods-models.js). Load after core.js, dsp.js and mods-models.js.
// Sources and what is ours: based-on/models.md. Both are mono, as the pedals are.
// FxModels.drive.wave(P, hz, level, n) -> n points of one settled wave    FxModels.comp.note(P, n) -> { in, out } loudness of one plucked note, 1.5 s
// The compressor posts about 20 a second: { gr } in dB, how far it turns the sound down now.
(function () {
  "use strict";
  var F = globalThis.FxCore, D = globalThis.FxDsp, M = globalThis.FxModels; if (!F || !D || !M || F.types.drive) return;
  var TAU = 2 * Math.PI, OS = 4, TAPS = 64;
  function pct(v) { return Math.round(v * 100) + "%"; }
  function amt(id, name, d, o) { return Object.assign({ id: id, name: name, min: 0, max: 1, def: d, fmt: pct }, o || {}); }
  var INS = [{ id: "L", name: "Left" }, { id: "R", name: "Right", normal: "L" }], OUTS = [{ id: "L", name: "Left" }, { id: "R", name: "Right" }];
  // ---------- parts ----------
  function Lp(sr) { this.sr = sr; this.y = 0; this.a = 1; } Lp.prototype.hz = function (f) { this.a = 1 - Math.exp(-TAU * Math.min(f, this.sr * .45) / this.sr); return this; };
  Lp.prototype.run = function (x) { return this.y += (x - this.y) * this.a; }; Lp.prototype.hp = function (x) { return x - (this.y += (x - this.y) * this.a); };
  // a pair of diodes: finds v where u = v + R (is1 (e^(v/n) - 1) - is2 (e^(-v/n) - 1)). u: the voltage without the diodes. Newton from above, so it always lands
  function diode(u, R, is1, is2, n) {
    var neg = u < 0, a = neg ? -u : u, p = R * (neg ? is2 : is1), q = R * (neg ? is1 : is2), v = Math.min(a, n * Math.log(1 + a / p)); for (var i = 0; i < 4; i++) { var e = Math.exp(v / n), f = v + p * (e - 1) - q * (1 / e - 1) - a, d = 1 + (p * e + q / e) / n, s = f / d; v -= s; if (s < 1e-6 && s > -1e-6) break; } return neg ? -v : v;
  }
  var SI = 2.52e-9, SN = .0453, GE = 2e-7, GN = .0336;   // 1N4148 and 1N34A as the usual circuit models give them
  function rail(v, lo, hi) { return v > 0 ? hi * Math.tanh(v / hi) : -lo * Math.tanh(-v / lo); }   // a stage running out of supply, softly
  // rail() averaged over the step from the last value to this one (first-order antiderivative antialiasing): sharp corners fold back far less
  function Rail(lo, hi) { this.lo = lo; this.hi = hi; this.x = 0; this.F = 0; }
  Rail.prototype.run = function (v) { var h = v > 0 ? this.hi : this.lo, a = Math.abs(v) / h, f = h * h * (a + Math.log1p(Math.exp(-2 * a)) - Math.LN2), d = v - this.x, y = d > 1e-3 || d < -1e-3 ? (f - this.F) / d : rail((v + this.x) / 2, this.lo, this.hi); this.x = v; this.F = f; return y; };
  // four times the sample rate and back: one windowed sinc for both ways
  var FIR = (function () { var h = new Float64Array(TAPS), s = 0, i; for (i = 0; i < TAPS; i++) { var t = i - (TAPS - 1) / 2, w = .42 - .5 * Math.cos(TAU * (i + .5) / TAPS) + .08 * Math.cos(2 * TAU * (i + .5) / TAPS); h[i] = Math.sin(TAU * t * .42 / OS) / (Math.PI * t) * w; s += h[i]; } for (i = 0; i < TAPS; i++) h[i] /= s; return h; })();
  function Over(fn) { this.fn = fn; this.x = new Float64Array(TAPS / OS); this.y = new Float64Array(TAPS); this.i = 0; this.j = 0; }
  Over.prototype.run = function (v) {
    var K = TAPS / OS, x = this.x, y = this.y, p, k; this.i = (this.i + 1) % K; x[this.i] = v;
    for (p = 0; p < OS; p++) { var s = 0; for (k = 0; k < K; k++) s += x[(this.i - k + K) % K] * FIR[k * OS + p]; this.j = (this.j + 1) & (TAPS - 1); y[this.j] = this.fn(s * OS); }
    var o = 0; for (k = 0; k < TAPS; k++) o += y[(this.j - k) & (TAPS - 1)] * FIR[k]; return o;
  };
  M.parts = { Lp: Lp, Over: Over, Rail: Rail, rail: rail, diode: diode, OS: OS };
  // ---------- drive: one function per circuit, at the high rate; x in volts at the guitar's jack ----------
  function Drive(sr) {   // sr: the high rate
    var f = [], i, q = [new Rail(2.6, 4), new Rail(4, 4), new Rail(.28, 1.6), new Rail(.8, .42), new Rail(4, 4)]; for (i = 0; i < 12; i++) f.push(new Lp(sr)); var g = 1, t = .5, m = -1, R = 0, slew = 0, cap = 0, maxS = .3e6 / sr;
    function tone2(x, lo, hi, l, h) { return (1 - t) * f[l].hz(lo).run(x) + t * f[h].hz(hi).hp(x); }
    var C = [
      { set: function (d) { R = 51e3 + 500e3 * d; f[1].hz(720); f[2].hz(1 / (TAU * R * 51e-12)); f[3].hz(723); f[4].hz(3200); }, run: function (x) {   // Tube Screamer: the diodes sit in the feedback, and the clean sound is added to them
        var v = x + diode(f[2].run(f[1].hp(x)) * R / 4700, R, SI, SI, SN), l = f[3].run(v); return 1.7 * (l + f[4].run(v - l) * (.12 + 1.1 * t)); } },
      { set: function (d) { g = 1 + 99 * d * d; f[1].hz(300); f[2].hz(2200); f[3].hz(106); f[4].hz(4000); f[5].hz(400); R = d; }, run: function (x) {   // Klon: the driven sound and a clean one added up
        var y = diode(rail(f[2].run(f[1].hp(x)) * g * 1.6, 4, 4), 1000, GE, GE, GN), c = x * (1 - .55 * R) + f[3].run(x) * R, s = f[4].run(y) * 1.5 + c * 1.15, l = f[5].run(s); return 1.25 * (l + (s - l) * (.55 + 1.1 * t)); } },
      { set: function (d) { g = Math.pow(10, 26.5 * d / 20); f[1].hz(33); f[2].hz(72); }, run: function (x) {   // DS-1: a transistor, an op-amp, then diodes and a small capacitor to ground, worked out together
        var a = q[0].run(f[1].hp(x) * 56), b = q[1].run(a + (g - 1) * f[2].hp(a)); var k = 1 / (sr * 2200 * 1e-8); cap = diode((cap + k * b) / (1 + k), 2200 * k / (1 + k), SI, SI, SN); return 2.1 * tone2(cap, 234, 1063, 4, 5); } },
      { set: function (d) { g = .03 + .97 * d * d; f[1].hz(60); f[2].hz(1200); f[3].hz(60); f[4].hz(1200); f[5].hz(1200); f[8].hz(60); }, run: function (x) {   // Big Muff: two clipping stages, one after the other, dulled three times
        var a = f[5].run(q[4].run(f[1].hp(x) * 18)) * g, b = diode(f[2].run(f[3].hp(a) * 24), 47e3, SI, SI, SN), c = diode(f[4].run(f[8].hp(b) * 28), 47e3, SI, SI, SN); return 2.6 * tone2(c, 408, 1856, 6, 7); } },
      { set: function (d) { g = Math.pow(10, (12 + 34 * d) / 20); f[1].hz(31); f[2].hz(14); f[3].hz(9000); f[9].hz(8); }, run: function (x) {   // Fuzz Face: two transistors that run out at different heights; hard playing also shifts where they rest
        var v = f[2].hp(x), a = q[2].run((v - .55 * f[9].run(Math.abs(v))) * g), b = q[3].run(a * 2.4); return .75 * f[3].run(f[1].hp(b)); } },
      { set: function (d) { g = Math.pow(10, 67 * d / 20); f[1].hz(60); f[2].hz(1500); f[3].hz(Math.min(2e4, 4e6 / g)); f[4].hz(1 / (TAU * (1500 + 1e5 * Math.pow(1 - t, 2)) * 3.3e-9)); }, run: function (x) {   // RAT: far more gain than its slow op-amp can follow
        var h = f[1].hp(x), v = 4.5 * Math.tanh((x + (g - 1) * f[3].run(.35 * h + .65 * f[2].hp(h))) / 4.5), s = v - slew; slew += s > maxS ? maxS : s < -maxS ? -maxS : s; return .85 * f[4].run(diode(slew, 1000, SI, SI, SN)); } },
      { set: function (d) { R = 1e6 * Math.pow(1 - d, 2); g = 1 + 1e6 / (4700 + R); f[1].hz(1 / (TAU * (4700 + R) * 47e-9)); f[2].hz(Math.min(2e4, 1e6 / g)); f[3].hz(15900); f[4].hz(2500); }, run: function (x) {   // Distortion+: one op-amp and germanium
        var y = f[3].run(diode(rail(x + (g - 1) * f[2].run(f[1].hp(x)), 4, 4), 1e4, GE, GE, GN)), l = f[4].run(y); return 2.2 * (l + (y - l) * (.4 + 1.2 * t)); } },
      { set: function (d) { g = 80 * (.05 + .95 * d); f[1].hz(2600); f[2].hz(6000); f[3].hz(120); }, run: function (x) {   // Rangemaster: one germanium transistor that hardly hears the bass
        var y = rail(f[1].hp(x) * g, 1.3, 2.6); y = f[3].hp(y); var l = f[2].run(y); return .5 * (l + (y - l) * 2 * t); } }];
    this.set = function (P) { var k = Math.round(P.model); if (k !== m) { f.forEach(function (q) { q.y = 0; }); slew = cap = 0; m = k; } t = P.tone; C[m].set(P.gain); }; this.run = function (x) { return C[m].run(x) * MAKE[m]; };
  }
  var MAKE = [.45, .38, .5, .39, .6, .5, .7, 1];   // evens the eight out
  var VOLT = .7;   // the page's full scale is this many volts at the guitar
  M.drive = { wave: function (P, hz, level, n) { var d = new Drive(192000), N = Math.round(192000 / hz), T = Math.max(3, Math.round(hz * .06)), y = [], i; d.set(P); for (i = 0; i < N * T; i++) { var v = d.run(level * VOLT * P.guitar * Math.sin(TAU * i / N)); if (i >= N * (T - 1)) y.push(v); } return Array.from({ length: n }, function (_, k) { return y[Math.floor(k * N / n)]; }); } };
  F.define({ id: "drive", name: "Drive", group: "models", about: "The sound is made too big for the circuit, so its tops are cut off. Eight pedals, which cut in eight ways.",
    ins: INS, outs: OUTS,
    params: [{ id: "model", name: "Model", opts: ["Green overdrive (Tube Screamer)", "Clean and dirty mixed (Klon)", "Orange distortion (DS-1)", "Sustaining fuzz (Big Muff)", "Two-transistor fuzz (Fuzz Face)", "Hard distortion (RAT)", "Germanium distortion (Distortion+)", "Treble booster (Rangemaster)"], def: 0, redraw: true, ui: "select" },
      amt("gain", "Drive", .5), amt("tone", "Tone", .5), amt("guitar", "Guitar's volume", 1), { id: "level", name: "Level", min: 0, max: 2, def: 1, fmt: pct }],
    create: function (sr) {
      var c = new Drive(sr * OS), ov = new Over(function (v) { return c.run(v); }), Q = { model: -1 }, gt = new D.Smooth(sr, .02), lv = new D.Smooth(sr, .02), dc = 0, fade = 1, g = new D.Smooth(sr / 16, .03), t = new D.Smooth(sr / 16, .03);
      return { process: function (I, O, P, n) {
        var m = Math.round(P.model); if (m !== Q.model) { if (Q.model >= 0) fade = 0; Q.model = m; } gt.to(P.guitar); lv.to(P.level); g.to(P.gain); t.to(P.tone);
        for (var i = 0; i < n; i++) { if (!(i & 15)) { Q.gain = g.run(); Q.tone = t.run(); c.set(Q); } if (fade < 1) fade = Math.min(1, fade + 1 / (.015 * sr)); var y = ov.run(.5 * (I.L[i] + I.R[i]) * gt.run() * VOLT); dc += (y - dc) * 60 / sr; O.L[i] = O.R[i] = (y - dc) * lv.run() * fade; }
      } };
    } });

  // ---------- compressor ----------
  var RATIO = [4, 8, 12, 20];
  function Comp(sr) {
    var cv = 1, fa = 0, sl = 0, pk = 0, gr = 0, ms = 0, tc = new Lp(sr).hz(7000), hp = new Lp(sr).hz(60); this.gr = 0;
    this.run = function (x, P) {
      var m = P.model, y;
      if (m === 0) {   // OTA: listens to its own output; one capacitor lets it recover in about a second and a half, whatever you do
        var G = Math.pow(10, (6 + 28 * P.amount) / 20); y = x * G * cv; y = .9 * Math.tanh(y / .9); var o = Math.abs(y) / .3 - 1; if (o > 0) cv -= cv * Math.min(1, o * 1 / (.006 * sr)); cv += (1 - cv) / (1.5 * sr); this.gr = 20 * Math.log10(cv); return tc.run(hp.hp(y)) * .75;
      }
      if (m === 1) {   // light on a cell: quick to darken, half back quickly, the rest slowly, and slower the longer it was lit
        var c = .5 * fa + .5 * sl, k = 1 / (1 + c); y = x * k; pk = Math.max(Math.abs(y), pk * (1 - 1 / (.03 * sr))); var L = Math.max(0, pk * (.5 + 22 * P.amount * P.amount) - .3) * 2.2; fa += (L - fa) / ((L > fa ? .01 : .06) * sr); sl += (L - sl) / ((L > sl ? .35 : 2.2) * sr); this.gr = 20 * Math.log10(k); return y * (1 + 3 * P.amount);
      }
      var thr = -6 - 34 * P.amount, r = m === 2 ? RATIO[P.ratio] : 1 / Math.max(.02, 1 - P.hard), l;
      if (m === 2) l = 20 * Math.log10(Math.abs(x) + 1e-6); else { ms += (x * x - ms) / (.0347 * sr); l = 10 * Math.log10(ms + 1e-12) + 3; }   // FET: every peak. VCA: the average power, whose fall is 125 dB a second
      var w = l > thr ? (l - thr) * (1 - 1 / r) : 0, ta = m === 2 ? 2e-5 * Math.pow(40, 1 - P.attack) : .001, tr = m === 2 ? .05 * Math.pow(22, 1 - P.release) : .001; gr += (w - gr) * (1 - Math.exp(-1 / ((w > gr ? ta : tr) * sr))); this.gr = -gr;
      y = x * Math.pow(10, (-gr - thr * (1 - 1 / r) * .55) / 20); return m === 2 ? y + .12 * y * y / (1 + 4 * y * y) : y;
    };
  }
  function cq(P) { return { model: Math.round(P.model), amount: P.amount, ratio: Math.round(P.ratio), hard: P.hard, attack: P.attack, release: P.release }; }
  M.comp = { note: function (P, n) { var sr = 24000, c = new Comp(sr), q = cq(P), N = Math.floor(sr * 1.5 / n), a = [], b = []; for (var j = 0; j < n; j++) { var u = 0, v = 0; for (var i = 0; i < N; i++) { var t = (j * N + i) / sr, x = t < .1 ? 0 : .6 * Math.exp(-(t - .1) * 3) * Math.min(1, (t - .1) * 500) * Math.sin(TAU * 220 * t), y = c.run(x, q); u = Math.max(u, Math.abs(x)); v = Math.max(v, Math.abs(y)); } a.push(u); b.push(v); } return { in: a, out: b }; } };
  F.define({ id: "compmodel", name: "Compressor", group: "models", about: "It turns loud sounds down by itself, so quiet ones can come up. Four parts that can do the turning.",
    ins: INS, outs: OUTS.concat([{ id: "gr", name: "How far down", type: "cv" }]),
    params: [{ id: "model", name: "Model", opts: ["Pedal chip (Dyna Comp)", "Light cell (LA-2A)", "Transistor (1176)", "Volume chip (dbx 160)"], def: 0, redraw: true }, amt("amount", "Squeeze", .5), { id: "ratio", name: "Ratio", opts: ["4:1", "8:1", "12:1", "20:1"], def: 0 }, amt("hard", "Hardness", .75, { fmt: function (v) { return v > .97 ? "limit" : (1 / (1 - v)).toFixed(1) + ":1"; } }),
      amt("attack", "Attack", .5), amt("release", "Release", .5), amt("mix", "Mix", 1), { id: "level", name: "Level", min: 0, max: 2, def: 1, fmt: pct }],
    create: function (sr, env) {
      var c = new Comp(sr), last = -1, fade = 1, mx = new D.Smooth(sr, .02), lv = new D.Smooth(sr, .02), told = 0;
      return { process: function (I, O, P, n) {
        var q = cq(P); if (q.model !== last) { if (last >= 0) { fade = 0; c = new Comp(sr); } last = q.model; } mx.to(P.mix); lv.to(P.level);
        for (var i = 0; i < n; i++) { if (fade < 1) fade = Math.min(1, fade + 1 / (.02 * sr)); var x = .5 * (I.L[i] + I.R[i]), y = c.run(x, q), w = mx.run(); O.L[i] = O.R[i] = (x + (y - x) * w) * lv.run() * fade; O.gr[i] = Math.max(-1, c.gr / 24); }
        told += n; if (told > sr / 20) { told = 0; env.post({ gr: c.gr }); }
      } };
    } });
})();
