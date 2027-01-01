// mods-models-delay.js: Chorus and flanger, Echo: a Model menu each (as mods-models.js). Load after core.js, dsp.js and mods-models.js.
// Sources and what is ours: based-on/models.md.   FxModels.chorus.delays(P, ph) -> [left ms, right ms]   .gain(P, ms, hz) -> |H|   FxModels.echo.heads(P, bpm) -> [seconds]
// Posts about 20 a second: chorus { ph, rate }.
(function () {
  "use strict";
  var F = globalThis.FxCore, D = globalThis.FxDsp, M = globalThis.FxModels; if (!F || !D || !M || F.types.chorusflanger) return;
  var TAU = 2 * Math.PI, SYNC = ["Free", "1 bar", "1/2", "1/4", "1/8", "1/8 triplet", "1/16"], BEATS = [0, 4, 2, 1, .5, 1 / 3, .25];
  function pct(v) { return Math.round(v * 100) + "%"; } function clamp(v, a, b) { return v < a ? a : v > b ? b : v; } function p1(hz, sr) { return 1 - Math.exp(-TAU * Math.min(hz, sr * .45) / sr); }
  function amt(id, name, d, o) { return Object.assign({ id: id, name: name, min: 0, max: 1, def: d, fmt: pct }, o || {}); }
  var INS = [{ id: "L", name: "Left" }, { id: "R", name: "Right", normal: "L" }], OUTS = [{ id: "L", name: "Left" }, { id: "R", name: "Right" }];
  function tri(ph) { ph -= Math.floor(ph); return ph < .5 ? 4 * ph - 1 : 3 - 4 * ph; }
  // ---------- chorus and flanger ----------
  // lo, hi: shortest and longest delay in ms; band: what gets through the chip's filters; fb: most feedback
  var CH = [{ lo: 5.12, hi: 10.2, band: [48, 6600], fb: .5 }, { mid: 4.27, dev: .16, band: [48, 8000], fb: 0 }, { lo: 1.02, hi: 12.8, band: [60, 9000], fb: .88 }, { lo: .8, hi: 6, band: [30, 15000], fb: .82 }];
  M.chorus = { delays: function (P, ph) {
    var m = Math.round(P.model), q = CH[m], t = tri(ph), d = P.depth;
    if (m === 1) return [q.mid / (1 + q.dev * d * t), q.mid / (1 - q.dev * d * t)];          // two chips, their clocks pushed in opposite directions
    if (m === 0) { var c = q.lo + (q.hi - q.lo) * P.manual, w = (q.hi - q.lo) * .5 * d; c = clamp(c, q.lo + w, q.hi - w); return [c + w * t, c + w * t]; }
    var a = clamp(1 - P.manual, d / 2, 1 - d / 2) + d / 2 * t, x = q.lo * Math.pow(q.hi / q.lo, a); return [x, x];   // flangers sweep in ratios, so the notches move evenly to the ear
  }, gain: function (P, ms, hz) {
    var m = Math.round(P.model), q = CH[m], k = P.fb * q.fb, a = -TAU * hz * ms / 1000, w = 1 / Math.sqrt((1 + Math.pow(hz / q.band[1], 4)) * (1 + Math.pow(q.band[0] / hz, 2))), re = w * Math.cos(a), im = w * Math.sin(a);
    k = m === 3 ? -k : k; var dr = 1 - k * re, di = -k * im, n = dr * dr + di * di, wr = (re * dr + im * di) / n, wi = (im * dr - re * di) / n; return P.out > .5 ? Math.hypot(wr, wi) : Math.hypot(1 + wr, wi) * .5;
  } };
  F.define({ id: "chorusflanger", name: "Chorus and flanger", group: "models", about: "A copy a few thousandths of a second late, and the lateness keeps changing. Two choruses and two flangers.",
    ins: INS, outs: OUTS.concat([{ id: "lfo", name: "Its LFO", type: "cv" }]),
    params: [{ id: "model", name: "Model", opts: ["One chip (CE-2)", "Two chips (Dimension)", "Flanger (BF-2)", "Flanger (Mistress)"], def: 0, redraw: true }, { id: "rate", name: "Speed", min: .05, max: 8, def: .8, curve: "log", fmt: function (v) { return v.toFixed(v < 1 ? 2 : 1) + " Hz"; } },
      amt("depth", "Depth", .7), { id: "sync", name: "Sync", opts: SYNC, def: 0 }, amt("manual", "Manual", .5), amt("fb", "Feedback", 0), { id: "out", name: "Output", opts: ["Mixed", "Late copy only"], def: 0 }, { id: "level", name: "Level", min: 0, max: 2, def: 1, fmt: pct }],
    create: function (sr, env) {
      var ln = new D.Line(sr, .06), ph = 0, told = 0, last = -1, fade = 1, S = [0, 1].map(function () { return { i: new D.Svf(sr), o: new D.Svf(sr), hp: 0, w: 0, d: new D.Smooth(sr, .004), dc: 0 }; }), lv = new D.Smooth(sr, .02), fb = new D.Smooth(sr, .03), out = new D.Smooth(sr, .02), dep = new D.Smooth(sr, .06), man = new D.Smooth(sr, .06), Q = {};
      return { process: function (I, O, P, n, T) {
        var m = Math.round(P.model), q = CH[m], b = BEATS[Math.round(P.sync)], hz = b ? T.bpm / 60 / b : P.rate, i, c; if (b && T.playing) { ph = T.beat / b; ph -= Math.floor(ph); }
        if (m !== last) { if (last >= 0) fade = 0; last = m; S.forEach(function (s) { s.i.set(q.band[1], .707); s.o.set(q.band[1], .707); s.w = 0; }); } Q.model = m; lv.to(P.level); fb.to(P.fb * q.fb); out.to(P.out > .5 ? 1 : 0); dep.to(P.depth); man.to(P.manual); var aH = p1(q.band[0], sr), mono = m < 2, dl = null;
        for (i = 0; i < n; i++) {
          if (!(i & 7)) { Q.depth = dep.v; Q.manual = man.v; dl = M.chorus.delays(Q, ph); }   // the smoothing below draws the line between these
          dep.run(); man.run(); if (fade < 1) fade = Math.min(1, fade + 1 / (.01 * sr)); var k = fb.run(), g = lv.run() * fade, u = out.run(), x = [I.L[i], I.R[i]]; if (mono) x[0] = x[1] = .5 * (x[0] + x[1]);
          var wr = [0, 0]; for (c = 0; c < 2; c++) { var s = S[c], y = x[c] + (m === 3 ? -k : k) * s.w; s.hp += (y - s.hp) * aH; s.i.run(y - s.hp); y = s.i.lp; wr[c] = 1.6 * Math.tanh(y / 1.6); } ln.put(wr[0], wr[1]);
          for (c = 0; c < 2; c++) { s = S[c]; var t = s.d.to(dl[c] * sr / 1000).run(); s.w = s.o.run(ln.hr(c ? ln.R : ln.L, ln.w - 1 - Math.max(2, t))); }
          for (c = 0; c < 2; c++) {   // Dimension: each side also gets the other chip upside down, 39k against 180k, and thinned
            var w = S[c].w, z = m === 1 ? (1 - u) * x[c] * 1.18 + w - .22 * S[1 - c].w : (1 - u) * x[c] + w; z *= u > .5 ? 1 : .707 * (1 - .35 * k); (c ? O.R : O.L)[i] = z * g; }
          O.lfo[i] = tri(ph); ph += hz / sr; if (ph >= 1) ph -= 1;
        }
        told += n; if (told > sr / 20) { told = 0; env.post({ ph: ph, rate: hz }); }
      } };
    } });

  // ---------- echo ----------
  var EC = [{ lo: .02, hi: .3, band: [40, 2800, 3800] }, { lo: .03, hi: .55, band: [40, 5000, 6000] }, { lo: .06, hi: .75, band: [90, 5000, 7000], tape: 1 }, { lo: .065, hi: .185, band: [90, 5000, 7000], tape: 1 }, { lo: .02, hi: 1.5, band: [10, 18000, 18000] }];
  var HEADS = [[1], [2], [3], [1, 2], [2, 3], [1, 3], [1, 2, 3]];
  M.echo = { heads: function (P, bpm) { var m = Math.round(P.model), q = EC[m], b = BEATS[Math.round(P.sync || 0)], t = b ? b * 60 / bpm : P.time; if (m === 3) { var h = HEADS[Math.round(P.heads)], a = clamp(t / h[h.length - 1], q.lo, q.hi); return h.map(function (k) { return a * k; }); } return [clamp(t, q.lo, q.hi)]; }, range: function (m) { var q = EC[m]; return m === 3 ? [q.lo, q.hi * 3] : [q.lo, q.hi]; } };
  F.define({ id: "echomodel", name: "Echo machines", group: "models", about: "One echo, five machines: two analog chips, two tapes and a digital one. Each repeat goes round again, so each machine's faults add up.",
    ins: INS, outs: OUTS,
    params: [{ id: "model", name: "Model", opts: ["Short chip (DM-2)", "Long chip (Memory Man)", "Tape, sliding head (Echoplex)", "Tape, three heads (Space Echo)", "Digital"], def: 0, redraw: true, ui: "select" }, { id: "time", name: "Time", min: .02, max: 1.5, def: .3, curve: "log", fmt: function (v) { return Math.round(v * 1000) + " ms"; } },
      amt("rep", "Repeats", .45), amt("mix", "Echo level", .5), { id: "sync", name: "Sync", opts: SYNC, def: 0 }, { id: "heads", name: "Heads", opts: ["1", "2", "3", "1 and 2", "2 and 3", "1 and 3", "All three"], def: 6 }, amt("wob", "Wobble", .3), amt("push", "Input drive", .2), { id: "level", name: "Level", min: 0, max: 2, def: 1, fmt: pct }, { id: "dry", name: "My dry sound", opts: ["On", "Off"], def: 0, ui: "hide" }],
    create: function (sr) {
      var ln = new D.Line(sr, 1.8), S = [0, 1].map(function (c) { return { i: new D.Svf(sr), o: new D.Svf(sr), hp: 0, fb: 0, wow: new D.Wow(sr, 31) }; }), t = [0, 1, 2].map(function () { return new D.Smooth(sr, .12); }), g = [0, 1, 2].map(function () { return new D.Smooth(sr, .03); }), rep = new D.Smooth(sr, .03), mix = new D.Smooth(sr, .02), dry = new D.Smooth(sr, .02), lv = new D.Smooth(sr, .02), ph = 0, last = -1, fade = 1;
      return { message: function (m) { if (m.do === "stop") { ln.L.fill(0); ln.R.fill(0); } }, process: function (I, O, P, n, T) {
        var m = Math.round(P.model), q = EC[m], hs = M.echo.heads(P, T.bpm), i, c, j; if (m !== last) { if (last >= 0) fade = 0; last = m; S.forEach(function (s) { s.i.set(q.band[1], .707); s.o.set(q.band[2], .707); }); }
        for (j = 0; j < 3; j++) { if (hs[j] != null) t[j].to(hs[j] * sr); g[j].to(hs[j] != null ? 1 / Math.sqrt(hs.length) : 0); } rep.to(P.rep * (m === 4 ? .98 : 1.08)); mix.to(P.mix); dry.to(P.dry > .5 ? 0 : 1); lv.to(P.level); var aH = p1(q.band[0], sr), wob = P.wob, push = m === 4 ? 0 : P.push, pk = 1 + 5 * push * push, lim = q.tape ? .7 : m === 4 ? 4 : 1.1;
        for (i = 0; i < n; i++) {
          if (fade < 1) fade = Math.min(1, fade + 1 / (.02 * sr)); var r = rep.run(), mx = mix.run(), d = dry.run(), l = lv.run(), a = [0, 0]; for (c = 0; c < 2; c++) {
            var s = S[c], x = (c ? I.R : I.L)[i], y = x; if (push) y = Math.tanh(x * pk * 1.5) / (1.5 * Math.pow(pk, .7)); y += s.fb * r; s.hp += (y - s.hp) * aH; y = m === 4 ? y - s.hp : s.i.run(y - s.hp); a[c] = lim * Math.tanh(y / lim); }
          ln.put(a[0], a[1]); var off = q.tape ? S[0].wow.run(wob, wob) : m === 1 ? .012 * wob * t[0].v * Math.sin(TAU * ph) * .5 : 0; ph += .9 / sr; if (ph >= 1) ph -= 1;
          var A = 0, B = 0; for (j = 0; j < 3; j++) { var tt = t[j].run(), gg = g[j].run(); if (gg < 1e-4) continue; var p = ln.w - 1 - Math.max(3, tt + off); A += ln.hr(ln.L, p) * gg; B += ln.hr(ln.R, p) * gg; }
          if (m !== 4) { A = S[0].o.run(A); B = S[1].o.run(B); } S[0].fb = A; S[1].fb = B; A *= fade; B *= fade; O.L[i] = (I.L[i] * d + A * mx * 1.2) * l; O.R[i] = (I.R[i] * d + B * mx * 1.2) * l;
        }
      } };
    } });
})();
