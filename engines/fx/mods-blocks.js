// mods-blocks.js: Four Blocks (format: MODULES.md; what it copies and how closely: based-on/four-blocks.md).
//   blkcharacter  Drive, Sweeten, Fuzz, Howl, Swell            blkmovement  Doubler, Vibrato, Phaser, Tremolo, Pitch
//   blkdiffusion  Cascade, Reels, Space, Collage, Reverse      blktexture   Filter, Squash, Cassette, Broken, Interference
//   blkcapture    up to 30 s held or looped: { do: "capture" } down, { do: "capture", up: true } let go; a short press clears it
//   fourblocks    all of them in any order, one Mix, recorded knob movements { do: "gesture" } (hold: delete all), { do: "bypass" } (twice quickly:
//                 everything), { do: "cal" } listens and sets the input level. Posts { on, all, order, rec, moves: { param: place }, cap, len, pos, level, cal }
// Inside, sounds are counted against the input level (H): 1 = as loud as that instrument normally gets. So the same numbers drive every block.
(function () {
  "use strict";
  var F = globalThis.FxCore, D = globalThis.FxDsp; if (typeof require === "function") { F = F || require("./core.js"); D = D || require("./dsp.js"); }
  var IN = [{ id: "L", name: "Left" }, { id: "R", name: "Right", normal: "L" }], OUT = [{ id: "L", name: "Left" }, { id: "R", name: "Right" }], TAU = Math.PI * 2, HP = Math.PI / 2, H = [.1, .22, .45, .9];
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function vol(v) { return v <= .5 ? 4 * v * v : Math.pow(10, (v - .5) * 1.2); }   // half way is unity; +12 dB at the top
  function lp1(sr, f) { return 1 - Math.exp(-TAU * f / sr); }
  function Wander(sr, seed) { this.sr = sr; this.r = D.Rnd(seed); this.p = 1; this.a = this.b = this.c = this.d = 0; this.v = 0; }
  Wander.prototype.run = function (hz) { this.p += hz * 2 / this.sr; if (this.p >= 1) { this.p -= Math.floor(this.p); this.a = this.b; this.b = this.c; this.c = this.d; this.d = this.r() * 2 - 1; } return this.v = D.herm(this.a, this.b, this.c, this.d, this.p); };
  // Every block: .set(fx, p, T) once a block of samples, .run(l, r) leaves .a .b. A new effect comes in through a short silence
  function Block() { this.fx = -1; this.want = -1; this.g = 1; this.a = this.b = 0; }
  Block.prototype.pick = function (fx) { this.want = fx; if (this.fx < 0) { this.fx = fx; } };
  Block.prototype.fade = function (sr) { if (this.want !== this.fx) { this.g -= 140 / sr; if (this.g <= 0) { this.g = 0; this.fx = this.want; if (this.clear) this.clear(); } } else if (this.g < 1) this.g = Math.min(1, this.g + 140 / sr); };
  function sub(C) { C.prototype = Object.create(Block.prototype); return C.prototype; }

  // ---------------------------------------------------------------- Character
  function Character(sr) { Block.call(this); this.sr = sr; this.c = [0, 1].map(function () { return { p: 0, lo: 0, pl: 0, hp: 0, sm: 0, dc: 0, dc2: 0, f: new D.Svf(sr) }; }); this.e = new D.Follow(sr, .004, .12); this.q = this.s = 0; this.sw = 0; this.up = false; this.wait = 0; this.t = new D.Smooth(sr, .02); this.m = new D.Smooth(sr, .02); this.v = new D.Smooth(sr, .02); this.k = lp1(sr, 650); this.kh = lp1(sr, 70); }
  var p = sub(Character);
  p.set = function (fx, P) { this.pick(fx); this.t.to(P.tilt); this.m.to(P.amount); this.v.to(vol(P.vol)); this.sens = Math.pow(2, (P.sens - .5) * 5); this.sn = P.sens; };
  function tube(x, b) { return Math.tanh(x + b); }
  p.run = function (l, r) {
    this.fade(this.sr); var fx = this.fx, t = this.t.run(), m = this.m.run(), v = this.v.run() * this.g, sr = this.sr; if (fx > 4) { this.a = l * this.g; this.b = r * this.g; return; }
    var tt = (t - .5) * 2, gl = Math.pow(10, -tt * .5), gh = Math.pow(10, tt * .5), nn = 1 / Math.sqrt((gl * gl + gh * gh) * .5), e = this.e.run((Math.abs(l) + Math.abs(r)) * .5 * this.sens), i, g, b, sq = 1; gl *= nn; gh *= nn;
    if (fx === 4) {   // Swell: a new note closes the volume, then opens it slowly
      var x = (Math.abs(l) + Math.abs(r)) * .5; this.q += (x - this.q) * 330 / sr; this.s += (x - this.s) * 13 / sr; if (this.wait > 0) this.wait--; var thr = .02 / this.sens, ta = .05 * Math.pow(44, m);
      if (!this.wait && this.q > thr && this.q > this.s * (2.3 - 1.1 * this.sn)) { this.up = true; this.shut = 1; this.wait = sr * .09; } if (this.shut) { this.sw -= 160 / sr * Math.max(.05, this.sw); if (this.sw < .004) { this.sw = 0; this.shut = 0; } } else if (this.up) { this.sw = Math.min(1, this.sw + 1 / (ta * sr)); if (this.s < thr * .6 && this.q < thr * .3) this.up = false; } else this.sw = Math.max(0, this.sw - 1 / (ta * .8 * sr)); sq = this.sw * this.sw * (3 - 2 * this.sw);
    }
    if (fx === 1) { var th = .7 * (1 - .8 * m), o = e > th ? Math.pow(e / th, -.75 * m) : 1; sq = o * (1 + 1.1 * m); }
    for (i = 0; i < 2; i++) {
      var c = this.c[i], y = i ? r : l, z; x = y;
      if (fx === 0) { g = (1 + 45 * m * m) * this.sens; b = .1 + .35 * m; c.hp += (x - c.hp) * this.kh * (1 + 3 * m); x = (x - c.hp) * g; c.pl += (x - c.pl) * this.k; x = c.pl * (1 - .35 * tt) + (x - c.pl) * (1 + .35 * tt); z = (tube((x + c.p) * .5, b) + tube(x, b)) * .5 - Math.tanh(b); c.p = x; c.sm += (z - c.sm) * (.62 - .3 * m); y = c.sm * .5 / Math.tanh(.5 * g) * (g > 1 ? 1 : 1) * (1 + .25 * m); }
      else if (fx === 1) { x *= sq; g = .35 + .75 * m * this.sens; z = (Math.tanh((x + c.p) * .5 * g) + Math.tanh(x * g)) * .5 / g; c.p = x; c.pl += (z - c.pl) * this.kh * 1.6; c.sm += (z - c.sm) * .35; y = z + c.pl * .28 * Math.min(1, m * 3) + (z - c.sm) * .4 * Math.min(1, m * 3); if (m < .15) y = l * 0 + (i ? r : l) * (1 - m / .15) + y * m / .15; }
      else if (fx === 2) {   // Fuzz: Tilt also moves the bias: to the right it starves and spits, to the left it is round
        g = (12 + 260 * m * m) * this.sens; b = .15 + .75 * t; x *= 1 - .75 * Math.max(0, tt) * Math.max(0, 1 - e * 5); x = x * g; z = (Math.tanh((x + c.p) * .5 + b) + Math.tanh(x + b)) * .5 - Math.tanh(b); c.p = x; c.dc += (z - c.dc) * .0026; z = (z - c.dc) * (1.4 + 2.5 * t); z = z > .8 ? .8 + (z - .8) * .1 : z < -.9 ? -.9 + (z + .9) * .1 : z; c.sm += (z - c.sm) * (.12 + .7 * t); y = c.sm * .62; if (Math.abs(i ? r : l) < 1e-5 && e < 1e-4) y *= .999; }
      else if (fx === 3) { g = (3 + 90 * m) * this.sens; if (!(this.cn = (this.cn | 0) + 1 & 15)) { var fq = 170 * Math.pow(2, t * 4.2 + Math.min(1.2, e * .9)); this.c[0].f.set(fq, 1.6 + 13 * m); this.c[1].f.set(fq, 1.6 + 13 * m); } z = Math.tanh(x * g); c.f.run(z * .5); y = Math.tanh((c.f.bp * (.5 + .4 * m) + c.f.lp * .25) * 1.6) * .75; }
      else y = x * sq;
      if (fx !== 3) { c.lo += (y - c.lo) * this.k; y = c.lo * gl + (y - c.lo) * gh; } if (i) this.b = y * v; else this.a = y * v;
    }
  };

  // ---------------------------------------------------------------- Movement
  var BEATS = [8, 4, 3, 2, 1.5, 1, .75, .5, 1 / 3, .25, 1 / 6, .125];
  function rate(P, T, lo, hi) { return P.sync > .5 ? T.bpm / 60 / BEATS[Math.round(P.rate * (BEATS.length - 1))] : lo * Math.pow(hi / lo, P.rate); }
  function Movement(sr) { Block.call(this); this.sr = sr; this.ln = new D.Line(sr, .5); this.w = [new Wander(sr, 51), new Wander(sr, 62), new Wander(sr, 73), new Wander(sr, 84)]; this.rnd = D.Rnd(9); this.ph = 0; this.r = new D.Smooth(sr, .05); this.m = new D.Smooth(sr, .03); this.d = new D.Smooth(sr, .05); this.v = new D.Smooth(sr, .02); this.jump = [0, 0]; this.jl = [1, 1]; this.jd = [0, 0]; this.ap = [new Float64Array(12), new Float64Array(12)]; this.fbk = [0, 0]; this.st = new D.Smooth(sr, .06); this.sh = [new D.Shift(sr, 60), new D.Shift(sr, 60)]; this.hold = [0, 0]; this.hp = 1; this.ts = 1; this.lag = new D.Smooth(sr, .12); this.f = 1; }
  p = sub(Movement);
  p.set = function (fx, P, T) { this.pick(fx); this.r.to(P.rate); this.m.to(P.amount); this.d.to(P.drift); this.v.to(vol(P.vol)); this.f = fx === 1 ? rate(P, T, .3, 9) : fx === 2 ? rate(P, T, .05, 8) : rate(P, T, .6, 18); };
  p.run = function (l, r) {
    this.fade(this.sr); var fx = this.fx, R = this.r.run(), m = this.m.run(), d = this.d.run(), v = this.v.run() * this.g, sr = this.sr, W = this.w, i, y, x, a = l, b = r, ln = this.ln; ln.put(l, r);
    if (fx > 4) { this.a = l * this.g; this.b = r * this.g; return; }
    if (fx === 0) {
      var t = (.006 + .115 * Math.pow(R, 1.5)) * sr; t = this.lag.to(t).run();
      for (i = 0; i < 2; i++) {   // each copy is played a little unevenly; Drift: now and then one slips in pitch
        if (this.jump[i] > 0) this.jump[i]--; else if (d > .01 && this.rnd() < d * 1.6 / sr) { this.jump[i] = this.jl[i] = (.12 + .3 * this.rnd()) * sr; this.jd[i] = (this.rnd() < .5 ? -1 : 1) * (.3 + .7 * d) * .008 * sr; }
        var q = this.jump[i] > 0 ? .5 - .5 * Math.cos(TAU * this.jump[i] / this.jl[i]) : 0, w = (i ? t * 1.27 + .004 * sr : t) + .0016 * sr * (1 + W[i].run(1.1 + i * .4)) * .5 + Math.max(-t * .8, this.jd[i] * q); y = ln.hr(i ? ln.R : ln.L, ln.w - 3 - w); if (i) b = (r + y * m) / (1 + .35 * m); else a = (l + y * m) / (1 + .35 * m);
      }
    } else if (fx === 1) {
      this.ph += this.f / sr; if (this.ph >= 1) this.ph -= 1; var dev = .075 * m * Math.sqrt(m), A = Math.min(.011, dev / (TAU * this.f)) * sr, s0 = Math.sin(TAU * this.ph), s1 = Math.sin(TAU * (this.ph + .25 * d)), n0 = W[0].run(this.f), n1 = W[1].run(this.f), z = Math.min(1, d * 1.1), sp = d;
      n1 = n0 * (1 - sp) + n1 * sp; a = ln.hr(ln.L, ln.w - 4 - .0115 * sr - A * (s0 * (1 - z) + n0 * 1.2 * z)); b = ln.hr(ln.R, ln.w - 4 - .0115 * sr - A * (s1 * (1 - z) + n1 * 1.2 * z));
    } else if (fx === 2) {
      this.ph += this.f * (1 + d * 1.2 * W[0].run(1.7) * .6) / sr; if (this.ph >= 1) this.ph -= 1; var N = this.st.to(2 + 2 * Math.round(m * 5)).run(), u = .5 - .5 * Math.cos(TAU * this.ph); u = clamp(u * (1 - .6 * d) + .6 * d * (.5 + .6 * W[1].run(this.f * 2 + .5)), 0, 1); var fc = 190 * Math.pow(12, u * (.35 + .65 * m)), k = Math.tan(Math.PI * fc / sr); k = (k - 1) / (k + 1);
      var n = Math.min(10, Math.floor(N / 2) * 2), fr = (N - n) / 2;
      for (i = 0; i < 2; i++) { var S = this.ap[i], o1 = 0, o2 = 0; x = (i ? r : l) + this.fbk[i] * .55 * m; y = x; for (var j = 0; j < 12; j++) { var h = k * y + S[j]; S[j] = y - k * h; y = h; if (j === n - 1) o1 = y; if (j === n + 1) o2 = y; } if (n < 2) o1 = x; y = o1 * (1 - fr) + o2 * fr; this.fbk[i] = y; x = ((i ? r : l) + y) * .62; if (i) b = x; else a = x; }
    } else if (fx === 3) {
      var ff = this.f * (1 + d * .9 * W[0].run(1.3)); this.ph += ff / sr; if (this.ph >= 1) { this.ph -= 1; this.dep = 1 - d * .6 * this.rnd(); } s0 = Math.sin(TAU * this.ph) + d * .4 * W[1].run(5); var sq = Math.pow(Math.max(0, (m - .45) / .55), 1.5); s0 = s0 * (1 - sq) + Math.tanh(s0 * (1 + 24 * sq)) * sq; var gg = 1 - Math.min(1, m * 1.35) * (.5 - .5 * clamp(s0, -1, 1)) * (this.dep || 1); this.ts += (gg - this.ts) * 1100 / sr; a = l * this.ts; b = r * this.ts;
    } else {
      var se = (R - .5) * 24; if (Math.abs(se) < .3) se = 0; var ra = Math.pow(2, (se + d * d * 1.4 * W[2].run(.9 + 2 * d)) / 12); a = this.sh[0].run(l, ra); b = this.sh[1].run(r, ra);
      if (d > .005) { this.hp += 1 - .9 * Math.sqrt(d); if (this.hp >= 1) { this.hp -= Math.floor(this.hp); var bits = 13 - 7.5 * d; this.hold[0] = D.crush(a, bits); this.hold[1] = D.crush(b, bits); } var c1 = Math.min(1, d * 12); a += (this.hold[0] - a) * c1; b += (this.hold[1] - b) * c1; }
      var cd = Math.cos(m * HP), cw = Math.sin(m * HP); a = l * cd + a * cw; b = r * cd + b * cw;
    }
    this.a = a * v; this.b = b * v;
  };

  // ---------------------------------------------------------------- Diffusion
  var SUBS = [.125, 1 / 6, .25, 1 / 3, .5, .75, 1], COLL = [.0625, .125, .25, .5, 1, 2, 4];
  //        size  T60  low-pass  how much is echo before it thickens
  var ROOMS = [[.2, .28, 3600], [.34, .8, 5200], [.58, 2, 7000], [.84, 6.5, 5200], [1, 28, 3900]], LEN = [1423, 1777, 2137, 2477, 2903, 3319, 3769, 4297];
  function Diffusion(sr) {
    Block.call(this); this.sr = sr; this.ln = new D.Line(sr, 5); this.w = [new Wander(sr, 15), new Wander(sr, 26), new Wander(sr, 37), new Wander(sr, 48)]; this.rnd = D.Rnd(19); this.m = new D.Smooth(sr, .03); this.dr = new D.Smooth(sr, .05); this.v = new D.Smooth(sr, .02); this.t = new D.Smooth(sr, .12); this.tr = new D.Smooth(sr, .35); this.z = [0, 0, 0, 0, 0, 0, 0, 0]; this.e = new D.Follow(sr, .01, .2); this.ph = 0; this.D = 0; this.fr = 1; this.old = 0; this.h = [{ on: false, i: 0, s: 0, n: 1 }, { on: false, i: 0, s: 0, n: 1 }]; this.next = 0; this.k = 0; this.sp = new D.Smooth(sr, .04); this.lost = 1; this.lt = 0;
    var kk = sr / 48000; this.q = LEN.map(function (n) { var N = 8192; while (N < n * kk + 400) N *= 2; return { b: new Float32Array(N), M: N - 1, n: n * kk, z: 0 }; }); this.qw = 0; this.o = new Float64Array(8); this.ap = [211, 337, 503, 151, 281, 467].map(function (n) { n = Math.round(n * kk); return { b: new Float32Array(n), n: n, i: 0 }; }); this.size = new D.Smooth(sr, .25);
  }
  p = sub(Diffusion);
  p.clear = function () { this.ln.L.fill(0); this.ln.R.fill(0); this.D = 0; this.h[0].on = this.h[1].on = false; this.next = 0; this.q.forEach(function (q) { q.b.fill(0); q.z = 0; }); this.z.fill(0); };
  p.set = function (fx, P, T) {
    this.pick(fx); this.m.to(P.amount); this.dr.to(P.drift); this.v.to(vol(P.vol)); var b = 60 / T.bpm, t = P.sync > .5 ? SUBS[Math.round(P.time * 6)] * b : .045 * Math.pow(20, P.time); while (t > 2) t /= 2; this.t.to(t * this.sr); this.tr.to(t * this.sr); this.cut = lp1(this.sr, 2300 * Math.pow(t / .9, -.36));
    var c = COLL[Math.round(P.time * 6)] * b; while (c > 4.5) c /= 2; this.want2 = Math.round(c * this.sr); while (b > 1.3) b /= 2; while (b < .3) b *= 2; this.chunk = Math.round(b * this.sr); this.sp.to(Math.pow(2, (P.time - .5) * 2));
    var u = P.time * 4, i = Math.min(3, Math.floor(u)), f = u - i, A = ROOMS[i], B = ROOMS[i + 1]; this.size.to(A[0] + (B[0] - A[0]) * f); this.t60 = A[1] * Math.pow(B[1] / A[1], f); this.rc = lp1(this.sr, A[2] * Math.pow(B[2] / A[2], f)); this.big = P.time;
  };
  p.run = function (l, r) {
    this.fade(this.sr); var fx = this.fx, m = this.m.run(), d = this.dr.run(), v = this.v.run(), G = this.g, sr = this.sr, W = this.w, ln = this.ln, z = this.z, i, a, b, t, fb; if (fx > 4) { this.a = l * G; this.b = r * G; return; }
    if (fx === 0) {   // Cascade: dark, coarser the longer it is, louder than itself at the top of Amount
      t = this.t.run(); this.ph += .7 / sr; if (this.ph >= 1) this.ph -= 1; var mo = (.00035 + .0045 * d * d) * sr, s = Math.sin(TAU * this.ph) + d * W[0].run(2.3); t += mo * (1.6 + s); a = ln.hr(ln.L, ln.w - 3 - t); b = ln.hr(ln.R, ln.w - 3 - t - mo * .3 * W[1].run(.8));
      var c = this.cut * (1 - .45 * d); z[0] += (a - z[0]) * c; z[1] += (z[0] - z[1]) * c; z[2] += (b - z[2]) * c; z[3] += (z[2] - z[3]) * c; a = z[1]; b = z[3]; var ns = this.e.run(Math.abs(a) + Math.abs(b)) * (.004 + .05 * d * d); a += (this.rnd() - .5) * ns; b += (this.rnd() - .5) * ns; fb = m * 1.18; ln.put(Math.tanh((l + a * fb) * .7) / .7, Math.tanh((r + b * fb) * .7) / .7); s = Math.min(1, m * 8) * .85 * v; this.a = (l + a * s) * G; this.b = (r + b * s) * G;
    } else if (fx === 1) {   // Reels: brighter, with a tape's unsteady speed; worn places take a little more off every time round
      t = this.tr.run(); t += sr * ((.0004 + .009 * d) * (1 + W[0].run(.6)) + (.00006 + .0003 * d) * (1 + W[1].run(9))); a = ln.hr(ln.L, ln.w - 3 - t); b = ln.hr(ln.R, ln.w - 3 - t); if (this.lt > 0) this.lt--; else if (this.rnd() < (.3 + 6 * d) * d / sr) { this.lt = (.03 + .15 * this.rnd()) * sr; } this.lost += ((this.lt > 0 ? 1 - .85 * d : 1) - this.lost) * 90 / sr;
      c = lp1(sr, 7500 - 4600 * d); z[0] += (a - z[0]) * c; z[1] += (z[0] - z[1]) * .02; z[2] += (b - z[2]) * c; z[3] += (z[2] - z[3]) * .02; a = (z[0] - z[1] * .7) * this.lost; b = (z[2] - z[3] * .7) * this.lost; a = Math.tanh(a * 1.35) / 1.2; b = Math.tanh(b * 1.35) / 1.2; fb = m * 1.12 * (1 - .12 * d); ln.put(l + a * fb, r + b * fb); s = Math.min(1, m * 8) * .9 * v; this.a = (l + a * s) * G; this.b = (r + b * s) * G;
    } else if (fx === 2) this.space(l, r, m, d, v, G);
    else if (fx === 3) {   // Collage: the loop's head runs at double speed while the loop gets shorter and at half speed while it gets longer, and what it plays is written back
      if (!this.D) this.D = this.want2; if (this.D > this.want2) this.D = Math.max(this.want2, this.D - 1); else if (this.D < this.want2) this.D = Math.min(this.want2, this.D + .5);
      if (this.k > 0) this.k--; else { this.k = this.want2; if (this.D === this.want2 && this.rnd() < d * .55 && this.want2 * 2 < ln.N - sr * .1) { this.old = 1; this.fr = 0; this.D = this.want2 * 2 - 1; } }
      mo = (.0002 + .004 * d) * sr * (1 + W[2].run(1.1)); var p0 = ln.w - 3 - this.D - mo; a = ln.hr(ln.L, p0); b = ln.hr(ln.R, p0); if (this.fr < 1) { this.fr = Math.min(1, this.fr + 1 / (.01 * sr)); var p1 = ln.w - 3 - this.want2 - mo; a = a * this.fr + ln.hr(ln.L, p1) * (1 - this.fr); b = b * this.fr + ln.hr(ln.R, p1) * (1 - this.fr); }
      fb = m * 1.06; z[4] += (a - z[4]) * .0035; z[5] += (b - z[5]) * .0035; ln.put(Math.tanh(l + (a - z[4]) * fb), Math.tanh(r + (b - z[5]) * fb)); s = Math.min(1, m * 8) * .9 * v; this.a = (l + a * s) * G; this.b = (r + b * s) * G;
    } else {   // Reverse
      ln.put(l, r); s = this.sp.run(); if (--this.next <= 0) { this.next = this.chunk; for (i = 0; i < 2; i++) if (!this.h[i].on) { var h = this.h[i]; h.on = true; h.i = 0; h.p = ln.w - 6; h.n = Math.round(this.chunk * 1.15); h.f = h.n - this.chunk; break; } }
      a = b = 0; for (i = 0; i < 2; i++) { h = this.h[i]; if (!h.on) continue; var g = Math.min(1, (h.i + .5) / h.f, (h.n - h.i - .5) / h.f); g = Math.sin(g * HP); mo = d * d * .006 * sr * W[i].run(2.2); a += ln.hr(ln.L, h.p - Math.abs(mo)) * g; b += ln.hr(ln.R, h.p - Math.abs(mo)) * g; h.p -= s; if (++h.i >= h.n) h.on = false; }
      var cd = Math.cos(m * HP), cw = Math.sin(m * HP) * v; this.a = (l * cd + a * cw) * G; this.b = (r * cd + b * cw) * G;
    }
  };
  // Space: from an echo chamber to a cloud that hardly dies. Eight lines, their lengths, decay and brightness sliding between five settings
  p.space = function (l, r, m, d, v, G) {
    var Q = this.q, o = this.o, sz = this.size.run(), i, x = l * .5, y = r * .5, s = 0, L = 0, R = 0, sr = this.sr, w0 = this.w[0].run(.7), w1 = this.w[1].run(1.1), w2 = this.w[2].run(.45), t;
    if (!(this.cn = (this.cn | 0) + 1 & 31) || this.fg == null) this.fg = Q.map(function (q) { return Math.pow(10, -3 * q.n * sz / sr / this.t60); }, this); var df = .35 + .33 * this.big;
    for (i = 0; i < 6; i++) { var A = this.ap[i], u = A.b[A.i]; if (i < 3) { t = x - u * df; A.b[A.i] = t; x = u + t * df; } else { t = y - u * df; A.b[A.i] = t; y = u + t * df; } if (++A.i >= A.n) A.i = 0; }
    for (i = 0; i < 8; i++) { var q = Q[i], de = q.n * sz + (3 + d * 105) * (1 + (i % 3 === 0 ? w0 : i % 3 === 1 ? w1 : w2) * (i & 1 ? -1 : 1)), po = this.qw - 1 - de, f = Math.floor(po), a = q.b[f & q.M]; a += (q.b[(f + 1) & q.M] - a) * (po - f); q.z += (a * this.fg[i] - q.z) * this.rc; o[i] = q.z; s += q.z; if (i & 1) R += a * (i & 2 ? -1 : 1); else L += a * (i & 2 ? -1 : 1); } s *= .25;
    for (i = 0; i < 8; i++) Q[i].b[this.qw & Q[i].M] = o[i] - s + (i & 1 ? y : x); this.qw++; var k = 1.25 - .45 * this.big, cd = Math.cos(m * HP), cw = Math.sin(m * HP) * v * k; this.a = (l * cd + L * cw) * G; this.b = (r * cd + R * cw) * G;
  };

  // ---------------------------------------------------------------- Texture
  function Texture(sr) { Block.call(this); this.sr = sr; this.m = new D.Smooth(sr, .04); this.v = new D.Smooth(sr, .02); this.f = [new D.Svf(sr), new D.Svf(sr), new D.Svf(sr), new D.Svf(sr)]; this.e = new D.Follow(sr, .003, .15); this.es = new D.Follow(sr, .02, 1.5); this.ln = new D.Line(sr, 1); this.w = [new Wander(sr, 91), new Wander(sr, 82), new Wander(sr, 73)]; this.rnd = D.Rnd(29); this.ex = 0; this.bt = 0; this.bs = 0; this.bl = 1; this.ph = 0; this.z = [0, 0, 0, 0]; this.dg = 1; this.dt = 0; this.gp = 0; this.gf = 0; this.hold = [0, 0]; this.hn = 0; this.car = 0; this.cf = 900; this.n1 = 0; this.nx = sr * .4; this.bd = 0; this.cr = 0; this.cn = 0; }
  p = sub(Texture);
  p.set = function (fx, P) { this.pick(fx); this.m.to(P.amount); this.v.to(vol(P.vol)); this.style = Math.round(P.style); };
  p.run = function (l, r) {
    this.fade(this.sr); var fx = this.fx, m = this.m.run(), v = this.v.run() * this.g, sr = this.sr, W = this.w, f = this.f, rnd = this.rnd, a = l, b = r, tick = !(this.cn = this.cn + 1 & 15), k, x, pw; if (fx > 4) { this.a = l * this.g; this.b = r * this.g; return; } var e = this.e.run(Math.max(Math.abs(l), Math.abs(r)));
    if (fx === 0) {
      var st = this.style, hi = st === 2 || st === 0 && m > .5, y = st === 0 ? Math.abs(m - .5) * 2 : st === 1 ? 1 - m : m, fc = hi ? 20 * Math.pow(170, y) : 19000 * Math.pow(.009, y); k = Math.min(1, y * 25); if (tick) { f[0].set(fc, .8); f[1].set(fc, .8); } f[0].run(l); f[1].run(r); a += ((hi ? f[0].hp : f[0].lp) - l) * k; b += ((hi ? f[1].hp : f[1].lp) - r) * k;
    } else if (fx === 1) {
      var th = .6 * Math.pow(.07, m), g = e > th ? Math.pow(e / th, -(.35 + .6 * m)) : 1, up = 1 / Math.pow(Math.max(.05, th), .62 * m); a = l * g * up; b = r * g * up; k = Math.max(0, (m - .55) / .45); if (k > 0) { x = 1 + 6 * k; a += (Math.tanh(a * x) / Math.sqrt(x) - a) * k; b += (Math.tanh(b * x) / Math.sqrt(x) - b) * k; } if (m < .05) { a = l + (a - l) * m * 20; b = r + (b - r) * m * 20; }
    } else if (fx === 2) {   // Cassette
      var es = this.es.run(e); x = 1 + 3.5 * m * m; g = e > .4 ? Math.pow(e / .4, -.5 * m) : 1; a = Math.tanh(l * g * x + .12 * m) - Math.tanh(.12 * m); b = Math.tanh(r * g * x + .12 * m) - Math.tanh(.12 * m); pw = Math.min(1, m * 10); a = l + (a / Math.pow(x, .75) - l) * pw; b = r + (b / Math.pow(x, .75) - r) * pw; this.ln.put(a, b);
      var de = sr * ((.0002 + .009 * m * m) * (1.15 + W[0].run(.8) + .2 * W[1].run(2.7)) + .00022 * m * (1.3 + W[2].run(10))); a += (this.ln.hr(this.ln.L, this.ln.w - 3 - de) - a) * pw; b += (this.ln.hr(this.ln.R, this.ln.w - 3 - de) - b) * pw;
      if (tick) { f[0].set(16000 * Math.pow(.16, m), .8 + .5 * m); f[1].set(16000 * Math.pow(.16, m), .8 + .5 * m); f[2].set(20 + 210 * m * m, .8); f[3].set(20 + 210 * m * m, .8); } a += (f[0].run(a) - a) * pw; b += (f[1].run(b) - b) * pw; f[2].run(a); f[3].run(b); a += (f[2].hp - a) * pw; b += (f[3].hp - b) * pw; this.n1 += (rnd() - .5 - this.n1) * .5; a += this.n1 * m * m * .05 * Math.min(1, es * 6); b += this.n1 * m * m * .05 * Math.min(1, es * 6);
      if (this.dt > 0) this.dt--; else if (m > .55 && rnd() < (m - .55) * 5 / sr) this.dt = (.02 + .12 * rnd()) * sr; this.dg += ((this.dt > 0 ? .25 : 1) - this.dg) * 170 / sr; a *= this.dg; b *= this.dg;
    } else if (fx === 3) {   // Broken: the motor loses its speed, again and again, and catches up
      this.ln.put(l, r); if (this.bt > 0) { this.bt--; k = 1 - this.bt / this.bl; k = k < .3 ? k / .3 : k < .55 ? 1 : Math.max(0, 1 - (k - .55) / .2); this.bs = -k * this.bd; } else { this.bs = 0; if (--this.nx <= 0) { this.bl = this.bt = (.35 + .35 * rnd()) * sr; this.bd = (.12 + .55 * m) * (.6 + .4 * rnd()); this.nx = (2.6 - 1.9 * m) * (.75 + .5 * rnd()) * sr; if (m < .02) this.bt = 0; } }
      this.ph += (3.5 + 16 * m) * (1 + .3 * W[0].run(1.3)) / sr; if (this.ph >= 1) this.ph -= 1; var mo = Math.sin(TAU * this.ph), sp = 1 + this.bs; this.ex += 1 - sp; if (this.bs === 0 && this.ex > 0) this.ex = Math.max(0, this.ex - .11); if (this.ex > sr * .6) this.ex = sr * .6; de = this.ex + sr * .0011 * m * m * (1.05 + mo) + 2; a = this.ln.hr(this.ln.L, this.ln.w - 2 - de); b = this.ln.hr(this.ln.R, this.ln.w - 2 - de); g = 1 - .75 * m * (.5 + .5 * Math.sin(TAU * this.ph + 1)) - .4 * m * Math.max(0, -this.bs); a *= g; b *= g;
    } else {   // Interference: static, then the buzz of a telephone looking for its mast, then the signal itself comes apart
      es = this.es.run(e); var w1 = clamp(m * 5, 0, 1) * clamp(2.2 - m * 3.4, 0, 1), w2 = clamp(m * 4 - 1.1, 0, 1) * clamp(4 - m * 4, 0, 1), w3 = clamp(m * 3 - 1.35, 0, 1), n = rnd() - .5; if (tick) { f[2].set(1500 + 900 * W[0].run(16 * .5), 2.5); } this.cr *= .993; if (rnd() < (6 + 60 * m) / sr) this.cr = rnd() - .5; f[2].run(n); var q = w1 * (f[2].bp * .22 + this.cr * .9 * (n + .5)) * es;
      this.gp += 217 / sr; if (this.gp >= 1) { this.gp -= 1; this.gf = (this.gf + 1) % 78; if (this.gf === 0) this.gb = rnd() < .75; } q += w2 * (this.gb !== false && this.gf % 26 !== 25 && this.gp < .16 ? .34 * (1 - this.gp * 3) : 0) * es;
      this.hn += 1 - .93 * w3 * (.65 + .35 * W[1].run(3)); if (this.hn >= 1) { this.hn -= Math.floor(this.hn); this.hold[0] = l; this.hold[1] = r; } if (this.dt > 0) this.dt--; else if (w3 > 0 && rnd() < w3 * 7 / sr) { this.dt = (.015 + .09 * rnd()) * sr; this.cf = 300 + 1700 * rnd(); } this.dg += ((this.dt > 0 ? 0 : 1) - this.dg) * 700 / sr; this.car += this.cf / sr; if (this.car >= 1) this.car -= 1;
      var rm = Math.sin(TAU * this.car), out = 1 - this.dg; a = l + (this.hold[0] - l) * w3; b = r + (this.hold[1] - r) * w3; a = a * (1 - .35 * w3) * this.dg + (a * rm * .9 + .1 * rm * es) * out * w3 + q; b = b * (1 - .35 * w3) * this.dg + (b * rm * .9 + .1 * rm * es) * out * w3 + q;
    }
    this.a = a * v; this.b = b * v;
  };

  // ---------------------------------------------------------------- Capture
  function Capture(sr) { this.sr = sr; this.N = Math.round(30 * sr); this.X = Math.round(.012 * sr); this.A = this.two(); this.tail = 0; this.first = true; this.B = null; this.rec = false; this.n = 0; this.len = 0; this.pos = 0; this.g = 0; this.on = false; this.a = this.b = 0; this.soft = false; this.x = 1; this.per = 1; }
  Capture.prototype.two = function () { return [new Float32Array(this.N + this.X), new Float32Array(this.N + this.X)]; };
  Capture.prototype.down = function () { if (!this.B) this.B = this.two(); this.rec = true; this.n = 0; };
  Capture.prototype.up = function () {
    if (!this.rec) return; this.rec = false; if (this.n < .2 * this.sr) { this.on = false; return; }
    var t = this.A; this.A = this.B; this.B = t; this.len = this.n; this.soft = this.len < 1.6 * this.sr; this.x = this.soft ? Math.floor(this.len / 2) : this.X; this.per = this.soft ? this.len - this.x : this.len; this.tail = this.soft ? 0 : this.X; this.first = !this.soft; this.pos = 0; this.g = 0; this.on = true; };
  // a loop is exactly as long as the switch was held: the few milliseconds after it are kept too, to close the loop with
  Capture.prototype.put = function (l, r) { if (this.tail > 0) { var k = this.len + this.X - this.tail--; this.A[0][k] = l; this.A[1][k] = r; } if (!this.rec) return; if (this.n < this.N) { this.B[0][this.n] = l; this.B[1][this.n] = r; } this.n++; if (this.n === Math.round(.2 * this.sr)) this.on = false; if (this.n >= this.N) this.up(); };
  Capture.prototype.run = function () {
    this.a = this.b = 0; this.g = clamp(this.g + (this.on ? 1 : -1) / (this.soft ? .05 * this.sr : .006 * this.sr), 0, 1); if (!this.len || this.g <= 0) return;
    var i = this.pos, A = this.A, g1 = 1, g0 = 0; if (i < this.x) { var u = (i + .5) / this.x; g1 = this.soft ? Math.sin(u * HP) : u; g0 = this.soft ? Math.cos(u * HP) : 1 - u; } this.a = A[0][i] * g1 * this.g; this.b = A[1][i] * g1 * this.g; if (g0 && !this.first) { this.a += A[0][i + this.per] * g0 * this.g; this.b += A[1][i + this.per] * g0 * this.g; } if (++this.pos >= this.per) { this.pos = 0; this.first = false; }
  };
  Capture.prototype.say = function () { return this.rec ? "recording" : this.on ? this.soft ? "held" : "loop" : "empty"; };

  // ---------------------------------------------------------------- the modules
  function V(id, name) { return { id: id, name: name || "Block level", def: .5 }; }
  var LEVEL = { id: "level", name: "Input level", opts: ["Low", "Medium", "High", "Very high"], def: 1, ui: "select" }, SYNC = { id: "sync", name: "Speeds and times", opts: ["Free", "Follow the tempo"], def: 0, ui: "select" };
  var KIT = {
    c: { id: "blkcharacter", name: "Character", K: Character, about: "How the sound breaks up: drive, a sweet preamp, fuzz, a howling filter, or notes that swell in.", fx: ["Drive", "Sweeten", "Fuzz", "Howl", "Swell", "Off"], ps: [{ id: "tilt", name: "Tilt", def: .5 }, { id: "amount", name: "Amount", def: .35 }, { id: "sens", name: "Sensitivity", def: .5 }, V("vol")] },
    m: { id: "blkmovement", name: "Movement", K: Movement, about: "Doubling, vibrato, phaser, tremolo or a pitch shift. Drift makes each one less steady.", fx: ["Doubler", "Vibrato", "Phaser", "Tremolo", "Pitch", "Off"], ps: [{ id: "rate", name: "Rate", def: .4 }, { id: "amount", name: "Amount", def: .4 }, { id: "drift", name: "Drift", def: 0 }, V("vol")] },
    d: { id: "blkdiffusion", name: "Diffusion", K: Diffusion, about: "Echoes and rooms: a dark delay, a tape echo, a reverb, a loop that cuts itself up, or everything backwards.", fx: ["Cascade", "Reels", "Space", "Collage", "Reverse", "Off"], ps: [{ id: "time", name: "Time", def: .5 }, { id: "amount", name: "Amount", def: .4 }, { id: "drift", name: "Drift", def: 0 }, V("vol")] },
    t: { id: "blktexture", name: "Texture", K: Texture, about: "The last coat: a filter, a squash, a worn cassette, a failing motor, or interference.", fx: ["Filter", "Squash", "Cassette", "Broken", "Interference", "Off"], ps: [{ id: "amount", name: "Amount", def: .5 }, { id: "style", name: "Filter style", opts: ["Tilt", "Low-pass", "High-pass"], ui: "select" }, V("vol")] }
  }, KS = ["c", "m", "d", "t"];
  KS.forEach(function (k) {
    var B = KIT[k];
    F.define({ id: B.id, name: B.name, group: "blocks", about: B.about, ins: IN, outs: OUT, params: [{ id: "fx", name: "Effect", opts: B.fx }].concat(B.ps, k === "m" || k === "d" ? [SYNC] : [], [LEVEL]),
      create: function (sr) { var x = new B.K(sr); return { process: function (I, O, P, n, T) { var h = H[Math.round(P.level)]; x.set(Math.round(P.fx), P, T); for (var s = 0; s < n; s++) { x.run(I.L[s] / h, I.R[s] / h); O.L[s] = x.a * h; O.R[s] = x.b * h; } } }; } });
  });
  F.define({ id: "blkcapture", name: "Capture", group: "blocks", about: "Hold Capture while you play: a short catch becomes a pad, a longer one a loop. A quick press clears it.", ins: IN, outs: OUT, params: [{ id: "level", name: "Level", min: 0, max: 1.5, def: 1 }, { id: "dry", name: "Dry sound", opts: ["On", "Off"] }], buttons: ["start", "done", "clear"],
    create: function (sr, env) { var c = new Capture(sr), k = 0; return { process: function (I, O, P, n) { var d = P.dry > .5 ? 0 : 1; for (var s = 0; s < n; s++) { c.put(I.L[s], I.R[s]); c.run(); O.L[s] = I.L[s] * d + c.a * P.level; O.R[s] = I.R[s] * d + c.b * P.level; } if (++k >= 19) { k = 0; env.post({ cap: c.say(), len: c.len / sr, pos: c.pos / sr }); } },
      message: function (m) { if (m.do === "start" || m.do === "capture" && !m.up && !m.hold) c.down(); else if (m.do === "done" || m.do === "capture" && m.up) c.up(); else if (m.do === "clear" || m.do === "stop") { c.rec = false; c.on = false; } } }; } });

  var ORD = []; (function go(a, rest) { if (!rest.length) ORD.push(a); rest.forEach(function (k) { go(a.concat(k), rest.filter(function (x) { return x !== k; })); }); })([], KS);
  function pre(k, q) { return Object.assign({}, q, { id: k + "_" + q.id }); }
  var PARAMS = [{ id: "mix", name: "Mix", def: 1 }, { id: "output", name: "Effects level", def: .5 }, { id: "order", name: "Order", opts: ORD.map(function (o) { return o.map(function (k) { return KIT[k].name; }).join(" → "); }), ui: "select" }, SYNC, LEVEL, { id: "route", name: "Capture goes", opts: ["After the effects", "Before the effects"], ui: "select" }, { id: "trails", name: "When switched off", opts: ["Stop at once", "Let it ring"], ui: "select" }, { id: "dry", name: "Dry sound", opts: ["On", "Off"], ui: "hide" }];
  KS.forEach(function (k) { PARAMS.push(pre(k, { id: "fx", name: "Effect", opts: KIT[k].fx, def: k === "t" ? 0 : k === "c" ? 0 : k === "m" ? 0 : 0, ui: "radio" })); KIT[k].ps.forEach(function (q) { PARAMS.push(pre(k, q)); }); PARAMS.push(pre(k, { id: "foot", name: "The switch turns " + KIT[k].name, opts: ["No", "Yes"], def: 1, ui: "select" })); });
  var KNOBS = ["c_tilt", "c_amount", "m_rate", "m_amount", "d_time", "d_amount", "t_amount", "mix"], GN = 11500;
  F.define({ id: "fourblocks", name: "Four Blocks", group: "pedal", about: "Four blocks of effects in any order, knob movements that repeat, and a catch of up to 30 seconds.", ins: IN, outs: OUT, params: PARAMS, buttons: ["bypass", "gesture", "cal"],
    create: function (sr, env) {
      var X = {}, Q = {}, cap = new Capture(sr), on = { c: 1, m: 1, d: 1, t: 1 }, g = { c: 1, m: 1, d: 1, t: 1 }, all = true, ag = 1, ord = -1, og = 1, rec = false, last = {}, cnt = 0, mixS = new D.Smooth(sr, .02), outS = new D.Smooth(sr, .02), lvl = -1, shown = 1, h = H[1], cal = 0, peak = 0, time = 0, pressed = -9, P1 = {};
      KS.forEach(function (k) { X[k] = new KIT[k].K(sr); Q[k] = {}; });
      var G = KNOBS.map(function (id) { return { id: id, v: null, tmp: new Float32Array(GN), n: 0, buf: null, len: 0, pos: 0, bpm: 100, cur: 0 }; });
      function finish(bpm) { rec = false; G.forEach(function (q) { if (q.n > 20) { q.buf = q.tmp.slice(0, q.n); q.len = q.n; q.pos = 0; q.bpm = bpm; } q.n = 0; }); }
      var bpm = 100, V = {};
      return { process: function (I, O, P, n, T) {
        bpm = T.bpm; time += n / sr; var i, k, q, j;
        // Gesture: a knob that is turned while recording repeats from then on, faster or slower with the tempo; turned again, it is yours
        for (i = 0; i < G.length; i++) {
          q = G[i]; var v = P[q.id]; if (q.v === null) q.v = v; var moved = Math.abs(v - q.v) > 1e-6; q.v = v;
          if (rec) { if (moved && !q.n) { q.buf = null; q.n = 1; q.tmp[0] = v; } else if (q.n && q.n < GN) q.tmp[q.n++] = v; if (q.n >= GN) finish(bpm); } else if (moved) q.buf = null;
          if (q.buf) { j = Math.floor(q.pos); var nx = j + 1 < q.len ? j + 1 : 0; v = q.buf[j] + (q.buf[nx] - q.buf[j]) * (nx ? q.pos - j : 0); q.pos += bpm / q.bpm; if (q.pos >= q.len) q.pos %= q.len; } q.cur = v; V[q.id] = v;
        }
        if (P.level !== lvl) { lvl = P.level; shown = Math.round(lvl); } h += (H[shown] - h) * .08; if (ord < 0) ord = Math.round(P.order);
        KS.forEach(function (k) { q = Q[k]; KIT[k].ps.forEach(function (d) { var id = k + "_" + d.id; q[d.id] = V[id] == null ? P[id] : V[id]; }); q.sync = P.sync; X[k].set(Math.round(P[k + "_fx"]), q, T); P1[k] = P[k + "_foot"]; });
        mixS.to(V.mix); outS.to(vol(P.output)); var want = Math.round(P.order), pr = P.route > .5, tr = P.trails > .5, nd = P.dry > .5 ? 0 : 1, O4 = ORD[ord];
        for (var s = 0; s < n; s++) {
          var l = I.L[s], r = I.R[s], l0 = l, r0 = r; if (cal > 0) { cal--; peak = Math.max(peak * (1 - .3 / sr), Math.abs(l), Math.abs(r)); if (!cal && peak > .004) { i = peak / 1.6; shown = i < .15 ? 0 : i < .31 ? 1 : i < .63 ? 2 : 3; } }
          ag += ((all ? 1 : 0) - ag) * 200 / sr; var c0 = 0, c1 = 0; cap.run(); if (pr) { cap.put(l, r); l += cap.a; r += cap.b; } else { c0 = cap.a; c1 = cap.b; }
          var m = mixS.run(), di = l * nd * (m >= .999 ? 0 : Math.cos(m * HP)), dj = r * nd * (m >= .999 ? 0 : Math.cos(m * HP)), dl = l, dr = r; if (tr) { l *= ag; r *= ag; }
          if (want !== ord) { og -= 140 / sr; if (og <= 0) { og = 0; ord = want; O4 = ORD[ord]; } } else if (og < 1) og = Math.min(1, og + 140 / sr);
          l /= h; r /= h; for (i = 0; i < 4; i++) { k = O4[i]; var x = X[k], gk = g[k] += (on[k] - g[k]) * 200 / sr; if (gk < .0005 && !on[k]) continue; x.run(l, r); if (gk > .9995) { l = x.a; r = x.b; } else { l += (x.a - l) * gk; r += (x.b - r) * gk; } }
          // near the top of its headroom the whole chain rounds off gently
          l = Math.tanh(l / 3.2) * 3.2 * h * og; r = Math.tanh(r / 3.2) * 3.2 * h * og; var w = Math.sin(m * HP) * outS.run(); l *= w; r *= w; if (!pr) { cap.put(l + (m >= .999 ? 0 : dl * Math.cos(m * HP)), r + (m >= .999 ? 0 : dr * Math.cos(m * HP))); }
          var wg = tr ? 1 : ag; O.L[s] = (l + di * (tr ? ag : 1)) * wg + l0 * (1 - ag) * nd + c0; O.R[s] = (r + dj * (tr ? ag : 1)) * wg + r0 * (1 - ag) * nd + c1;
        }
        if (++cnt >= 19) { cnt = 0; var mv = {}; G.forEach(function (q) { if (q.buf) mv[q.id] = q.cur; }); env.post({ on: { c: on.c, m: on.m, d: on.d, t: on.t }, all: all, order: ORD[ord].join(""), rec: rec, moves: mv, cap: cap.say(), len: cap.len / sr, pos: (cap.rec ? cap.n : cap.pos) / sr, level: shown, cal: cal > 0 }); }
      }, message: function (m) {
        if (m.do === "stop") { cap.rec = false; cap.on = false; }
        else if (m.do === "capture") { if (m.up) cap.up(); else if (!m.hold) cap.down(); }
        else if (m.do === "gesture") { if (m.hold) { rec = false; G.forEach(function (q) { q.buf = null; q.n = 0; }); } else if (!m.up) { if (rec) finish(bpm); else { rec = true; G.forEach(function (q) { q.n = 0; }); } } }
        else if (m.do === "cal") { cal = 3 * sr; peak = 0; }
        else if (m.do === "bypass" && !m.up && !m.hold) {
          var some = KS.some(function (k) { return P1[k] < .5; }); if (rec) finish(bpm);
          if (!all) { all = true; } else if (!some) all = false; else if (time - pressed < .35) { all = false; KS.forEach(function (k) { on[k] = 1; }); } else KS.forEach(function (k) { if (P1[k] > .5) on[k] = on[k] ? 0 : 1; }); pressed = time;
        }
      } };
    } });
  var out = { KIT: KIT, ORDERS: ORD.map(function (o) { return o.join(""); }), H: H }; globalThis.FxBlocks = out; if (typeof module === "object" && module.exports) module.exports = out;
})();
