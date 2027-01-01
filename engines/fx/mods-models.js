// mods-models.js: one module per mechanism, with a Model menu: Tremolo, Phaser; and the A/B switch that compares two of anything at one loudness.
// Load after core.js and dsp.js. What each model copies and how closely: based-on/models.md; the wider comparison: COMPARED.md.
//   FxModels.trem.cycle(P, n) -> { lo, hi } the small-signal gain of lows and highs over one turn of the LFO, n points (for pictures and make-up)
//   FxModels.phase.corners(P, ph, lamp) -> the stages' corner frequencies   .gain(P, corners, hz) -> |H|   .notches(P, corners) -> [Hz]
//   .lampAt(rate, depth, ph) -> the settled lamp 0..1
// Posts, about 20 a second: tremolo and phaser { ph: 0..1, rate: Hz } (left side), phaser also { lamp }; abswitch { a, b, d: dB, ga, gb: make-up dB }.
(function () {
  "use strict";
  var F = globalThis.FxCore, D = globalThis.FxDsp; if (!F || !D || F.types.tremolo) return;
  var TAU = 2 * Math.PI, M = globalThis.FxModels = { trem: {}, phase: {} };
  var SYNC = ["Free", "1 bar", "1/2", "1/4", "1/8", "1/8 triplet", "1/16"], BEATS = [0, 4, 2, 1, .5, 1 / 3, .25];
  function pct(v) { return Math.round(v * 100) + "%"; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function sig(v) { return 1 / (1 + Math.exp(-v)); }
  function soft(v) { return v > 30 ? v : Math.log(1 + Math.exp(v)); }   // a tube's conduction: nothing below, a straight line above
  function p1(hz, sr) { return 1 - Math.exp(-TAU * Math.min(hz, sr * .45) / sr); }
  function amt(id, name, d, o) { return Object.assign({ id: id, name: name, min: 0, max: 1, def: d, fmt: pct }, o || {}); }
  var IO = { ins: [{ id: "L", name: "Left" }, { id: "R", name: "Right", normal: "L" }], outs: [{ id: "L", name: "Left" }, { id: "R", name: "Right" }, { id: "lfo", name: "Its LFO", type: "cv" }] };
  // the LFO's place: locked to the beat when Sync is on and the transport runs
  function Turn(sr) { this.sr = sr; this.ph = 0; this.hz = 1; this.n = 0; }
  Turn.prototype.block = function (P, T) { var b = BEATS[Math.round(P.sync)]; this.hz = b ? T.bpm / 60 / b : P.rate; if (b && T.playing) { this.ph = T.beat / b; this.ph -= Math.floor(this.ph); } this.inc = this.hz / this.sr; };
  Turn.prototype.tell = function (env, n, x) { this.n += n; if (this.n >= this.sr / 20) { this.n = 0; env.post(Object.assign({ ph: this.ph, rate: this.hz }, x)); } };

  // ---------- tremolo ----------
  // the phase-shift oscillator all three amplifiers share: a sine a little flattened, more on one side
  var N0 = Math.tanh(.15), N1 = Math.tanh(1.35) - N0; function osc(ph) { return (Math.tanh(1.2 * Math.sin(TAU * ph) + .15) - N0) / N1; }
  var SWING = 2.9, DRV = 2, PX = 7;                                  // harmonic: how far the LFO moves the tube along its curve; signal into it; into the power tubes
  function bias(depth, s) { return 1 + depth * (2.2 * s - 1.6); }    // power tubes: hot at the top of the swing, almost shut off at the bottom
  function chop(ph, shape) { var k = .05 * Math.pow(800, shape); return Math.tanh(k * Math.sin(TAU * ph)) / Math.tanh(k); }
  function lit(s) { return sig((s - .55) * 25); }                    // the neon bulb is on or off, and off for most of the turn
  var CELL_ON = .003, CELL_OFF = .012, CELL = function (d) { return 12 * Math.pow(d, 1.5); };
  M.trem.cycle = function (P, n) {
    var m = Math.round(P.model), lo = [], hi = [], c = 0, dt = 1 / (P.rate * n), i, s;
    for (i = m === 2 ? -n : 0; i < n; i++) {
      var ph = ((i + n) % n) / n; s = osc(ph); var a, b;
      if (m === 0) { a = 2 * sig(-SWING * P.depth * s); b = 2 * sig(SWING * P.depth * s); }
      else if (m === 1) a = b = 2 * sig(bias(P.depth, s)) / (2 * sig(1));
      else if (m === 2) { var u = lit(s); c += (u - c) * (1 - Math.exp(-dt / (u > c ? CELL_ON : CELL_OFF))); a = b = 1 / (1 + CELL(P.depth) * c); }
      else a = b = 1 - P.depth * (.5 - .5 * chop(ph, P.shape));
      if (i >= 0) { lo.push(a); hi.push(b); }
    }
    return { lo: lo, hi: hi };
  };
  F.define({ id: "tremolo", name: "Tremolo", group: "models", about: "The sound pulses. Four ways to do it: lows and highs taking turns, power tubes, a light and a light cell, or a plain switch.",
    ins: IO.ins, outs: IO.outs,
    params: [{ id: "model", name: "Model", opts: ["Harmonic", "Power tube", "Photocell", "Chopper"], def: 0, redraw: true },
      { id: "rate", name: "Speed", min: .5, max: 12, def: 4.5, curve: "log", fmt: function (v) { return v.toFixed(1) + " Hz"; } }, amt("depth", "Depth", .7), { id: "sync", name: "Sync", opts: SYNC, def: 0 },
      { id: "split", name: "Split point", min: 100, max: 1500, def: 303, curve: "log", unit: "Hz" }, amt("shape", "Shape", .5, { fmt: function (v) { return v < .15 ? "Smooth" : v > .85 ? "On and off" : pct(v); } }),
      amt("width", "Width", 0), { id: "level", name: "Level", min: 0, max: 2, def: 1, fmt: pct }],
    create: function (sr, env) {
      var t = new Turn(sr), ch = [0, 1].map(function () { return { lp: 0, hp: 0, cell: 0, sag: 0, dc: 0, th: 0, ga: 1 }; }), dep = new D.Smooth(sr, .03), wid = new D.Smooth(sr, .05), lev = new D.Smooth(sr, .02), sh = new D.Smooth(sr, .03), mk = new D.Smooth(sr, .05), key = "", last = -1, fade = 1, Q = {}, aDC = p1(16, sr), on = 1 - Math.exp(-1 / (CELL_ON * sr)), off = 1 - Math.exp(-1 / (CELL_OFF * sr)), sA = p1(12, sr), sR = p1(1.2, sr), aG = p1(180, sr);
      return { process: function (I, O, P, n, T) {
        t.block(P, T); var m = Math.round(P.model), i, c;
        if (m !== last) { if (last >= 0) fade = 0; last = m; }
        dep.to(P.depth); wid.to(P.width); lev.to(P.level); sh.to(P.shape);
        // make-up: a deeper tremolo is not a quieter one, so models can be compared
        var k = m + "|" + P.depth.toFixed(2) + "|" + P.shape.toFixed(2) + "|" + t.hz.toFixed(1);
        if (k !== key) { key = k; Q.model = m; Q.rate = t.hz; Q.depth = P.depth; Q.shape = P.shape; var cy = M.trem.cycle(Q, 48), e = 0; for (i = 0; i < 48; i++) e += (cy.lo[i] * cy.lo[i] + cy.hi[i] * cy.hi[i]) / 96; mk.to((m === 0 ? 1.12 : 1) / Math.sqrt(e)); }
        var aL = p1(P.split * 144 / 303, sr), aH = p1(P.split * 636 / 303, sr);   // the two filters stay 4.4 times apart, as the amplifier's parts put them
        for (i = 0; i < n; i++) {
          var d = dep.run(), w = wid.run(), g = lev.run() * mk.run(), sp = sh.run(); if (fade < 1) fade = Math.min(1, fade + 1 / (.01 * sr));
          for (c = 0; c < 2; c++) {
            var S = ch[c], x = (c ? I.R : I.L)[i], ph = t.ph + (c ? .5 * w : 0), s = osc(ph), y;
            if (m === 0) {        // each band rides up and down a tube's curve, steep when the LFO is low and flat when it is high; T(v) = v - soft(v)
              S.lp += (x - S.lp) * aL; S.hp += (x - S.hp) * aH; var a = SWING * d * s, l = S.lp * DRV, h = (x - S.hp) * DRV;
              y = (l - soft(a + l) + soft(a) + h - soft(-a + h) + soft(-a)) * 2 / DRV;
            } else if (m === 1) { // two tubes, one for each half of the wave; loud playing pulls the supply down and the bias with it
              var X = x * PX, r = Math.abs(X); S.sag += (r - S.sag) * (r > S.sag ? sA : sR); var b = bias(d, s) - .35 * d * S.sag;
              y = soft(b + X) - soft(b - X); y = 3 * Math.tanh(y / 3) / PX / (2 * sig(1));
            } else if (m === 2) { // the cell drains the signal while the bulb is lit; the changing load also thins the bass
              var u = lit(s); S.cell += (u - S.cell) * (u > S.cell ? on : off); S.th += (x - S.th) * p1b(15 + 150 * S.cell * d); y = (x - S.th) / (1 + CELL(d) * S.cell);
            } else { S.ga += (1 - d * (.5 - .5 * chop(ph, sp)) - S.ga) * aG; y = x * S.ga; }
            S.dc += (y - S.dc) * aDC; if (m < 2) y -= S.dc;
            (c ? O.R : O.L)[i] = y * g * fade;
            if (!c) O.lfo[i] = m === 3 ? chop(ph, sp) : s;
          }
          t.ph += t.inc; if (t.ph >= 1) t.ph -= 1;
        }
        t.tell(env, n);
      } };
      function p1b(hz) { return TAU * hz / sr; }
    } });

  // ---------- phaser ----------
  // Stage: y = x - 2 vc, vc the voltage on its capacitor (trapezoidal, so the state is the capacitor's own and a fast sweep stays clean)
  var RS = 24e3, CS = 47e-9, VP = 2.021, KJ = 2 * 5.367e-3 / (VP * VP), OV = .171, SW = .15;   // Phase 90: parts, 2N5952, gate voltage above pinch-off and its swing
  var VIBE = [15e-9, 220e-9, 470e-12, 4.7e-9], DARK = 250e3, BRIGHT = 50e3;                      // Uni-Vibe: capacitors, and the light cells' range
  var STAGES = [2, 4, 6, 4];
  function tri(ph) { return ph < .65 ? -1 + 2 * ph / .65 : 1 - 2 * (ph - .65) / .35; }           // rises for 65% of its time
  function heat(rate, depth) { return Math.min(.5, .5 * depth * (.8 + .07 * rate)); }            // the oscillator swings wider as it goes faster
  function cellR(b) { return DARK * Math.pow(BRIGHT / DARK, clamp(b, 0, 1)); }
  var LAMP_UP = .035, LAMP_DOWN = .07;                                                          // a filament heats faster than it cools
  M.phase.lampAt = function (rate, depth, ph) { var v = .5, n = 64, h = heat(rate, depth), stop = 3 * n + Math.round(ph * n); for (var i = 0; i < stop; i++) { var u = .5 + h * Math.sin(TAU * i / n); v += (u - v) * (1 - Math.exp(-1 / (rate * n * (u > v ? LAMP_UP : LAMP_DOWN)))); } return v; };
  M.phase.corners = function (P, ph, lamp) {
    var m = Math.round(P.model); if (m === 3) { var R = cellR(lamp == null ? M.phase.lampAt(P.rate, P.depth, ph) : lamp); return VIBE.map(function (c) { return 1 / (TAU * R * c); }); }
    var f = (1 / RS + KJ * (OV + SW * P.depth * tri(ph))) / CS / TAU, o = []; for (var i = 0; i < STAGES[m]; i++) o.push(f); return o;
  };
  function wet(fc, hz) { var a = 0; for (var i = 0; i < fc.length; i++) a -= 2 * Math.atan(hz / fc[i]); return a; }
  M.phase.gain = function (P, fc, hz) {
    var a = wet(fc, hz), k = P.fb * .75, re = Math.cos(a), im = Math.sin(a), dr = 1 - k * re, di = -k * im, q = dr * dr + di * di, wr = (re * dr + im * di) / q, wi = (im * dr - re * di) / q, v = P.out > .5;
    return v ? Math.hypot(wr, wi) * (1 - k) : Math.hypot(1 + wr, wi) * .5 * (1 - k * .5);
  };
  M.phase.notches = function (P, fc) { var o = []; if (P.out > .5) return o; for (var k = 0; k < fc.length / 2; k++) { var t = -(2 * k + 1) * Math.PI, a = 1, b = 1e6; for (var i = 0; i < 50; i++) { var c = Math.sqrt(a * b); if (wet(fc, c) > t) a = c; else b = c; } o.push(a); } return o; };
  F.define({ id: "phaser", name: "Phaser", group: "models", about: "Gaps in the sound move up and down. Two, four or six matching stages, or four very unequal ones around a pulsing lamp.",
    ins: IO.ins, outs: IO.outs,
    params: [{ id: "model", name: "Model", opts: ["Two stages", "Four stages", "Six stages", "Lamp"], def: 1, redraw: true },
      { id: "rate", name: "Speed", min: .05, max: 10, def: .6, curve: "log", fmt: function (v) { return v.toFixed(v < 1 ? 2 : 1) + " Hz"; } }, amt("depth", "Depth", 1), { id: "sync", name: "Sync", opts: SYNC, def: 0 },
      amt("fb", "Feedback", 0), { id: "out", name: "Output", opts: ["Phaser", "Vibrato"], def: 0 }, amt("width", "Width", 0), { id: "level", name: "Level", min: 0, max: 2, def: 1, fmt: pct }],
    create: function (sr, env) {
      var t = new Turn(sr), ch = [0, 1].map(function () { return { s: new Float64Array(6), d: new Float64Array(6), w: 0, dc: 0, lamp: .5 }; }), dep = new D.Smooth(sr, .05), wid = new D.Smooth(sr, .05), lev = new D.Smooth(sr, .02), fb = new D.Smooth(sr, .03), vib = new D.Smooth(sr, .02), last = -1, fade = 1, up = 1 - Math.exp(-1 / (LAMP_UP * sr)), dn = 1 - Math.exp(-1 / (LAMP_DOWN * sr)), aDC = p1(16, sr), h2 = .5 / sr, B0 = Math.tanh(.1);
      return { process: function (I, O, P, n, T) {
        t.block(P, T); var m = Math.round(P.model), N = STAGES[m], i, c, j;
        if (m !== last) { if (last >= 0) { fade = 0; ch.forEach(function (S) { S.s.fill(0); S.d.fill(0); S.w = 0; }); } last = m; }
        dep.to(P.depth); wid.to(P.width); lev.to(P.level); fb.to(P.fb * .75); vib.to(P.out > .5 ? 1 : 0); var amp = heat(t.hz, 1);
        for (i = 0; i < n; i++) {
          var d = dep.run(), w = wid.run(), g = lev.run(), k = fb.run(), v = vib.run(); if (fade < 1) fade = Math.min(1, fade + 1 / (.01 * sr));
          for (c = 0; c < 2; c++) {
            var S = ch[c], x = (c ? I.R : I.L)[i], ph = t.ph + (c ? .5 * w : 0), y, vc, G, q; if (ph >= 1) ph -= 1;
            y = x + k * S.w;
            if (m === 3) {
              var u = .5 + amp * d * Math.sin(TAU * ph); S.lamp += (u - S.lamp) * (u > S.lamp ? up : dn); var R = cellR(S.lamp);
              y = (Math.tanh(.9 * y + .1) - B0) / .9;                 // the transistor preamplifier bends one side a little more than the other
              for (j = 0; j < 4; j++) { q = h2 / (R * VIBE[j]); G = q < .3 ? q * (1 + q * q / 3) : Math.tan(Math.min(q, .78)); vc = (G * y + S.s[j]) / (1 + G); S.s[j] = 2 * vc - S.s[j]; y -= 2 * vc; }
              if (!c) O.lfo[i] = 2 * S.lamp - 1;
            } else {
              var e = OV + SW * d * tri(ph);
              for (j = 0; j < N; j++) {                                // each transistor's resistance also follows the sound across it, so loud notes bend the sweep
                var o = e - .5 * S.d[j]; if (S.d[j] > e) o = .5 * e * e / S.d[j]; q = h2 * (1 / RS + KJ * Math.max(0, o)) / CS; G = q < .3 ? q * (1 + q * q / 3) : Math.tan(Math.min(q, .78));
                vc = (G * y + S.s[j]) / (1 + G); S.s[j] = 2 * vc - S.s[j]; S.d[j] = y - vc; y -= 2 * vc;
              }
              if (!c) O.lfo[i] = tri(ph);
            }
            S.w = y = clamp(y, -4, 4); var z = v * y * (1 - k) + (1 - v) * (x + y) * .707 * (1 - k * .5); S.dc += (z - S.dc) * aDC; (c ? O.R : O.L)[i] = (z - S.dc) * g * fade;
          }
          t.ph += t.inc; if (t.ph >= 1) t.ph -= 1;
        }
        t.tell(env, n, m === 3 ? { lamp: ch[0].lamp } : null);
      } };
    } });

  // ---------- two of anything, one at a time, at one loudness ----------
  F.define({ id: "abswitch", name: "A/B switch", group: "shape", about: "Plays one of three sounds, and makes them equally loud first, so you compare their color and not their volume.",
    ins: [{ id: "aL", name: "A left" }, { id: "aR", name: "A right", normal: "aL" }, { id: "bL", name: "B left" }, { id: "bR", name: "B right", normal: "bL" }, { id: "dL", name: "Plain left" }, { id: "dR", name: "Plain right", normal: "dL" }],
    outs: [{ id: "L", name: "Left" }, { id: "R", name: "Right" }],
    params: [{ id: "pick", name: "Play", opts: ["A", "B", "Plain"], def: 0 }, { id: "match", name: "Equal loudness", opts: ["On", "Off"], def: 0 }],
    create: function (sr, env) {
      function Ear() { this.h = new D.Svf(sr).set(90, .707); this.t = 0; this.e = 0; } var aT = p1(1500, sr);   // near how loud it seems: less bass, more treble
      Ear.prototype.run = function (x) { this.h.run(x); var y = this.h.hp; this.t += (y - this.t) * aT; return y + .6 * (y - this.t); };
      var ears = [0, 1, 2, 3, 4, 5].map(function () { return new Ear(); }), E = [0, 0, 0], cnt = 0, w = [1, 0, 0], g = [new D.Smooth(sr, .15, 1), new D.Smooth(sr, .15, 1), new D.Smooth(sr, .15, 1)], told = 0, c15 = 1 - Math.exp(-1 / (.006 * sr)), dB = function (v) { return 10 * Math.log10(v + 1e-10); };
      return { message: function (m) { if (m.do === "reset") cnt = Math.min(cnt, .12 * sr); }, process: function (I, O, P, n) {
        var In = [I.aL, I.aR, I.bL, I.bR, I.dL, I.dR], i, k, pick = Math.round(P.pick), s = [0, 0, 0];
        for (k = 0; k < 6; k++) for (i = 0; i < n; i++) { var y = ears[k].run(In[k][i]); s[k >> 1] += y * y; }
        var top = Math.max(s[0], s[1], s[2]) / n; if (top > 1e-6) { cnt = Math.min(cnt + n, 4 * sr); var a = n / Math.max(n, cnt); for (k = 0; k < 3; k++) E[k] += (s[k] / n - E[k]) * a; }
        var ref = E[2] > 1e-7 ? E[2] : (E[0] + E[1]) / 2, off = P.match > .5;
        for (k = 0; k < 3; k++) g[k].to(off || cnt < .1 * sr || E[k] < 1e-8 ? 1 : clamp(Math.sqrt(ref / E[k]), .25, 4));
        for (i = 0; i < n; i++) { var l = 0, r = 0; for (k = 0; k < 3; k++) { w[k] += ((k === pick ? 1 : 0) - w[k]) * c15; var q = g[k].run() * w[k]; l += In[2 * k][i] * q; r += In[2 * k + 1][i] * q; } O.L[i] = l; O.R[i] = r; }
        told += n; if (told > sr / 5) { told = 0; env.post({ a: dB(E[0]), b: dB(E[1]), d: dB(E[2]), ga: 20 * Math.log10(g[0].v), gb: 20 * Math.log10(g[1].v) }); }
      } };
    } });
})();
