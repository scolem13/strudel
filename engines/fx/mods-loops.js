// mods-loops.js: three pedals about loops and memory (format: MODULES.md; what they copy, control by control: based-on/).
//   livingloop  Living Loop: a looper with a steady record head and a play head that two modifiers can pull away from it; eight layers
//               { do: "rec" | "right" | "undo" | "redo" | "delete" | "modA" | "modB" | "stop" }; { save: slot } posts { chunk } per layer;
//               { load: { len, layers: [Float32Array], count } }
//   memorydelay Memory: an echo of up to 60 s behind a three-minute tape of everything played  { do: "loop" | "scan" | "tap" | "clear" | "stop" }
//   threeheads  Three Heads: delay with a free read head / a slicing sampler / a clip under three heads  { do: "soft" } down, { up } let go
// The first two share Play, the head with its modifiers; the third has only plain heads. The loop itself is mono, as in the pedals; your own
// sound goes through in stereo.
(function () {
  "use strict";
  var F = globalThis.FxCore, D = globalThis.FxDsp; if (!F && typeof require === "function") { F = require("./core.js"); D = require("./dsp.js"); }
  var IN = [{ id: "L", name: "Left" }, { id: "R", name: "Right", normal: "L" }], OUT = [{ id: "L", name: "Left" }, { id: "R", name: "Right" }];
  function lim(x) { var a = x < 0 ? -x : x; return a <= .9 ? x : (x < 0 ? -1 : 1) * (.9 + .4 * Math.tanh((a - .9) / .4)); }   // tape gets louder only so far
  function hash(n) { var x = Math.imul(n | 0, 374761393) + 668265263 | 0; x = Math.imul(x ^ (x >>> 13), 1274126177); return ((x ^ (x >>> 16)) >>> 0) / 4294967296; }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }

  // ---- what a modifier's knob (-1..1, 0 = noon) means. The ends are the manuals'; the curves between are ours unless a step is named there
  var STEP = [.25, .375, .5, .75, 1, 1.5, 2, 3, 4], TRIM = [1, .75, .5, .375, .25, .125, .0625, .03125];
  function sgn(k) { return k < 0 ? -1 : 1; }
  var K = {
    smooth: function (k) { return 2 * k; },                                                                       // stopped at noon, double speed at both ends
    stepped: function (k) { return sgn(k) * STEP[Math.round(Math.abs(k) * 8)]; },                                 // .25x at noon, 4x at the ends: octaves and fifths
    steppedStop: function (k) { return Math.abs(k) < .06 ? 0 : sgn(k) * STEP[Math.round((Math.abs(k) - .06) / .94 * 8)]; },   // the echo's: stopped at noon
    chroma: function (k) { var a = Math.abs(k) * 2; return a < .25 ? 0 : sgn(k) * Math.pow(2, Math.round(12 * Math.log2(Math.max(.5, a))) / 12); },
    fifths: function (k) { var a = Math.abs(k) * 2, b = 0, m = 9; [.5, .75, 1, 1.5, 2].forEach(function (r) { var e = Math.abs(Math.log2(Math.max(a, .01) / r)); if (e < m) { m = e; b = r; } }); return sgn(k) * b; },
    stretch: function (k) { return Math.pow(4, k); },                                                             // four times slower, four times faster
    pitch: function (k) { return Math.pow(2, Math.round(k * 36) / 12); },                                         // three octaves each way, in semitones
    trim: function (k, L) { var f = 1 - .97 * Math.abs(k); return Math.max(f, 200 / L); },
    trimStep: function (k) { return TRIM[Math.round(Math.abs(k) * 7)]; },
    stutter: function (k, L, sr) { var top = Math.min(2 * sr, L / 2); return Math.max(64, top * Math.pow(Math.min(1, .012 * sr / top), Math.abs(k))); },
    lp: function (k) { return 18000 * Math.pow(140 / 18000, -k); }, hp: function (k) { return 25 * Math.pow(5000 / 25, k); },
    stopT: function (k) { return .04 + 7 * k * k; }
  };
  var NAME = { smooth: "Smooth speed", stepped: "Stepped speed", steppedStop: "Stepped speed", chroma: "Chromatic speed", dropper: "Dropper", trimStep: "Stepped trimmer", trim: "Smooth trimmer", pitch: "Pitcher", stutter: "Stutter", scramble: "Scrambler", filter: "Filter", stretch: "Stretcher", stopper: "Stopper", swapper: "Swapper", age: "Old tape" };
  // a modifier's setting in words, for the page
  function words(kind, k) {
    var a = Math.abs(k), pc = Math.round(a * 100) + "%", v;
    if (kind === "smooth" || kind === "stepped" || kind === "steppedStop" || kind === "chroma") { v = K[kind](k); return Math.abs(v) < .01 ? "stopped" : Math.abs(v).toFixed(2) + "× " + (v < 0 ? "backwards" : "forwards"); }
    if (kind === "stretch") return a < .02 ? "nothing" : k < 0 ? (1 / K.stretch(k)).toFixed(1) + "× slower, pitch kept" : K.stretch(k).toFixed(1) + "× faster, pitch kept";
    if (kind === "pitch") { v = Math.round(k * 36); return v ? (v > 0 ? "up " : "down ") + Math.abs(v) + " semitones" : "nothing"; }
    if (kind === "trim" || kind === "trimStep") { v = kind === "trim" ? 1 - .97 * a : K.trimStep(k); return v > .99 ? "nothing" : "keeps " + (v * 100).toFixed(v < .1 ? 1 : 0) + "%, cuts the " + (k < 0 ? "end" : "start"); }
    if (kind === "filter") return a < .03 ? "nothing" : k < 0 ? "keeps the lows under " + Math.round(K.lp(k)) + " Hz" : "keeps the highs over " + Math.round(K.hp(k)) + " Hz";
    if (kind === "stutter") return (k < 0 ? "repeats what just passed" : "repeats what comes next") + ", " + (a < .05 ? "longest" : pc + " of the way to shortest");
    if (kind === "stopper") return (k < 0 ? "tape stop" : "fade out") + " in " + K.stopT(k).toFixed(1) + " s";
    if (kind === "swapper") return a < .08 ? "loop silent while you record" : k < 0 ? "loop silent while you play, sensitivity " + pc : "loop comes back " + (.1 + 3.9 * a).toFixed(1) + " s after you play";
    if (kind === "age") return a < .02 ? "nothing" : pc + (k < 0 ? ", no hiss" : ", with hiss");
    return a < .03 ? "nothing" : (k < 0 ? "random, " : "a pattern, ") + pc;
  }
  var MA = ["smooth", "dropper", "trimStep", "trim", "chroma", "pitch", "stutter"], MB = ["stepped", "scramble", "filter", "stretch", "stopper", "swapper"], MH = [null, "steppedStop", "age", "trimStep", "smooth", "filter", "dropper"];
  globalThis.FxLoops = { K: K, words: words, NAME: NAME, A: MA, B: MB, H: MH };

  // ---- a modifier's knob moved by itself: once (ramp) or back and forth (bounce). m runs 0..1 from the knob's place to the end of its range
  function Ramp() { this.ph = 0; this.m = 0; this.mode = 0; this.r = D.Rnd(77); this.st = 0; }
  // secs: one way for a ramp, there and back for a bounce. shape: 0 triangle, 1 random steps, 2 square
  Ramp.prototype.block = function (mode, secs, shape, n, sr) {
    if (mode !== this.mode) { this.mode = mode; this.ph = 0; this.st = this.r(); } if (!mode) { this.m = 0; return 0; }
    this.ph += n / sr / Math.max(.02, secs); if (mode === 1) { this.ph = Math.min(1, this.ph); return this.m = this.ph; }
    if (this.ph >= 1) { this.ph -= Math.floor(this.ph); this.st = this.r(); } return this.m = shape === 1 ? this.st : shape === 2 ? (this.ph < .5 ? 0 : 1) : 1 - Math.abs(2 * this.ph - 1);
  };
  // the value a ramped knob has now; top: towards the maximum, else the minimum; rev: from there to the knob
  function ramped(v, lo, hi, m, top, rev, share) { var e = top ? hi : lo; if (rev) m = 1 - m; return v + (e - v) * m * share; }

  // ---- the play head. rd(p): the loop at place p (0..L; the owner decides what lies outside). The owner's record head w is always steady.
  // With no time modifier the play head sits on w. Every jump is a 5 ms cross-fade between the old place and the new.
  function Play(sr, rd) {
    var me = this; this.sr = sr; this.rd = rd; this.x = 0; this.ox = 0; this.f = 0; this.v = 1; this.X = Math.round(.005 * sr); this.away = false; this.off = 0; this.xs = false;
    this.flt = new D.Svf(sr); this.flt.set(1000, .8); this.wow = new D.Wow(sr, 9); this.al = new D.Svf(sr); this.ah = new D.Svf(sr); this.rnd = D.Rnd(31); this.fol = new D.Follow(sr, .003, .06); this.nz = 0;
    this.str = new D.Stretch(sr, function (p) { return rd(p + me.off); }, null, .07); this.str2 = new D.Stretch(sr, function (p) { return rd(p + me.off); }, null, .07); this.oS = false; this.s1 = this.s2 = this.o1 = this.o2 = 1; this.dg = 1; this.dt = 1; this.dc = .01; this.ds = -1; this.ss = -1; this.jumped = false; this.b = 0; this.cap = null; this.sv = 1; this.sg = 1; this.mute = 1; this.hold = 0;
    this.none(); this.age = 0; this.hiss = 1; this.ended = false;
  }
  Play.prototype.none = function () { this.spd = 1; this.sr2 = 1; this.pit = 1; this.useS = false; this.ta = 0; this.tb = 1; this.drop = 0; this.scr = 0; this.fk = 0; this.stut = null; this.stop = null; this.swap = null; this.time = false; };
  // one modifier, for this block. L: loop length in samples
  Play.prototype.add = function (kind, k, L) {
    if (kind === "smooth" || kind === "stepped" || kind === "steppedStop" || kind === "chroma") { this.spd *= K[kind](k); this.time = true; }
    else if (kind === "trim" || kind === "trimStep") { var t = kind === "trim" ? K.trim(k, L) : Math.max(K.trimStep(k), 200 / L); if (t < .999) { if (k < 0) this.tb = t; else this.ta = 1 - t; this.time = true; } }
    else if (kind === "stretch") { this.sr2 = K.stretch(k); this.useS = true; this.time = true; }
    else if (kind === "pitch") { this.pit = K.pitch(k); if (Math.abs(this.pit - 1) > 1e-6) this.useS = true; }
    else if (kind === "stutter") { this.stut = k; this.time = true; }
    else if (kind === "scramble") { if (Math.abs(k) >= .03) { this.scr = k; this.time = true; } }
    else if (kind === "dropper") this.drop = Math.abs(k) < .03 ? 0 : k;
    else if (kind === "filter") { this.fk = Math.abs(k) < .03 ? 0 : k; if (this.fk) this.flt.set(k < 0 ? K.lp(k) : K.hp(k), .8); }
    else if (kind === "stopper") { this.stop = k; if (k < 0) this.time = true; }
    else if (kind === "swapper") this.swap = k;
    else if (kind === "age") { this.age = Math.abs(k) < .02 ? 0 : Math.abs(k); this.hiss = k > 0 ? 1 : 0; }
  };
  Play.prototype.ready = function () { if (this.stut === null) this.cap = null; if (this.stop === null) { this.sv = 1; this.sg = 1; } if (this.age) { this.al.set(17000 * Math.pow(2200 / 17000, this.age), .7); this.ah.set(20 + 160 * this.age, .7); } this.go = this.spd < 0 ? -1 : 1; this.ended = false; };
  // a stretched head that is left goes on in str2 while it fades
  Play.prototype.jump = function (p) { this.ox = this.x; this.ov = this.lastV; this.f = 1; this.x = p; this.oS = this.xs; if (this.xs) { var t = this.str; this.str = this.str2; this.str2 = t; this.o1 = this.s1; this.o2 = this.s2; } this.xs = false; };
  // the stretcher begins exactly at p, so nothing jumps when it comes in
  Play.prototype.begin = function (p, pitch) { this.xs = true; this.str.seek(p); this.str.p[1] = p - this.str.H * pitch; };
  // the loop's place 0 has moved by d samples (a new pass of an echo, a new size): keep the fading head where it was
  Play.prototype.rebase = function (d) { this.ox += d; this.x += d; if (this.useS) { this.str.pos += d; this.str.p[0] += d; this.str.p[1] += d; } };
  // w: record head 0..L; wrapped: it has just come round; reset: the play head starts again with it; ring: place L is place 0, no join to hide.
  // key: how loud the player is; rec: recording now
  Play.prototype.run = function (w, L, wrapped, reset, ring, key, rec) {
    var y, v = 1, sr = this.sr, a = this.ta * L, b = this.tb * L, H;
    if (!this.time) { if (this.away) { this.jump(w); this.away = false; } else if (wrapped && !ring) { this.ox = this.x + 1; this.ov = 1; this.f = 1; this.x = w; } else this.x = w; }
    else {
      if (!this.away) { this.away = true; this.b = w; }
      if (this.stop !== null && this.stop < 0) { this.sv = Math.max(0, this.sv - 1 / (K.stopT(this.stop) * sr)); }
      v = this.spd * this.sv; if (!this.useS) this.x += v;
      if (this.stut !== null) { H = K.stutter(this.stut, L, sr); if (this.cap === null) { this.cap = this.x; if (this.stut < 0) this.jump(this.go > 0 ? this.cap - H : this.cap); } a = this.stut < 0 ? this.cap - H : this.cap; b = a + H; reset = false; ring = false; }
      else if (this.scr) {
        // the loop in pieces: at each edge some go somewhere else. Pattern: the same choice every time round
        var n = this.scr < 0 ? -this.scr : this.scr, N = Math.round(4 + 28 * n * n), s = Math.floor(w / L * N); this.b += v; this.b -= Math.floor(this.b / L) * L; if (reset) { this.b = this.go > 0 ? 0 : L; reset = false; }
        if (s !== this.ss) { this.ss = s; var h = this.scr > 0 ? hash(s * 31 + 7) : this.rnd(), g = this.scr > 0 ? hash(s * 57 + 3) : this.rnd(); if (h < .12 + .88 * n) { this.jump(Math.floor(g * N) * L / N + (this.go < 0 ? L / N : 0)); this.jumped = true; } else if (this.jumped) { this.jump(this.b); this.jumped = false; } } ring = true; a = 0; b = L;
      }
      if (reset) this.jump(this.go > 0 ? a : b - 1);
      else if (this.x >= b || this.x < a) { this.ended = true; var W = b - a, q = a + ((this.x - a) % W + W) % W; if (ring && W >= L - 1) { var dd = q - this.x; this.x = q; if (this.useS) { this.str.pos += dd; this.str.p[0] += dd; this.str.p[1] += dd; } } else this.jump(q); }
    }
    if (this.age) { this.off = this.wow.run(this.age, this.age) - (this.age * this.age * .013 + this.age * this.age * .0006) * sr; } else this.off = 0;
    if (this.useS && (this.time || this.pit !== 1)) {
      this.s1 = v * this.sr2; this.s2 = (this.spd === 0 ? 1 : this.spd) * this.pit * (this.sv || .001); if (!this.xs) this.begin(this.x, this.s2); if (!this.time && Math.abs(this.str.pos - this.x) > 4) this.str.pos = this.x;
      y = this.str.run(this.s1, this.s2); if (this.time) this.x = this.str.pos;
    } else { if (this.xs) this.jump(this.x); y = this.rd(this.x + this.off); if (v < .025 && v > -.025) y *= Math.abs(v) * 40; }
    if (this.f > 0) { var f = this.f, c = .5 - .5 * Math.cos(Math.PI * f); y = y * (1 - c) + (this.oS ? this.str2.run(this.o1, this.o2) : this.rd(this.ox + this.off)) * c; this.ox += this.ov == null ? 1 : this.ov; this.f -= 1 / this.X; }
    this.lastV = v; this.v = v;
    // ---- what does not touch time
    if (this.drop) { var k = Math.abs(this.drop), M = Math.max(1, Math.round(L / (sr * (.34 * (1 - k) + .028)))), i = Math.floor(w / L * M); if (i !== this.ds) { this.ds = i; var pt = this.drop > 0, u = pt ? hash(i * 13 + 5) : this.rnd(), z = pt ? hash(i * 29 + 11) : this.rnd(), e = pt ? hash(i * 41 + 17) : this.rnd(); this.dt = u < .14 + .56 * k ? .45 * (1 - k) * z : 1; this.dc = 1 - Math.exp(-1 / (sr * (e < .5 ? Math.min(.03, L / M / sr / 5) : .0012))); } } else this.dt = 1;
    this.dg += (this.dt - this.dg) * this.dc; y *= this.dg;
    if (this.fk) { this.flt.run(y); y = this.fk < 0 ? this.flt.lp : this.flt.hp; }
    if (this.stop !== null && this.stop >= 0) { this.sg = Math.max(0, this.sg - 1 / (K.stopT(this.stop) * sr)); y *= this.sg * this.sg; }
    var lev = this.fol.run(key), m = 1, mc = .004; if (this.swap !== null) { var sk = this.swap, sa = Math.abs(sk); if (sa < .08) m = rec ? 0 : 1; else if (sk < 0) { m = lev > .25 * Math.pow(.012, sa) ? 0 : 1; mc = .0012; } else { if (lev > .012) this.hold = 1; else this.hold = Math.max(0, this.hold - 1 / (sr * (.1 + 3.9 * sa))); m = 1 - this.hold; } }
    this.mute += (m - this.mute) * (m < this.mute ? .006 : mc); y *= this.mute;
    if (this.age) { var A = this.age; this.al.run(y); this.ah.run(this.al.lp); y = this.ah.hp; y = Math.tanh(y * (1 + A)) / (1 + A * .75); if (this.hiss) { this.nz += ((this.rnd() - .5) - this.nz) * .5; y += this.nz * .03 * A * A * this.hiss; } }
    return y;
  };
  function peaks(buf, N, len, n) { var a = []; for (var i = 0; i < n; i++) { var m = 0, st = Math.max(1, Math.floor(len / n / 48)); for (var j = Math.floor(i * len / n), e = Math.floor((i + 1) * len / n); j < e; j += st) { var x = buf[j % N]; if (x < 0) x = -x; if (x > m) m = x; } a.push(Math.round(m * 100) / 100); } return a; }
  function modName(k) { return k ? NAME[k] : "Off"; }
  function twoway(id, name, def, o) { return Object.assign({ id: id, name: name, opts: ["Off", "On"], def: def || 0 }, o || {}); }
  var DRY = { id: "dry", name: "Dry sound", opts: ["On", "Off"], ui: "hide" };
  function rampParams(targets, shapes) { return [{ id: "rmode", name: "Knobs that move", opts: ["Off", "Ramp once", "Back and forth"] }, { id: "rsecs", name: "Ramp time", min: .1, max: 60, def: 4, curve: "log", unit: "s" }].concat(shapes, [{ id: "rtop", name: "Moves toward", opts: ["Minimum", "Maximum"], def: 1 }, { id: "rrev", name: "Starts at", opts: ["The knob", "The far end"] }], targets.map(function (t) { return twoway("r_" + t[0], "Moves " + t[1]); })); }

  // ======== Living Loop
  var MAX = 32, LAY = 8;
  F.define({ id: "livingloop", name: "Living Loop", group: "pedal", about: "A looper whose loop you can bend while it plays. In Additive mode the bends are recorded into it.", ins: IN, outs: OUT,
    buttons: ["rec", "right", "undo", "redo", "delete", "modA", "modB"],
    params: [{ id: "mode", name: "Mode", opts: ["Normal", "Additive", "Sampler"], redraw: true }, { id: "volume", name: "Loop volume", min: 0, max: 2, def: 1 }, { id: "layers", name: "Layers", min: 1, max: LAY, step: 1, def: LAY, fmt: function (v) { return String(Math.round(v)); }, ui: "hide" }, { id: "repeats", name: "Repeats", def: 1 }, { id: "stability", name: "Old tape", def: 0 },
      { id: "kindA", name: "Modifier A", opts: MA.map(modName), ui: "radio" }, { id: "knobA", name: "Knob A", min: -1, max: 1, def: .5 }, { id: "kindB", name: "Modifier B", opts: MB.map(modName), ui: "radio" }, { id: "knobB", name: "Knob B", min: -1, max: 1, def: .5 },
      { id: "noise", name: "Tape hiss", def: .6 }, { id: "after", name: "After the first recording", opts: ["Play", "Keep adding"] }, { id: "assist", name: "Additive: loop starts again with the recording", opts: ["Yes", "No"] }, DRY]
      .concat(rampParams([["layers", "layers"], ["repeats", "repeats"], ["knobA", "knob A"], ["stability", "old tape"], ["knobB", "knob B"]], [{ id: "rshape", name: "Path", opts: ["Smooth", "Random steps"] }, { id: "rwig", name: "Distance", opts: ["Whole way", "A little"] }, { id: "rsync", name: "Ramp in time", opts: ["Free", "4 loops", "2 loops", "1 loop", "1/2 loop", "1/4 loop", "1/8 loop"] }])),
    create: function (sr, env) {
      var N = Math.round(MAX * sr), S = [], len = 0, st = "empty", w = 0, vi = 0, top = 0, count = 0, cnt = 0, rb = null, ro = null, rx = 0, g = 0, once = 0, seam = 0, X = Math.round(.006 * sr), lat = 0, one = false, mA = false, mB = false, hA = false, hB = false, job = null, lastLay = -1, said = 0, save = null, dirty = 0, out = 0, was = 0, vol = 1, dryG = null, latched = 0, P0 = null, wrapped = false, trig = false, ramp = new Ramp(), full = false, spare = null, late = false;
      var pl = new Play(sr, function (p) { if (!rb) return 0; p -= Math.floor(p / len) * len; var i = Math.floor(p), f = p - i, y; if (i >= len) i -= len; if (f < 1e-6) y = rb[i]; else y = D.herm(rb[i ? i - 1 : len - 1], rb[i], rb[i + 1 < len ? i + 1 : 0], rb[(i + 2) % len], f); if (rx > 0 && ro) { var z = ro[i]; y += (z - y) * rx; } return y; });
      function buf(i) { return S[i] || (S[i] = new Float32Array(N + 8)); }
      function view(i) { g = 0; if (job) copy(1e9); ro = rb; rb = S[i]; vi = i; rx = 1; dirty = 1; }
      function copy(n) { while (n > 0 && job) { var k = Math.min(n, job.left, len - job.i); job.to.set(job.from.subarray(job.i, job.i + k), job.i); job.i = (job.i + k) % len; job.left -= k; n -= k; if (job.left <= 0) { if (job.show) rb = job.to; job = null; } } }
      function copyTo(from, to, show) { job = { from: from, to: to, i: ((w - lat - 512) % len + len) % len, left: len, show: show }; if (len < 4 * X) copy(1e9); }
      // Additive: what is heard comes from the loop as it was when this pass began, what is recorded goes to a copy; they change places each time round.
      // Otherwise a slowed loop would hear itself being slowed
      function turn() { if (job) copy(1e9); var old = rb; var b = spare || new Float32Array(N + 8); if (!hears(rb)) spare = null; else spare = rb; rb = S[vi]; S[vi] = b; if (b === rb) S[vi] = b = new Float32Array(N + 8); copyTo(rb, b, false); copy(lat + 1024); ro = old; rx = 1; late = w < lat; if (!late) heal(rb); }
      // the start of a finished pass followed the pass before it, not its own end: bend it to meet the end
      function heal(b) { var d = 2 * b[len - 1] - b[len - 2] - b[0]; for (var i = 0; i < X; i++) { var e = 1 - i / X; b[i] += d * e * e * e; } }
      function hears(b) { return S.indexOf(b) < 0; }
      function dubOn() {
        if (count >= 16 && vi === LAY - 1) { full = true; return; } if (job) copy(1e9);
        // each overdub is a new layer on a copy of the one below; from the eighth on they share one
        if (vi < LAY - 1) { var from = S[vi]; vi++; count = vi; copyTo(from, buf(vi), !P0 || P0.mode < .5); } else { count++; if (P0 && P0.mode > .5) turn(); } top = vi; st = "dub"; full = false; dirty = 1;
      }
      function dubOff() { if (st === "dub") st = "play"; once = 0; dirty = 1; }
      function begin() { job = null; buf(0); rb = null; len = 0; cnt = 0; vi = top = count = 0; st = "rec"; g = 0; full = false; dirty = 1; pl.away = false; pl.f = 0; }
      function close() { len = Math.max(cnt, 4 * X, 64); len = Math.min(len, N); rb = S[0]; ro = null; w = 0; seam = X; st = "play"; pl.x = 0; pl.f = 0; pl.away = false; dirty = 1; count = 0; if (P0 && P0.after > .5 && P0.mode < 1.5) dubOn(); }
      function del() { job = null; len = 0; st = "empty"; rb = ro = null; vi = top = count = 0; once = 0; g = 0; dirty = 1; full = false; }
      function start() { if (!pl.time && rb) pl.jump(0); w = 0; wrapped = true; trig = true; st = "play"; }
      function samp() { return P0 && P0.mode > 1.5; }
      function say(now) {
        if (!now && ++said < sr / 128 / 14) return; said = 0; var m = { state: st, len: len / sr, pos: (st === "rec" ? cnt : w) / sr, play: len ? ((pl.x % len) + len) % len / len : 0, layer: len ? vi + 1 : 0, top: len ? top + 1 : 0, count: count, one: one, once: once > 0, a: mA, b: mB, full: full }; if (dirty) { dirty = 0; m.peaks = len && rb ? peaks(rb, N, len, 160) : []; } env.post(m);
      }
      return {
        message: function (m) {
          if (m.lat != null) lat = Math.max(0, Math.round(m.lat)); if (m.save != null) { if (len) { copy(1e9); save = { slot: m.save, i: 0, k: 0 }; } return; }
          if (m.load) { var q = m.load; del(); len = Math.min(N, q.len | 0); if (len < 64) { len = 0; return; } q.layers.slice(0, LAY).forEach(function (x, i) { buf(i).set(x.subarray(0, len)); }); top = vi = Math.min(LAY, q.layers.length) - 1; count = Math.max(top, q.count | 0); rb = S[vi]; w = 0; st = "stop"; seam = 0; dirty = 1; say(1); return; }
          var d = m.do; if (!d) return;
          if (d === "modA" || d === "modB") { var A = d === "modA", on = A ? mA : mB; if (m.hold) { if (!on) { if (A) mA = true; else mB = true; } if (A) hA = true; else hB = true; } else if (m.up) { if (A) { if (hA) mA = false; hA = false; } else { if (hB) mB = false; hB = false; } } else if (A) mA = !on; else mB = !on; }
          else if (d === "rec") {
            if (samp()) { if (m.up) { if (st === "rec") close(); } else if (!m.hold) { if (st === "rec") close(); else begin(); } }
            else if (m.hold) { if (len && st !== "rec") { if (st === "stop") start(); if (st !== "dub") dubOn(); if (st === "dub") once = len; } }
            else if (!m.up) { if (st === "empty") begin(); else if (st === "rec") close(); else if (st === "stop") start(); else if (st === "dub") dubOff(); else dubOn(); }
          } else if (d === "right") { if (samp()) { if (m.hold) one = !one; else if (!m.up && len) start(); } else if (!m.hold && !m.up && len) { dubOff(); st = "stop"; } else if (!m.hold && !m.up && st === "rec") { close(); st = "stop"; } }
          else if (d === "stop") { if (st === "rec") close(); dubOff(); if (len) st = "stop"; }
          else if (d === "undo") { dubOff(); if (len && vi > 0) view(vi - 1); } else if (d === "redo") { dubOff(); if (len && vi < top) view(vi + 1); } else if (d === "delete") del();
          say(1);
        },
        process: function (I, O, P, n, T) {
          P0 = P; var add = P.mode > .5 && P.mode < 1.5, kA = MA[Math.round(P.kindA)], kB = MB[Math.round(P.kindB)], ky = Math.round(P.rsync), secs = ky && len ? len / sr * [0, 4, 2, 1, .5, .25, .125][ky] : P.rsecs, m = ramp.block(Math.round(P.rmode), secs, Math.round(P.rshape), n, sr), sh = P.rwig > .5 ? .15 : 1, mv = P.rmode > .5;
          function R(id, lo, hi) { return mv && P["r_" + id] > .5 ? ramped(P[id], lo, hi, m, P.rtop > .5, P.rrev > .5, sh) : P[id]; }
          // the Layers knob sleeps until it is moved
          var ly = Math.round(R("layers", 1, LAY)); if (lastLay < 0) lastLay = ly; if (ly !== lastLay) { lastLay = ly; if (len && st !== "dub" && Math.min(ly - 1, top) !== vi) view(Math.max(0, Math.min(ly - 1, top))); }
          var rep = R("repeats", 0, 1), k = rep >= .995 ? 1 : rep; pl.none(); if (len) { if (mA) pl.add(kA, R("knobA", -1, 1), len); if (mB) pl.add(kB, R("knobB", -1, 1), len); } pl.age = R("stability", 0, 1); if (pl.age < .01) pl.age = 0; pl.hiss = P.noise * 1.6; pl.ready();
          if (job) copy(65536); if (dryG === null) { dryG = P.dry > .5 ? 0 : 1; vol = P.volume; } var Lo = O.L, Ro = O.R;
          for (var s = 0; s < n; s++) {
            var l = I.L[s], r = I.R[s], x = (l + r) * .5, y = 0; if (rx > 0) rx -= 1 / X;
            if (st === "rec") { S[0][cnt++] = x * Math.min(1, cnt / 48); if (cnt >= N) close(); }
            else if (len && (st === "play" || st === "dub" || out > 0)) {
              // the join: what came just after the end is faded into the start
              if (seam > 0) { var q = X - seam, e = q / X; if (q < len) S[0][q] = S[0][q] * e + x * (1 - e); seam--; if (vi > 0 && !job && q < len) S[vi][q] = S[0][q]; }
              var on = st !== "stop", rst = wrapped && (trig || (add && P.assist < .5)); y = pl.run(w, len, wrapped, rst, true, x, st === "dub"); trig = false;
              if (pl.ended && one && samp() && on) { pl.ended = false; st = "stop"; dirty = 1; }
              g += ((st === "dub" ? 1 : 0) - g > 0 ? 1 : -1) / X; g = clamp(g, 0, 1);
              if (g > 0) { var B = job ? job.to : S[vi], h = B[w], z = add ? y * k : h * k; B[w] = lim(h + (z - h) * g); var u = w - lat; u -= Math.floor(u / len) * len; B[u] = lim(B[u] + x * g); if (late && w < lat) rb[u] = lim(rb[u] + x * g); }
              if (late && w >= lat) { late = false; if (rb !== S[vi]) heal(rb); }
              out = clamp(out + (on ? 1 : -1) / X, 0, 1); y *= out; wrapped = false; was = y; if (++w >= len) { w = 0; wrapped = true; if (one && samp() && !pl.time && on) { st = "stop"; dirty = 1; } if (st === "dub") { dirty = 1; if (add) turn(); } }
              if (g <= 0 && st !== "dub" && !job && rb !== S[vi]) { if (hears(rb)) spare = rb; ro = rb; rb = S[vi]; rx = 1; }
              if (once > 0 && --once === 0) { st = "play"; dirty = 1; if (add) { mA = mB = false; } }
            } else out = 0;
            if (st === "rec" || !out) { was *= .985; y = was; }   // whatever was cut off dies away in a few ms
            vol += (P.volume - vol) * .002; dryG += ((P.dry > .5 ? 0 : 1) - dryG) * .002; y *= vol; Lo[s] = l * dryG + y; Ro[s] = r * dryG + y;
          }
          if (save) { var c = Math.min(65536, len - save.i); env.post({ chunk: { slot: save.slot, layer: save.k, from: save.i, len: len, layers: top + 1, count: count, sr: sr, data: S[save.k].slice(save.i, save.i + c) } }); save.i += c; if (save.i >= len) { save.i = 0; if (++save.k > top) save = null; } }
          say();
        }
      };
    } });

  // ======== Memory
  var MEM = 180, ECHO = 60;
  F.define({ id: "memorydelay", name: "Memory", group: "pedal", about: "An echo that remembers the last three minutes you played, and can go back and echo those.", ins: IN, outs: OUT,
    buttons: ["loop", "scan", "tap", "clear"],
    params: [{ id: "on", name: "Pedal", opts: ["Off", "On"], def: 1, ui: "hide" }, { id: "level", name: "Level", def: .7 }, { id: "repeats", name: "Repeats", def: .45 }, { id: "size", name: "Size", min: .05, max: ECHO, def: .6, curve: "log", unit: "s" },
      { id: "mod", name: "Modifier", opts: MH.map(modName), ui: "radio" }, { id: "modify", name: "Modify", min: -1, max: 1, def: .5 }, { id: "spread", name: "Spread", def: 0 }, { id: "scan", name: "Scan", def: 0 },
      { id: "route", name: "Where the modifier goes", opts: ["In: builds up", "Out: every echo alike", "Feed: all back to the start"], ui: "radio" }, { id: "manual", name: "Scan moves", opts: ["By itself", "By hand"] }, twoway("collect", "Collect"), twoway("wipe", "Only the memory"), { id: "latch", name: "Loop button", opts: ["While held", "Stays on"] },
      twoway("always", "Record when off"), twoway("trails", "Echoes ring on when off"), { id: "memdry", name: "Hear the memory itself", opts: ["Off", "While scanning", "On"], def: 1 }, DRY]
      .concat(rampParams([["repeats", "repeats"], ["size", "size"], ["modify", "modify"], ["spread", "spread"], ["scan", "scan"]], [{ id: "rshape", name: "Path", opts: ["Smooth", "Random steps", "Two places"] }])),
    create: function (sr, env) {
      var NM = Math.round(MEM * sr), M = new Float32Array(NM), NE = Math.round((ECHO * 2 + 1) * sr), E = new Float32Array(NE), mt = 0, filled = 0, et = 0, c = 0, Dn = 0, froz = false, fp = 0, wrapped = false, scanNow = false, taps = -1, now = 0, tapD = 0, sizeK = -1, wetP = 0, said = 0, ramp = new Ramp(), rnd = D.Rnd(303), dry = null, og = 1, lev = null, pk = new Float32Array(MEM), clr = 0;
      var e0 = 0, auto0 = 0, spr0 = 0; function re(i) { i = Math.floor(i); if (i < e0 || i > et) return 0; return E[i % NE]; }
      var pl = new Play(sr, function (p) { var a = c - Dn + p, i = Math.floor(a), f = a - i; if (f < 1e-6) return re(i); return D.herm(re(i - 1), re(i), re(i + 1), re(i + 2), f); });
      // reading the memory d samples ago, through two overlapped windows whose place is only renewed at their start: still, the sound is untouched;
      // moving, it is a cloud of what it passes
      var W = 2048; function Tap() { this.i = 0; this.a = this.b = 0; this.d = 0; this.moving = 0; }
      Tap.prototype.run = function (d) { if (this.i >= W / 2) { this.i = 0; this.a = this.b; this.b = Math.max(0, Math.round(d)); } if (Math.abs(d - this.d) > .5) this.moving = 1; else this.moving *= .9999; this.d = d; var g = .5 - .5 * Math.cos(2 * Math.PI * (this.i + .5) / W); this.i++; return mem(this.b) * g + mem(this.a) * (1 - g); };
      function mem(d) { if (d >= filled) return 0; var i = mt - 1 - d; if (i < 0) i += NM; return M[i]; }
      var tA = new Tap(), tB = new Tap(), rawD = 0, rawO = 0, rawX = 0, auto = { on: false, d: 0, to: 0, t: 0, from: 0, tm: 1, hold: 0, wait: sr }, ap = [new Float32Array(347), new Float32Array(911)], ai = [0, 0], fh = new D.Svf(sr), fl = new D.Svf(sr); fh.set(240, .7); fl.set(5200, .7);
      function smear(x) { for (var j = 0; j < 2; j++) { var b = ap[j], i = ai[j], z = b[i], y = z - .55 * x; b[i] = x + .55 * y; ai[j] = (i + 1) % b.length; x = y; } fh.run(x); fl.run(fh.hp); return fl.lp; }
      // a knob's place in the memory: quarter echoes near by, whole echoes further off, so it stays in time with Size
      function place(k, Dl) { if (k < .015) return 0; var d = Math.pow(k, 2.5) * NM, q = d < 4 * Dl ? Dl / 4 : Dl; d = Math.max(q, Math.round(d / q) * q); while (d > NM - W && d > q) d -= q; return Math.round(Math.min(d, NM - W)); }
      function wander(k, Dl) {
        var a = auto; if (k < .015) { a.on = false; a.d = 0; a.wait = sr * .3; return 0; }
        if (!a.on) { a.d = 0; if (--a.wait <= 0) go(); }
        else if (a.t < a.tm) { a.t++; var f = a.t / a.tm; f = f * f * (3 - 2 * f); a.d = a.from + (a.to - a.from) * f; if (a.t >= a.tm) a.d = a.to; }
        else if (--a.hold <= 0) { if (k > .985) go(); else { a.on = false; a.d = 0; a.wait = sr * (1 + 14 * (1 - k) * (.4 + rnd())); } }
        function go() { var far = Math.min(filled, place(k, Dl) || Dl), u = Math.max(1, Math.floor(far / Dl)); a.from = a.d; a.to = Math.round(Math.min(far, Math.max(1, Math.ceil(rnd() * u)) * Dl)); if (a.to >= filled - W) a.to = Math.max(0, filled - 2 * W); a.t = 0; a.tm = Math.round(sr * (.35 + 1.2 * rnd())); a.hold = Math.round(clamp(Dl * (1 + Math.floor(rnd() * 4)), .5 * sr, 9 * sr)); a.on = true; }
        return a.d;
      }
      function clear() { filled = 0; mt = 0; e0 = et; pk.fill(0); froz = false; wetP = 0; pl.f = 0; pl.away = false; auto.on = false; auto.d = 0; }
      function say() { if (++said < sr / 128 / 14) return; said = 0; var o = [], back = Math.min(NM - W, auto0 + spr0); for (var i = 0; i < MEM; i++) { var j = Math.floor(mt / sr) - i; if (j < 0) j += MEM; o.push(i * sr < filled ? Math.round(pk[j] * 100) / 100 : 0); } env.post({ size: Dn / sr, scan: auto0 / sr, spread: spr0 ? back / sr : 0, filled: filled / sr, loop: froz, scanning: auto.on || scanNow, mem: o, taps: tapD > 0 }); }
      return {
        message: function (m) { var d = m.do; if (d === "clear") clr = 1; else if (d === "stop") { froz = false; scanNow = false; } else if (d === "scan") scanNow = !m.up; else if (d === "loop") { if (m.up) { if (!this.latch) thaw(); } else if (this.latch && froz) thaw(); else freeze(); } else if (d === "tap" && !m.up && !m.hold) { var t = now; if (taps >= 0 && t - taps < ECHO * sr && t - taps > .05 * sr) { tapD = Math.round(t - taps); sizeK = -2; } taps = t; } },
        latch: false,
        process: function (I, O, P, n, T) {
          this.latch = P.latch > .5; if (clr) { clear(); clr = 0; } if (dry === null) { dry = P.dry > .5 ? 0 : 1; lev = P.level; og = P.on > .5 ? 1 : 0; }
          var m = ramp.block(Math.round(P.rmode), P.rsecs, Math.round(P.rshape), n, sr), mv = P.rmode > .5; function R(id, lo, hi) { return mv && P["r_" + id] > .5 ? ramped(P[id], lo, hi, m, P.rtop > .5, P.rrev > .5, 1) : P[id]; }
          var on = P.on > .5, always = P.always > .5, feed = P.route > 1.5, inn = P.route < .5, wipe = P.wipe > .5, coll = P.collect > .5 && (on || !always), rep = R("repeats", 0, 1), man = P.manual > .5, sz;
          if (!on && always) rep = Math.min(rep, .7); if (!on && !coll && !always && !(P.trails > .5) && filled) clear();
          if (mv && P.r_size > .5) { var tt = ramped(F.toPos({ min: .05, max: ECHO, curve: "log" }, P.size), 0, 1, m, P.rtop > .5, P.rrev > .5, 1); sz = .05 * Math.pow(ECHO / .05, tt); tapD = 0; } else { sz = P.size; if (sizeK === -2) sizeK = P.size; if (tapD && Math.abs(P.size - sizeK) > 1e-6) tapD = 0; if (tapD) sz = tapD / sr; else sizeK = P.size; }
          size(Math.round(clamp(sz, .05, ECHO) * sr));
          pl.none(); pl.age = 0; var kind = MH[Math.round(P.mod)]; if (kind) pl.add(kind, R("modify", -1, 1), Dn); pl.ready();
          var ks = scanNow ? 1 : R("scan", 0, 1), dA0 = man && !scanNow ? place(ks, Dn) : 0, kp = R("spread", 0, 1), dS = place(kp, Dn), run = on || always || (coll && P.trails > .5), md = Math.round(P.memdry), fbk = rep >= .995 ? 1 : rep, two = dS > 0;
          for (var s = 0; s < n; s++) {
            var l = I.L[s], r = I.R[s], x = (l + r) * .5, y = 0, raw; now++;
            if (run) { var z = x + (feed ? wetP * fbk * (two ? .62 : 1) : 0); if (coll && filled >= NM) z += M[mt]; z = lim(z); M[mt] = z; var sec = Math.floor(mt / sr); if (mt % sr < 1) pk[sec] = 0; if (z > pk[sec]) pk[sec] = z; if (++mt >= NM) mt = 0; if (filled < NM) filled++; }
            var dA = man && !scanNow ? dA0 : wander(ks, Dn), a = run || filled ? tA.run(dA) : 0, b = two ? tB.run(Math.min(NM - W, dA + dS)) : 0, live = on || !(P.trails > .5), ein = (on || always ? a + b : 0);
            // the echo: a tape of passes, each Dn long. The record head writes this pass while the play head reads the one before
            if (!wipe) {
              if (froz) { if (++fp >= Dn) { fp = 0; wrapped = true; } y = pl.run(fp, Dn, wrapped, wrapped, false, x, false); wrapped = false; }
              else {
                var ph = et - c; if (ph >= Dn) { c += Dn; ph -= Dn; pl.rebase(-Dn); wrapped = true; } y = pl.run(ph, Dn, false, wrapped, false, x, false); wrapped = false;
                raw = re(et - rawD); if (rawX > 0) { raw += (re(et - rawO) - raw) * rawX; rawX -= 1 / 480; }
                E[et % NE] = lim(ein + (feed ? 0 : (inn ? y : raw) * fbk)); et++;
              }
            }
            var mdg = wipe || md === 2 ? 1 : md === 1 ? Math.min(1, Math.max(dA > 0 || man && dA0 > 0 ? tA.moving : 0, two ? tB.moving : 0)) : 0, mm = 0; if (mdg > .001) mm = ((dA > 0 ? a : 0) + b) * mdg * .8;
            var wet = y + mm; wetP = feed ? smear(wet) : 0;
            og += ((on || P.trails > .5 ? 1 : 0) - og) * .002; lev += (P.level - lev) * .002; dry += ((P.dry > .5 ? 0 : 1) - dry) * .002; wet *= lev * og; O.L[s] = l * dry + wet; O.R[s] = r * dry + wet;
          }
          auto0 = dA0 || auto.d; if (!(man && !scanNow) && ks < .015) auto0 = 0; spr0 = dS; say();
        }
      };
      function size(d) { if (d === Dn) return; if (!Dn) { Dn = d; rawD = d; c = et; return; } var oc = c, od = Dn; rawO = rawD; rawX = 1; rawD = d; Dn = d; if (froz) { if (fp >= Dn) fp %= Dn; } else c = et - ((et - oc) % Dn); pl.rebase((oc - od) - (c - Dn)); pl.away = true; if (!pl.time) { pl.jump(froz ? fp : et - c); pl.away = false; } }
      function freeze() { if (froz || !Dn) return; var oc = c; froz = true; c = et; fp = 0; pl.rebase(oc - c); pl.jump(0); }
      function thaw() { if (!froz) return; froz = false; pl.jump(0); c = et; }
    } });

  // ======== Three Heads
  var LEN = [8, 4, 2, 1, .5, .25, .125, .0625, .03125, .015625];
  function dirs(q, k) { return q < .5 ? 2 * k : q < 1.5 ? (Math.abs(k) < .02 ? K.chroma(.25 * sgn(k)) : K.chroma(Math.max(.25, Math.abs(k)) * sgn(k))) : K.fifths(k); }
  function speedWords(v) { v = Math.round(v * 200) / 100; return Math.abs(v) < .01 ? "still" : Math.abs(v).toFixed(2) + (v < 0 ? "× back" : "×"); }
  globalThis.FxLoops.dirs = dirs; globalThis.FxLoops.LEN = LEN;
  F.define({ id: "threeheads", name: "Three Heads", group: "pedal", about: "Eight seconds of tape read by heads you steer: an echo at any speed, a sample in random slices, or one clip at three speeds.", ins: IN, outs: OUT, buttons: ["soft"],
    params: [{ id: "mode", name: "Mode", opts: ["1 Echo", "2 Slices", "3 Three heads"], redraw: true, ui: "radio" }, { id: "mix", name: "Mix", def: .5 }, { id: "quant", name: "Speeds", opts: ["Free", "Semitones", "Fifths and octaves"] },
      { id: "dir1", name: "Head 1", min: -1, max: 1, def: .5, fmt: speedWords }, { id: "dir2", name: "Head 2", min: -1, max: 1, def: 1, fmt: speedWords }, { id: "dir3", name: "Head 3", min: -1, max: 1, def: -.25, fmt: speedWords },
      { id: "len", name: "Length", opts: LEN.map(function (x) { return x >= 1 ? x + " s" : Math.round(x * 1000) + " ms"; }), def: 3 }, { id: "fbk", name: "Feedback", def: .4 },
      { id: "slice", name: "Slice length", min: .02, max: 4, def: .25, curve: "log", unit: "s" }, { id: "rand", name: "Random", def: .5 }, { id: "heads", name: "Heads playing", opts: ["1", "2", "3"], def: 2 },
      { id: "lfoRate", name: "Sway speed", min: .05, max: 12, def: .5, curve: "log", fmt: function (v) { return v.toFixed(2) + " a second"; } }, { id: "lfoDepth", name: "Sway depth", def: 0 }, { id: "lp", name: "Feedback tone", min: 200, max: 18000, def: 18000, curve: "log", unit: "Hz" },
      { id: "sens", name: "Jump when you play", def: 0 }, { id: "dist", name: "Jump distance", def: .5 },
      { id: "vol1", name: "Head 1 level", def: 1 }, { id: "vol2", name: "Head 2 level", def: 1 }, { id: "vol3", name: "Head 3 level", def: 1 }, { id: "stepRate", name: "Step speed", min: .2, max: 12, def: 2, curve: "log", fmt: function (v) { return v.toFixed(1) + " a second"; } }, { id: "stepVar", name: "Step distance", def: .5 }, { id: "stepHeads", name: "Heads that step", opts: ["None", "3", "2 and 3", "All"] },
      { id: "keep", name: "Changing mode or length", opts: ["Clears the tape", "Keeps the tape"] }, DRY],
    create: function (sr, env) {
      var N = 8 * sr, H4 = 4 * sr, X = Math.round(.003 * sr), B = new Float32Array(N), B2 = new Float32Array(N), w = 0, mode = -1, li = -1, H = [], hold = false, down = -1, st = "empty", n0 = 0, len = 0, cnt = 0, wr = 0, seam = 0, seamB = null, g = 0, sl = 0, sp = 0, now = 0, lf = 0, fst = 0, armed = true, fol = new D.Follow(sr, .002, .08), rnd = D.Rnd(55), flt = new D.Svf(sr), said = 0, flash = 0, stepT = 0, stepV = [0, 0, 0], loopLen = 0, dry = null, mixS = null, fw = 1, og = 0, P0 = null, play = B, rec = B, stale = false, i; flt.set(18000, .7);
      for (i = 0; i < 3; i++) H.push({ x: 0, ox: 0, f: 0, v: 1, vol: 1, g: i ? 0 : 1 });
      function rd(b, p, L) { p -= Math.floor(p / L) * L; var i = Math.floor(p), f = p - i; if (i >= L) i = 0; if (f < 1e-6) return b[i]; return D.herm(b[i ? i - 1 : L - 1], b[i], b[i + 1 < L ? i + 1 : 0], b[(i + 2) % L], f); }
      function jump(h, p) { h.ox = h.x; h.f = 1; h.x = p; }
      function get(h, b, L, v) { h.x += v; if (h.x >= L || h.x < 0) h.x -= Math.floor(h.x / L) * L; var y = rd(b, h.x, L); if (h.f > 0) { h.ox += v; y += (rd(b, h.ox, L) - y) * h.f; h.f -= 1 / X; } var a = Math.abs(v); return a < .02 ? y * a * 50 : y; }
      function wipe() { B.fill(0); B2.fill(0); play = rec = B; len = 0; loopLen = 0; st = "empty"; w = 0; H.forEach(function (h) { h.x = 0; h.f = 0; }); }
      function L1() { var top = loopLen && P0.keep > .5 ? loopLen : N; return Math.max(64, Math.round(top / Math.pow(2, Math.round(P0.len)))); }
      function finish() { var max = mode === 1 && !(P0.keep > .5) ? H4 : N, first = st === "rec"; if (first) { len = Math.max(4 * X, Math.min(cnt, max)); seam = X; seamB = rec; play = rec; H.forEach(function (h) { h.x = 0; h.f = 0; }); sl = 0; loopLen = len; } st = "play"; }
      function say() { if (++said < sr / 128 / 14) return; said = 0; var L = mode === 0 ? L1() : len; env.post({ state: mode === 0 ? (hold ? "hold" : "run") : st, mode: mode, len: L / sr, w: mode === 0 ? w / L : st === "rec" ? cnt / N : wr / Math.max(1, len), heads: H.map(function (h) { return L ? ((h.x % L) + L) % L / L : 0; }), speeds: H.map(function (h) { return h.v; }), on: H.map(function (h) { return h.g > .5; }), flash: flash > 0, peaks: L ? peaks(play, N, st === "rec" ? N : L, 120) : [] }); }
      return {
        message: function (m) {
          var d = m.do; if (d === "stop") { if (mode > 0) { st = "empty"; if (!P0 || P0.keep < .5) len = 0; } hold = false; return; } if (d !== "soft" || !P0) return;
          if (!m.up) { if (m.hold) return; down = now; if (mode === 0) { hold = true; trigger(); } else if (st === "empty") { st = "rec"; cnt = 0; rec = play = B; if (P0.keep > .5 || mode === 2) len = 0; } else if (st === "play") { if (mode === 1 && P0.keep < .5) { rec = play === B ? B2 : B; cnt = 0; st = "new"; } else { wr = mode === 1 ? 0 : wr; st = "dub"; } } }
          else { var tap = down >= 0 && now - down < .22 * sr; down = -1; if (mode === 0) { hold = false; return; } if (tap && st !== "empty") { st = "empty"; len = 0; rec = play = B; return; }   // a quick tap stops and forgets
            if (st === "new") { len = Math.max(4 * X, Math.min(cnt, H4)); play = rec; seam = X; seamB = rec; loopLen = len; sl = 0; st = "play"; } else if (st === "rec") finish(); else if (st === "dub") st = "play"; }
        },
        process: function (I, O, P, n, T) {
          P0 = P; var md = Math.round(P.mode), q = P.quant, s, j, h, v; if (dry === null) { dry = P.dry > .5 ? 0 : 1; mixS = P.mix; }
          if (md !== mode) { var was = mode; mode = md; hold = false; down = -1; if (was >= 0) { if (P.keep < .5) wipe(); else if (md === 0) { w = 0; } else { if (was === 0) { len = loopLen || L1(); st = "play"; } else if (len) st = "play"; else st = "empty"; if (play !== B) { B.set(B2); } play = rec = B; H.forEach(function (h) { h.f = 0; if (len) h.x %= len; }); } } li = -1; }
          var L = mode === 0 ? L1() : len; if (mode === 0 && li !== L) { if (li > 0 && P.keep < .5) { B.fill(0); } li = L; w %= L; H[0].x %= L; play = B; }
          var act = mode === 2 ? Math.round(P.heads) + 1 : 1, D1 = [P.dir1, P.dir2, P.dir3], VL = [P.vol1, P.vol2, P.vol3], sh = Math.round(P.stepHeads), thr = P.sens < .02 ? 9 : .3 * Math.pow(.01, P.sens); if (mode === 0) flt.set(P.lp, .7);
          for (s = 0; s < n; s++) {
            var l = I.L[s], r = I.R[s], x = (l + r) * .5, y = 0; now++; if (flash > 0) flash--;
            if (mode === 0) {
              var e = fol.run(x); if (armed && e > thr) { armed = false; trigger(); } else if (e < thr * .7) armed = true;
              lf += P.lfoRate / sr; if (lf >= 1) lf -= 1; if (s % 16 === 0) { v = P.dir1; if (P.lfoDepth > .004) v = clamp(v + P.lfoDepth * Math.sin(2 * Math.PI * lf), -1, 1); H[0].v = dirs(q, v); }
              // read, then write: a head at normal speed on the same spot hears what was there one length ago
              y = get(H[0], B, L, H[0].v); var gap = Math.abs(H[0].x - w); if (gap > L / 2) gap = L - gap; if (H[0].v !== 1 && gap < X) y *= .25 + .75 * gap / X; fw += ((hold ? 0 : 1) - fw) * .01; var fb = y * P.fbk; if (P.lp < 17500) { flt.run(fb); fb = flt.lp; } B[w] += (lim(x + fb) - B[w]) * fw; if (++w >= L) w = 0; og = 1;
            } else {
              if (seam > 0) { var u = X - seam; if (u < len) seamB[u] = seamB[u] * u / X + x * (1 - u / X); seam--; }
              var max = mode === 1 && P.keep < .5 ? H4 : N;
              if (st === "rec" || st === "new") { var i = cnt % max; rec[i] = cnt < max ? x * Math.min(1, cnt / 48) : lim(rec[i] + x); cnt++; }
              g = clamp(g + (st === "dub" ? 1 : -1) / X, 0, 1); if (len) { if (g > 0) play[wr] = lim(play[wr] + x * g); if (++wr >= len) wr = 0; }
              og = clamp(og + (len && (st === "play" || st === "dub" || st === "new") ? 1 : -1) / X, 0, 1);
              if (len && og > 0) {
                if (mode === 1) { h = H[0]; h.v = dirs(q, P.dir1); var S = Math.max(2 * X, Math.min(len, P.slice * sr)); if (sl <= 0) { sl = S; var a = P.rand * rnd() * (len - 1); jump(h, h.v < 0 ? (a + S) % len : a); } sl -= Math.max(.02, Math.abs(h.v)); y = get(h, play, len, h.v); }
                else {
                  if (++stepT >= sr / P.stepRate) { stepT = 0; for (j = 0; j < 3; j++) stepV[j] = (rnd() * 2 - 1) * P.stepVar; }
                  for (j = 0; j < 3; j++) { h = H[j]; if (s % 16 === 0) h.v = dirs(q, sh && j >= 3 - sh ? clamp(D1[j] + stepV[j], -1, 1) : D1[j]); h.g += ((j < act ? 1 : 0) - h.g) * .002; h.vol += (VL[j] - h.vol) * .002; var z = get(h, play, len, h.v); y += z * h.g * h.vol; } y *= act > 1 ? 1 / Math.sqrt(act) : 1;
                } y *= og;
              }
            }
            mixS += (P.mix - mixS) * .002; dry += ((P.dry > .5 ? 0 : 1) - dry) * .002; O.L[s] = l * (1 - mixS) * dry + y * mixS; O.R[s] = r * (1 - mixS) * dry + y * mixS;
          }
          say();
        }
      };
      function trigger() { var L = L1(); jump(H[0], (w + P0.dist * L) % L); flash = sr * .12; }
    } });
  if (typeof module === "object" && module.exports) module.exports = globalThis.FxLoops;
})();
