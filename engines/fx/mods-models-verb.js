// mods-models-verb.js: Reverb: a spring, a plate, and a plate that climbs an octave at every pass (shimmer). Load after core.js, dsp.js and mods-models.js.
// Spring: Parker 2011 (chains of stretched all-passes in a loop; the faint wide-band set is left out). Plate: the network in Dattorro 1997. More in based-on/models.md.
// FxModels.verb.picture(P, cols, rows) -> { sec, hz: [low, high], v: Float32Array(cols * rows) in dB } of one click
(function () {
  "use strict";
  var F = globalThis.FxCore, D = globalThis.FxDsp, M = globalThis.FxModels; if (!F || !D || !M || F.types.reverbmodel) return; var TAU = 2 * Math.PI;
  function pct(v) { return Math.round(v * 100) + "%"; }
  function amt(id, name, d, o) { return Object.assign({ id: id, name: name, min: 0, max: 1, def: d, fmt: pct }, o || {}); }
  // ---------- spring: at half the rate, since a spring says little above 4 kHz ----------
  var ST = 80, SP = [{ d: .0331, a: .62, g: 1 }, { d: .0412, a: .58, g: .9 }];
  function Chain(k) { this.k = k; this.x = new Float64Array(k); this.y = new Float64Array(k * ST); this.i = 0; }   // ST all-passes (a + z^-k) / (1 + a z^-k) in a row: each stage's output is the next one's input
  Chain.prototype.run = function (x, a) { var k = this.k, i = this.i, y = this.y, p = this.x[i], v = x; this.x[i] = x; for (var s = 0, q = i; s < ST; s++, q += k) { var o = y[q], w = a * v + p - a * o; p = o; y[q] = w; v = w; } this.i = i + 1 === k ? 0 : i + 1; return v; };
  function Spring(sr) {
    var h = sr / 2, k = Math.max(1, Math.round(h / 8000)), f = [new D.Svf(sr).set(4200, .6), new D.Svf(sr).set(4200, .7), new D.Svf(sr).set(4200, .7)], S = SP.map(function (p) { return { c: new Chain(k), b: new Float64Array(Math.ceil(h * .06)), i: 0, y: 0, lp: 0, hp: 0, w: 0, n: D.Rnd(p.d * 1e4 | 0), t: 0, m: 0 }; }), odd = 0, a = [0, 0], b = [0, 0];
    this.run = function (l, r, P, o) {
      var x = f[0].run(.5 * (l + r)); if ((odd ^= 1)) { b[0] = a[0]; b[1] = a[1]; for (var j = 0; j < 2; j++) { var s = S[j], p = SP[j], N = s.b.length; if (--s.t < 0) { s.t = h / 8 | 0; s.m = s.n() * 2 - 1; } s.w += (s.m - s.w) * 8 / h;
        var d = p.d * h * (1 + .0015 * s.w), q = s.i - d; if (q < 0) q += N; var q0 = Math.floor(q), z = s.b[q0 % N] + (s.b[(q0 + 1) % N] - s.b[q0 % N]) * (q - q0), fb = Math.pow(10, -3 * (p.d + ST * k * .6 / h) / (.6 + 3.4 * P.decay)), v = s.c.run(x * .9 - fb * z, p.a); s.lp += (v - s.lp) * (.35 + .6 * P.tone); s.hp += (s.lp - s.hp) * TAU * 90 / h; s.b[s.i] = s.lp - s.hp; s.i = (s.i + 1) % N; a[j] = z * p.g; } }
      var u = odd ? 0 : 1, A = b[0] + (a[0] - b[0]) * (.5 + .5 * u), Z = b[1] + (a[1] - b[1]) * (.5 + .5 * u); o[0] = f[1].run(A * .8 + Z * .45) * 1.5; o[1] = f[2].run(A * .45 + Z * .8) * 1.5;
    };
  }
  // ---------- plate: four diffusers, then two halves that feed each other ----------
  function Dl(sr, n) { this.n = Math.max(1, Math.round(n * sr / 29761)); var L = 1; while (L < this.n + 80) L *= 2; this.b = new Float32Array(L); this.M = L - 1; this.w = 0; } Dl.prototype.put = function (x) { this.b[this.w++ & this.M] = x; }; Dl.prototype.at = function (n) { return this.b[(this.w - n) & this.M]; }; Dl.prototype.end = function () { return this.at(this.n); };
  Dl.prototype.mv = function (d) { var p = this.w - this.n - d, i = Math.floor(p), f = p - i, a = this.b[i & this.M]; return a + (this.b[(i + 1) & this.M] - a) * f; };
  function ap(d, x, g, z) { var y = z - g * x; d.put(x + g * y); return y; }
  function Plate(sr) {
    var T = function (n) { return new Dl(sr, n); }, I = [142, 107, 379, 277].map(T), H = [{ m: T(672), a: T(4453), p: T(1800), b: T(3720), l: 0 }, { m: T(908), a: T(4217), p: T(2656), b: T(3163), l: 0 }], pre = T(300), bw = 0, ph = 0, u = sr / 29761, sh = [new D.Shift(sr, 90), new D.Shift(sr, 97)], up = [new D.Svf(sr).set(5200, .6), new D.Svf(sr).set(5200, .6)]; function t(d, n) { return d.at(Math.round(n * u)); }
    this.run = function (l, r, P, o, climb) {
      pre.put(.5 * (l + r)); bw += (pre.end() - bw) * .85; var x = bw; x = ap(I[0], x, .75, I[0].end()); x = ap(I[1], x, .75, I[1].end()); x = ap(I[2], x, .625, I[2].end()); x = ap(I[3], x, .625, I[3].end());
      var dec = Math.pow(10, -3 * .36 / (.5 + 11 * P.decay * P.decay)), damp = 1 - (.06 + .7 * (1 - P.tone)), e = [H[1].b.end(), H[0].b.end()]; ph += 1 / sr; if (ph >= 1) ph -= 1; var w = 8 * u * Math.sin(TAU * ph);
      for (var j = 0; j < 2; j++) { var h = H[j], z = e[j]; if (climb) z += (up[j].run(sh[j].run(z, 2)) * 1.05 - z) * climb; var v = ap(h.m, x + dec * z, -.7, h.m.mv(j ? w : -w)); var q = h.a.end(); h.a.put(v); h.l += (q - h.l) * damp; v = ap(h.p, h.l * dec, .5, h.p.end()); h.b.put(v); }
      var A = H[0], B = H[1]; o[0] = .6 * (t(B.a, 266) + t(B.a, 2974) - t(B.p, 1913) + t(B.b, 1996) - t(A.a, 1990) - t(A.p, 187) - t(A.b, 1066)); o[1] = .6 * (t(A.a, 353) + t(A.a, 3627) - t(A.p, 1228) + t(A.b, 2673) - t(B.a, 2111) - t(B.p, 335) - t(B.b, 121));
    };
  }
  function make(m, sr) { return m === 0 ? new Spring(sr) : new Plate(sr); }
  M.verb = { picture: function (P, C, R) { var m = Math.round(P.model), sr = 24000, S = make(m, sr), sec = m === 0 ? .6 : 3, n = 512, N = Math.ceil(sr * sec) + n, y = new Float32Array(N), o = [0, 0], q = { decay: P.decay, tone: P.tone }, f = new D.Fft(n), re = new Float64Array(n), im = new Float64Array(n), v = new Float32Array(C * R), lo = 100, hi = 8000, i, c, r;
    for (i = 0; i < N; i++) { S.run(i < 2 ? 1 : 0, i < 2 ? 1 : 0, q, o, m === 2 ? P.shine : 0); y[i] = o[0]; } for (c = 0; c < C; c++) { var a = Math.floor(c * (N - n) / C); for (i = 0; i < n; i++) { re[i] = y[a + i] * (.5 - .5 * Math.cos(TAU * i / n)); im[i] = 0; } f.run(re, im); for (r = 0; r < R; r++) { var k = lo * Math.pow(hi / lo, r / (R - 1)) * n / sr, k0 = Math.floor(k); v[c * R + r] = 10 * Math.log10(re[k0] * re[k0] + im[k0] * im[k0] + (re[k0 + 1] * re[k0 + 1] + im[k0 + 1] * im[k0 + 1]) * (k - k0) + 1e-9); } } return { sec: sec, hz: [lo, hi], v: v }; } };
  F.define({ id: "reverbmodel", name: "Reverb", group: "models", about: "The sound of a place, made without the place: by a spring, by a steel plate, or by a plate that climbs an octave each time round.",
    ins: [{ id: "L", name: "Left" }, { id: "R", name: "Right", normal: "L" }], outs: [{ id: "L", name: "Left" }, { id: "R", name: "Right" }],
    params: [{ id: "model", name: "Model", opts: ["Spring", "Plate", "Shimmer"], def: 0, redraw: true }, amt("decay", "Length", .5), amt("tone", "Brightness", .6), amt("mix", "Reverb level", .4), amt("shine", "Climb", .5), { id: "level", name: "Level", min: 0, max: 2, def: 1, fmt: pct }, { id: "dry", name: "My dry sound", opts: ["On", "Off"], def: 0, ui: "hide" }],
    create: function (sr) {
      var S = null, last = -1, fade = 1, o = [0, 0], q = { decay: .5, tone: .5 }, mx = new D.Smooth(sr, .03), dr = new D.Smooth(sr, .02), lv = new D.Smooth(sr, .02), sh = new D.Smooth(sr, .05), all = [new Spring(sr), new Plate(sr)];
      return { process: function (I, O, P, n) {
        var m = Math.round(P.model); if (m !== last) { if (last >= 0) fade = 0; last = m; S = all[m ? 1 : 0]; } q.decay = P.decay; q.tone = P.tone; mx.to(P.mix); dr.to(P.dry > .5 ? 0 : 1); lv.to(P.level); sh.to(m === 2 ? P.shine : 0);
        for (var i = 0; i < n; i++) { if (fade < 1) fade = Math.min(1, fade + 1 / (.03 * sr)); S.run(I.L[i], I.R[i], q, o, sh.run()); var d = dr.run(), w = mx.run() * fade * 1.4, l = lv.run(); O.L[i] = (I.L[i] * d + o[0] * w) * l; O.R[i] = (I.R[i] * d + o[1] * w) * l; }
      } };
    } });
})();
