// mods-models-filter.js: Wah (a filter moved by a foot, by the playing or by a slow wave) and Octave (three ways to another octave).
// Load after core.js, dsp.js, mods-models.js and mods-models-drive.js. Sources and what is ours: based-on/models.md.
// FxModels.wah.gain(P, hz0, hz) -> |H|   .span(P) -> [lowest, highest]   FxModels.octave.wave(P, hz, n) -> { in, out }, two turns of the note
// Posts about 20 a second: wah { hz }.
(function () {
  "use strict";
  var F = globalThis.FxCore, D = globalThis.FxDsp, M = globalThis.FxModels; if (!F || !D || !M || !M.parts || F.types.wah) return; var B = M.parts, TAU = 2 * Math.PI;
  function pct(v) { return Math.round(v * 100) + "%"; } function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function amt(id, name, d, o) { return Object.assign({ id: id, name: name, min: 0, max: 1, def: d, fmt: pct }, o || {}); }
  var INS = [{ id: "L", name: "Left" }, { id: "R", name: "Right", normal: "L" }], OUTS = [{ id: "L", name: "Left" }, { id: "R", name: "Right" }];
  // ---------- wah ----------
  function span(P) { return Math.round(P.model) === 0 ? [450, 1600] : Math.round(P.range) ? [200, 5000] : [90, 2300]; }
  function qOf(P) { return Math.round(P.model) === 0 ? 5.5 : 1 / (1.1 - .97 * P.peak); }
  M.wah = { span: span, gain: function (P, f0, hz) { var q = qOf(P), w = hz / f0, d = 1 / Math.hypot(1 - w * w, w / q), md = Math.round(P.mode); if (Math.round(P.model) === 0) return 7.9 * w / q * d; return (md === 0 ? 1 : md === 1 ? w : w * w) * d; } };
  F.define({ id: "wah", name: "Wah", group: "models", about: "One loud spot that slides up and down through the sound, like a mouth opening. Move it by foot, by playing harder, or by a slow wave.",
    ins: INS, outs: OUTS.concat([{ id: "cv", name: "Where it is", type: "cv" }]),
    params: [{ id: "model", name: "Model", opts: ["Foot pedal (Cry Baby)", "By your playing (Mu-Tron III)"], def: 0, redraw: true }, { id: "by", name: "Moved by", opts: ["The pedal", "How hard you play", "A slow wave"], def: 0 }, amt("pos", "Pedal", .5), { id: "rate", name: "Wave speed", min: .1, max: 8, def: .8, curve: "log", fmt: function (v) { return v.toFixed(1) + " Hz"; } },
      amt("sens", "Sensitivity", .5), amt("peak", "Peak", .75), { id: "mode", name: "Filter", opts: ["Low-pass", "Band-pass", "High-pass"], def: 1 }, { id: "range", name: "Range", opts: ["Low", "High"], def: 0 }, { id: "dir", name: "Direction", opts: ["Up", "Down"], def: 0 }, { id: "level", name: "Level", min: 0, max: 2, def: 1, fmt: pct }],
    create: function (sr, env) {
      var A = new D.Svf(sr), Z = new D.Svf(sr), e1 = 0, e2 = 0, ph = 0, w = new D.Smooth(sr, .012), lv = new D.Smooth(sr, .02), told = 0, last = -1, fade = 1, hz = 500;
      return { process: function (I, O, P, n) {
        var m = Math.round(P.model), by = Math.round(P.by), md = Math.round(P.mode), sp = span(P), q = qOf(P), g = .25 * Math.pow(160, P.sens), r = sp[1] / sp[0], x, y; if (m !== last) { if (last >= 0) fade = 0; last = m; } lv.to(P.level);
        for (var i = 0; i < n; i++) {
          if (fade < 1) fade = Math.min(1, fade + 1 / (.015 * sr)); var a = Math.max(Math.abs(I.L[i]), Math.abs(I.R[i])) * g; e1 += (a - e1) / ((a > e1 ? .001 : .15) * sr); var u = clamp((e1 - .03) / .9, 0, 1); e2 += (u - e2) / ((u > e2 ? .015 : .25) * sr);   // a rectifier, then a cell that lights fast and fades slowly
          if (!(i & 7)) { var p = by === 1 ? e2 : by === 2 ? .5 - .5 * Math.cos(TAU * ph) : P.pos; if (P.dir > .5) p = 1 - p; w.to(p); hz = sp[0] * Math.pow(r, w.v); A.set(hz, q); Z.set(hz, q); } w.run(); ph += P.rate / sr; if (ph >= 1) ph -= 1;
          var l = lv.run() * fade; for (var c = 0; c < 2; c++) { var s = c ? Z : A; x = (c ? I.R : I.L)[i]; s.run(x); y = m === 0 ? 7.9 * s.bp / q * .6 : (md === 0 ? s.lp : md === 1 ? s.bp : s.hp) * 1.1; (c ? O.R : O.L)[i] = 1.4 * Math.tanh(y / 1.4) * l; } O.cv[i] = 2 * w.v - 1;
        }
        told += n; if (told > sr / 20) { told = 0; env.post({ hz: hz }); }
      } };
    } });

  // ---------- octave ----------
  // the pedal that counts: it follows the lowest partial, flips a switch at the bottom of every (or every second) wave, and turns the sound over with it.
  // The whole wave is lifted above zero first (its capacitor and diode) and turned over where it touches zero, or a tone three times too high would come out
  function Divide(sr) { var a = new D.Svf(sr).set(400, .8), o1 = new D.Svf(sr).set(230, .6), o1b = new D.Svf(sr).set(330, .7), o2 = new D.Svf(sr).set(130, .6), o2b = new D.Svf(sr).set(200, .7), up = 0, dn = 0, hi = false, f1 = 1, f2 = 1, k = Math.exp(-1 / (.03 * sr)), s1 = 1, s2 = 1, lift = 0;
    this.run = function (x, P) { var y = a.run(x); up = Math.max(y, up * k); dn = Math.min(y, dn * k); if (!hi && y > up * .75 && up > 1e-4) hi = true; else if (hi && y < dn * .75) { hi = false; f1 = -f1; if (f1 > 0) f2 = -f2; } s1 += (f1 - s1) * .2; s2 += (f2 - s2) * .2; lift = Math.max(-x, lift * k); return x * P.dry + (o1b.run(o1.run((x + lift) * s1)) * P.o1 + o2b.run(o2.run((x + lift) * s2)) * P.o2) * .95; }; }
  // the fuzz that folds: every dip is turned up into a second bump, so there are twice as many
  function Fold(sr) { var hp = new B.Lp(sr).hz(80), dc = new B.Lp(sr).hz(40), top = new B.Lp(sr).hz(6000), sm = new B.Lp(sr).hz(3500), r = new B.Rail(1, 1); this.run = function (x, g, oct) { var v = sm.run(r.run(hp.hp(x) * g)), f = Math.sqrt(v * v + .0009) - .03; return top.run(dc.hp(v + (1.6 * f - v) * oct)); }; }
  var STEPS = [-24, -12, -7, -5, 5, 7, 12, 24];
  F.define({ id: "octavemodel", name: "Octave", group: "models", about: "Another octave from the note you play. One circuit counts the waves, one folds them, and one plays them back at another speed.",
    ins: INS, outs: OUTS,
    params: [{ id: "model", name: "Model", opts: ["Counting, down (OC-2)", "Folding, up (Octavia)", "Playing back faster (Whammy)"], def: 0, redraw: true }, amt("dry", "My note", .7), amt("o1", "One octave down", .7), amt("o2", "Two octaves down", 0), amt("fuzz", "Fuzz", .5), amt("oct", "Fold", 1), { id: "to", name: "Toe goes to", opts: ["2 octaves down", "1 octave down", "A 5th down", "A 4th down", "A 4th up", "A 5th up", "1 octave up", "2 octaves up"], def: 6 }, amt("toe", "Pedal", 1), { id: "level", name: "Level", min: 0, max: 2, def: 1, fmt: pct }],
    create: function (sr) {
      var dv = new Divide(sr), fo = new Fold(sr * B.OS), Q = { g: 1, o: 1 }, ov = new B.Over(function (v) { return fo.run(v, Q.g, Q.o); }), sh = new D.Shift(sr, 55), toe = new D.Smooth(sr, .02), lv = new D.Smooth(sr, .02), dr = new D.Smooth(sr, .02), last = -1, fade = 1;
      return { process: function (I, O, P, n) {
        var m = Math.round(P.model); if (m !== last) { if (last >= 0) fade = 0; last = m; } toe.to(P.toe * STEPS[Math.round(P.to)]); lv.to(P.level); dr.to(P.dry); Q.g = Math.pow(10, (6 + 28 * P.fuzz) / 20); Q.o = P.oct;
        for (var i = 0; i < n; i++) { if (fade < 1) fade = Math.min(1, fade + 1 / (.02 * sr)); var x = .5 * (I.L[i] + I.R[i]), d = dr.run(), t = toe.run(), y = m === 0 ? dv.run(x, P) : m === 1 ? ov.run(x) * .22 : x * d * .5 + sh.run(x, Math.pow(2, t / 12)) * .9; O.L[i] = O.R[i] = y * lv.run() * fade; }
      } };
    } });
  M.octave = { wave: function (P, hz, n) { var sr = 48000, m = Math.round(P.model), N = Math.round(sr / hz), T = 24, a = [], b = [], dv = new Divide(sr), fo = new Fold(sr), r = Math.pow(2, P.toe * STEPS[Math.round(P.to)] / 12), g = Math.pow(10, (6 + 28 * P.fuzz) / 20); function s(t) { return .4 * (Math.sin(TAU * t) + .3 * Math.sin(2 * TAU * t + .4)); }
    for (var i = 0; i < N * T; i++) { var x = s(i / N), y = m === 0 ? dv.run(x, P) : m === 1 ? fo.run(x, g, P.oct) * .22 : s(i / N * r) * .9 + x * P.dry * .5; if (i >= N * (T - 4)) { a.push(x); b.push(y); } } function pick(q) { return Array.from({ length: n }, function (_, k) { return q[Math.floor(k * q.length / n)]; }); } return { in: pick(a), out: pick(b) }; } };
})();
