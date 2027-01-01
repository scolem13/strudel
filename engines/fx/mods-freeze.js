// mods-freeze.js: Freeze Synth and Sustain Pedal, two ways to hold a sound (format: MODULES.md; what they are based on: based-on/freeze-synth.md, sustain.md)
//   freezesynth   holds a SPECTRUM: one instant, every partial going on for ever, gliding partial by partial into the next one, in layers, then one of 11 effects.
//                 { do: "press" } then { do: "press", up: true }; { do: "onoff" } a press and release at once; { do: "stop" }
//                 posts { on, held, voices: [levels], spec: [72 bands 0..1, 60 Hz to 8 kHz], hit }
//   sustainpedal  holds the RECORDING: the ringing part of the last note, joined to itself in short crossfaded pieces, up to five layers, by how far a pedal is down.
//                 { do: "full" | "half" } then the same with up: true; { do: "depth", v: 0..1 } (a slider, a MIDI pedal); { do: "stop" }
//                 posts { depth, zone: 0 | 1 | 2, layers: [{ lvl, held, secs, env: [32 peaks], at }] }
(function () {
  "use strict";
  var F = globalThis.FxCore; if (!F && typeof require === "function") F = require("./core.js");
  var D = globalThis.FxDsp; if (!D && typeof require === "function") D = require("./dsp.js");
  var TAU = 2 * Math.PI, IN = [{ id: "L", name: "Left" }, { id: "R", name: "Right", normal: "L" }], OUT = [{ id: "L", name: "Left" }, { id: "R", name: "Right" }];
  function secs(v) { return v < .095 ? Math.round(v * 1000) + " ms" : v.toFixed(1) + " s"; }

  // ---------------------------------------------------------------- the effects of the Freeze Synth, each run(x, rate 0..1, depth 0..1), one sample
  var STEPS = [-12, -10, -9, -8, -7, -5, -3, -2, -1, 0, 2, 3, 4, 5, 7, 9, 10, 11, 12];
  function hz(r) { return .05 * Math.pow(200, r); }   // 0.05 to 10 Hz
  function Effects(sr) {
    var dl = new D.Line(sr, 1.2), sh = [new D.Shift(sr, 60), new D.Shift(sr, 60)], sv = new D.Svf(sr), ph = 0, p2 = 0, fb = 0, lp = 0, tm = null, ap = [0, 0, 0, 0, 0, 0], dr = 0, sq = 0, cut = null;
    function tap(d) { return dl.rd(dl.L, dl.w - 1 - Math.max(1, d)); }
    function osc(f) { ph += f / sr; if (ph >= 1) ph -= 1; return Math.sin(TAU * ph); }
    var fx = [
      function (x) { return x; },
      function (x, r, d) { var c = Math.pow(2, r * 50 / 1200); return x * (1 - d * .4) + (sh[0].run(x, c) + sh[1].run(x, 1 / c)) * .6 * d; },                                                       // Detune: how far, how much
      function (x, r, d) { var t = (.03 + .77 * r) * sr; tm = tm === null ? t : tm + (t - tm) * 4 / sr; var y = tap(tm + osc(.6) * .0012 * sr); lp += (y - lp) * .28; dl.put(x + Math.tanh(lp * .5), 0); return x + lp * d; },   // Delay: warm, a little unsteady
      function (x, r, d) { var t = (.03 + .77 * r) * sr; tm = tm === null ? t : tm + (t - tm) * 12 / sr; var y = tap(tm); dl.put(x + y * .45, 0); return x + y * d; },                                 // Echo: clean
      function (x, r, d) { var s = r < .42 ? r / .42 * 2 - 1 : osc(.05 * Math.pow(160, (r - .42) / .58)); dr += (s - dr) * .002; var y = tap((.0004 + .0036 * (1 + dr)) * sr); dl.put(x + Math.tanh(y * d * .88), 0); return (x + y) * .7; }, // Flange: Rate low, a filter that stands still
      function (x, r, d) { var k = Math.tan(Math.PI * 300 * Math.pow(8, .5 + .5 * osc(hz(r))) / sr), a = (k - 1) / (k + 1), v = x + fb * d * .75, i; for (i = 0; i < 6; i++) { var y = a * v + ap[i]; ap[i] = v - a * y; v = y; } fb = v; return (x + v) * .7; },   // Phase
      function (x, r, d) { var q = d * 2 - 1, w = Math.abs(q), y = tap((.006 + .0035 * w * osc(hz(r))) * sr); dl.put(x, 0); dr += ((q < 0 ? 1 : 0) - dr) * .001; return (x * (1 - dr) + y * (dr + (1 - dr) * w)) / (1 + (1 - dr) * w * .4); },   // Mod: vibrato to the left, chorus to the right
      function (x, r, d) { var f = .7 * Math.pow(10, r), a = osc(f); p2 += f * .83 / sr; if (p2 >= 1) p2 -= 1; lp += (x - lp) * .1; var h = x - lp; dl.put(h, lp); var y = tap((.002 + .0006 * a) * sr) * (.65 + .35 * a), b = dl.rd(dl.R, dl.w - 1 - .003 * sr) * (.75 + .25 * Math.sin(TAU * p2)); return y * Math.min(1, 2 * d) * 1.4 + b * Math.min(1, 2 - 2 * d) * 1.4; },   // Rotary: the bass speaker to the left, the horn to the right
      function (x, r, d) { return x * (1 - d * (.5 + .5 * osc(.5 * Math.pow(30, r)))); },                                                                                                               // Tremolo, sine
      function (x, r, d) { sq += ((osc(.5 * Math.pow(30, r)) > 0 ? 1 : 0) - sq) * .008; return x * (1 - d * sq); },                                                                                      // Tremolo, square
      function (x, r, d) { return x * (1 - d) + sh[0].run(x, Math.pow(2, STEPS[Math.round(r * 18)] / 12)) * d; },                                                                                       // Pitch: Rate walks up the scale
      function (x, r, d) { var c = 80 * Math.pow(120, r); cut = cut === null ? c : cut + (c - cut) * 60 / sr; return sv.set(cut, .7 + d * d * 14).run(x) / (1 + d * d * 1.5); }];
    return { run: function (k, x, r, d) { return fx[k](x, r, d); }, clear: function () { for (var i = 0; i < dl.N; i++) dl.L[i] = dl.R[i] = 0; tm = cut = null; fb = lp = 0; ap.fill(0); } };
  }

  // ---------------------------------------------------------------- Freeze Synth
  var FX = ["None", "Detune", "Delay", "Echo", "Flange", "Phase", "Vibrato / chorus", "Rotary speaker", "Tremolo, smooth", "Tremolo, on and off", "Pitch", "Filter"], NV = 8, BANDS = 72;
  function atk(a) { return 3 * a * a; }
  function dec(d, a) { return d > .995 ? Infinity : Math.max(.08 + 12 * Math.pow(d, 2.5), atk(a) * 1.25); }
  F.define({ id: "freezesynth", name: "Freeze Synth", group: "pedal", about: "Holds one instant of a sound for ever, glides it into the next, and plays it like a synth.", ins: IN, outs: OUT, buttons: ["press"],
    params: [
      { id: "mode", name: "Mode", opts: ["While held", "While held, each note", "Every note", "Press to change", "Effects only"], def: 2 },
      { id: "level", name: "Dry level", def: .7, fmt: function (v) { return v < .005 ? "Off" : (v >= 1 ? "+3.0" : (20 * Math.log10(v * 1.413)).toFixed(1)) + " dB"; } }, { id: "effect", name: "Frozen level", def: .6 },
      { id: "attack", name: "Attack", def: .1, fmt: function (v) { return v < .01 ? "At once" : secs(atk(v)); } }, { id: "decay", name: "Decay", def: 1, fmt: function (v) { return v > .995 ? "Until the next" : secs(dec(v, 0)); } },
      { id: "thresh", name: "Sensitivity", def: .7 }, { id: "layer", name: "Layer", def: 0 }, { id: "gliss", name: "Glide", def: 0, fmt: function (v) { return v < .01 ? "Off" : secs(3 * v * v + .03); } },
      { id: "fx", name: "Effect", opts: FX, ui: "select" }, { id: "rate", name: "Rate", def: .4 }, { id: "depth", name: "Depth", def: .5 }, { id: "fxon", name: "Effect is", opts: ["Off", "On"], def: 1 }, { id: "dry", name: "Dry sound", opts: ["On", "Off"] }],
    create: function (sr, env) {
      var n = 4096, h = n / 4, HB = n / 2, ln = new D.Line(sr, 1), an = new D.Freeze(sr, n), ff = new D.Fft(n), re = new Float64Array(n), im = new Float64Array(n), y = new Float32Array(2 * n), at = new D.Attack(sr), fo = new D.Follow(sr, .002, .08), rnd = D.Rnd(5), fxs = Effects(sr), V = [], i;
      for (i = 0; i < NV; i++) V.push({ on: false, mag: new Float32Array(HB + 1), w: new Float64Array(HB + 1), ph: new Float64Array(HB + 1), own: new Uint8Array(HB + 1), np: 0, bin: new Float32Array(64), src: new Float32Array(64), ga: new Float32Array(64), pa: new Float32Array(64), jit: new Float32Array(64), g: 1, gt: 0, env: 0, tgt: 1, rel: 0, age: 0, born: 0 });
      var since = 9e9, on = true, held = false, wait = -1, hitpk = 0, auto = false, last = -9e9, now = 0, cur = null, k = 0, c = 0, born = 0, pfx = -1, pc = 0, spec = new Float32Array(BANDS), hit = 0, dg = 0, eg = 0, mode = 2, idx = new Int16Array(400), presses = 0, fxm = 0, attack = 0, decay = 1, gliss = 0, layer = 0;
      // the peaks of a caught spectrum: up to 64, each owning the bins round it, so that a partial moves as one piece
      function peaks(v) {
        var m = v.mag, top = 0, b, c = 0, j; for (b = 2; b < HB; b++) if (m[b] > top) top = m[b]; var th = top * .004;
        for (;;) { c = 0; for (b = 3; b < HB - 2 && c < 400; b++) if (m[b] > th && m[b] >= m[b - 1] && m[b] > m[b + 1] && m[b] >= m[b - 2] && m[b] >= m[b + 2]) idx[c++] = b; if (c <= 64) break; th *= 1.35; }
        v.np = c; for (j = 0; j < c; j++) { b = idx[j]; v.bin[j] = v.w[b] * n / TAU; v.pa[j] = m[b]; } j = 0; for (b = 0; b <= HB; b++) { while (j < c - 1 && b > (idx[j] + idx[j + 1]) / 2) j++; v.own[b] = j; } return top;
      }
      function grab(P) {
        var v = null, i; for (i = 0; i < NV; i++) if (!V[i].on) { v = V[i]; break; } if (!v) { v = V[0]; for (i = 1; i < NV; i++) if (V[i].born < v.born) v = V[i]; if (v === cur) v = V[(V.indexOf(v) + 1) % NV]; }
        an.catch(ln, ln.L, ln.w); for (i = 0; i <= HB; i++) { v.mag[i] = an.mag[i]; v.w[i] = an.w[i]; v.ph[i] = an.ph[i]; } if (peaks(v) < .02) return;
        // Glide: partial by partial in order, lowest to lowest; those with nothing to come from move by the same interval as the last one
        var o = cur && cur.on && cur.env > .02 && gliss > .01 ? cur : null, r = 1; v.g = 1; if (o && o.np && v.np) { v.g = 0; v.gt = (3 * gliss * gliss + .03) * sr; for (i = 0; i < v.np; i++) { if (i < o.np) { r = o.bin[i] / v.bin[i]; v.ga[i] = Math.max(.1, Math.min(8, o.pa[i] / v.pa[i])); } else v.ga[i] = .3; v.src[i] = v.bin[i] * r; } }
        for (i = 0; i < NV; i++) if (V[i].on && V[i] !== v) { V[i].tgt *= mode === 0 ? 0 : layer; V[i].cut = true; }
        v.on = true; v.env = o ? Math.max(.3, o.env) : 0; v.tgt = 1; v.rel = 0; v.lv = 1; v.age = 0; v.cut = false; v.born = ++born; cur = v; hit = 1; c = h;
      }
      function release(t) { for (var i = 0; i < NV; i++) if (V[i].on) V[i].rel = t; }
      function frame() {
        var i, b, v, any = false; for (i = 0; i <= HB; i++) re[i] = im[i] = 0; for (i = HB + 1; i < n; i++) re[i] = im[i] = 0;
        for (var q = 0; q < NV; q++) { v = V[q]; if (!v.on) continue; any = true; v.age += h;
          var a = atk(attack) * sr; if (v.rel) v.env *= v.rel === Infinity ? 1 : Math.pow(.001, h / (v.rel * sr)); else v.env = a < h ? 1 : Math.min(1, v.env + h / a);
          v.lv += (v.tgt - v.lv) * (v.tgt < .001 && gliss < .01 ? .5 : .35); var gain = v.env * v.lv; if (gain < .0012 && (v.rel || v.cut && v.tgt < .0012)) { v.on = false; if (v === cur) cur = null; continue; }
          if (v.g < 1) v.g = Math.min(1, v.g + h / v.gt); var g = v.g * v.g * (3 - 2 * v.g); for (i = 0; i < v.np; i++) v.jit[i] = (rnd() - .5) * .15;
          for (b = 1; b < HB; b++) { var m = v.mag[b]; if (m < .003) continue; var o = v.own[b], w = v.w[b], t = b; if (v.np) { v.ph[b] += v.jit[o]; if (g < 1) { var f = v.bin[o] * Math.pow(v.src[o] / v.bin[o], 1 - g), d = f - v.bin[o]; w += TAU * d / n; t = b + Math.round(d); m *= 1 + (v.ga[o] - 1) * (1 - g); if (t < 1 || t >= HB) { v.ph[b] += w * h; continue; } } }
            var p = v.ph[b] += w * h; if (p > 1e5) v.ph[b] = p % TAU; re[t] += m * gain * Math.cos(p); im[t] += m * gain * Math.sin(p); } }
        spec.fill(0); if (any) { for (b = 5; b < 700; b++) { var z = Math.floor(Math.log(b * sr / n / 60) / Math.log(133) * BANDS); if (z >= 0 && z < BANDS) spec[z] = Math.max(spec[z], Math.hypot(re[b], im[b])); } for (i = 1; i < HB; i++) { re[n - i] = re[i]; im[n - i] = -im[i]; } ff.run(re, im, true); for (i = 0; i < n; i++) y[(k + i) & (2 * n - 1)] += re[i] * an.win[i] * (2 / 3); }
      }
      return {
        message: function (m) {
          if (m.do === "stop") { held = false; wait = -1; release(.3); return; } if (m.do !== "press") return;
          if (m.up) { held = false; if (mode < 2) { wait = wait >= 0 && !auto ? wait : -1; if (wait >= 0) presses = -1; release(dec(decay, attack)); } return; }
          var twice = now - last < .38 * sr; last = now; if (mode === 4) { on = !on; return; }
          if (mode < 2) { on = true; held = true; presses = 1; wait = Math.max(1, since < .09 * sr ? .09 * sr - since : 1); auto = false; return; }
          if (twice && on) { on = false; held = false; wait = -1; release(Math.min(2, dec(decay, attack))); last = -9e9; return; }
          if (!on) { on = true; if (mode === 2) return; } if (mode === 2) held = true; else { wait = Math.max(1, since < .09 * sr ? .09 * sr - since : 1); auto = false; }
        },
        process: function (I, O, P, N) {
          var md = Math.round(P.mode), f = P.fxon > .5 ? Math.round(P.fx) : 0; attack = P.attack; decay = P.decay; gliss = P.gliss; layer = P.layer; if (md !== mode) { mode = md; held = false; wait = -1; on = true; if (md === 4) release(.3); }
          if (f !== pfx) { fxm = 0; pfx = f; fxs.clear(); } var th = .25 * Math.pow(.008, P.thresh), dt = P.dry > .5 ? 0 : P.level * 1.413, dc = dec(decay, attack), follow = mode === 2 && on && !held || mode === 1 && held;
          for (var s = 0; s < N; s++, now++) {
            var xl = I.L[s], xr = I.R[s], x = (xl + xr) * .5; ln.put(x, 0); since++; var e = fo.run(x), a = Math.abs(x); if (at.run(x)) { since = 0; hitpk = 0; if (follow) { wait = .1 * sr; auto = true; } } if (since < .1 * sr && a > hitpk) hitpk = a;
            if (wait > 0 && --wait <= 0) { wait = -1; if (!auto || hitpk > th) { grab(P); if (presses < 0 && cur) { cur.env = 1; cur.rel = dc; } } presses = 0; }
            // Every note: the held sound fades by Decay once it is up, unless the switch is down
            if (mode === 2 && !(s & 63)) for (i = 0; i < NV; i++) { var v = V[i]; if (v.on && on) v.rel = held ? 0 : v.env > .995 || v.rel ? dc : 0; if (held && v.on) v.rel = Infinity; }
            if (++c >= h) { c = 0; frame(); } var j = k++ & (2 * n - 1), z = y[j]; y[j] = 0; if (mode === 4) z = on ? x : 0; fxm += (1 - fxm) * .002; z = f ? z * (1 - fxm) + fxs.run(f, z, P.rate, P.depth) * fxm : z;
            dg += (dt - dg) * .003; eg += (P.effect * 1.4 - eg) * .003; O.L[s] = xl * dg + z * eg; O.R[s] = xr * dg + z * eg;
          }
          if ((pc -= N) <= 0) { pc = sr / 18; var b = [], l = []; for (i = 0; i < BANDS; i++) b.push(+Math.min(1, Math.max(0, 1 + Math.log10(spec[i] / 300 + 1e-9) / 3)).toFixed(2)); for (i = 0; i < NV; i++) if (V[i].on) l.push(+(V[i].env * V[i].lv).toFixed(2)); env.post({ on: on, held: held, voices: l, spec: b, hit: hit }); hit = 0; }
        }
      };

    } });

  // ---------------------------------------------------------------- Sustain Pedal
  var R = 26000, ML = 5;   // the original records at 26 kHz
  function tail(v) { return v > .995 ? Infinity : v < .01 ? .02 : .05 + 12 * v * v; }
  F.define({ id: "sustainpedal", name: "Sustain Pedal", group: "pedal", about: "A piano's sustain pedal for any instrument: press, and what is ringing goes on.", ins: IN, outs: OUT, buttons: ["full", "half"],
    params: [
      { id: "depth", name: "Pedal", def: 0, ui: "hide", fmt: function (v) { return v < .15 ? "Up" : v < .7 ? "Half down" : "Down"; } }, { id: "blend", name: "Sustained level", def: .5, fmt: function (v) { return Math.abs(v - .5) < .015 ? "As played" : pc(v * 2); } },
      { id: "rise", name: "Rise", def: .1, fmt: function (v) { return v < .01 ? "At once" : secs(.02 + 3 * v * v); } }, { id: "tail", name: "Tail", def: .25, fmt: function (v) { return v > .995 ? "For ever" : v < .01 ? "Cut" : secs(tail(v)); } },
      { id: "sustain", name: "Sustain", def: .6, fmt: function (v) { return v > .985 ? "Never fades" : "Fades in " + secs(life(v)); } }, { id: "mode", name: "New layers", opts: ["Single", "Group"] }, { id: "limit", name: "Layers at most", min: 1, max: 5, def: 5, step: 1, fmt: function (v) { return String(Math.round(v)); } },
      { id: "dry", name: "Dry sound", opts: ["On", "Off"] }],
    create: function (sr, env) {
      var ln = new D.Line(sr, 6), at = new D.Attack(sr), rnd = D.Rnd(23), LY = [], i, since = 9e9, depth = 0, md = 0, zone = 0, downAt = 0, now = 0, born = 0, fresh = null, peak = 0, mix = 0, dg = -1, mu = 0, m1 = 0, m2 = 0, vol = 0, aa = [new D.Svf(sr), new D.Svf(sr)], pcount = 0, P0 = null, CAP = Math.round(R * 1.6), other = 0;
      for (i = 0; i < ML + 2; i++) LY.push({ on: false, b: new Float32Array(CAP + 4), gn: new Float32Array(66), n: 0, len: 0, p: [0, 0], g: [1, 1], i: 0, lvl: 0, rel: false, kill: false, life: 1, lp: 0, l2: 0, born: 0, pk: [] });
      function rd(l, p) { if (p < 0) p = 0; else if (p > l.n - 2) p = l.n - 2; var i = Math.floor(p), f = p - i, a = l.b[i]; return a + (l.b[i + 1] - a) * f; }
      function lev(l, p) { var u = Math.max(0, Math.min(63.99, p / l.n * 64)), i = Math.floor(u); return l.gn[i] + (l.gn[i + 1] - l.gn[i]) * (u - i); }
      // the next piece: somewhere else in the recording, moved to where its wave fits the piece that is ending
      function next(l) {
        var end = l.p[1] + l.len, room = Math.max(0, l.n - 2 * l.len - 2), want = room * rnd(), S = Math.min(Math.round(R * .014), Math.max(8, l.n >> 2)), top = -1e9, best = want, d, j, st = Math.max(2, l.len >> 6), q = Math.min(l.len, Math.round(R * .06));
        // a piece as near as can be to where the last one is would only repeat it
        for (var t = 0; t < 6 && Math.abs(want - end) < l.len * .5 && room > l.len; t++) want = room * rnd();
        for (d = -S; d <= S; d += 1) { var a = want + d; if (a < 0 || a > room + 1) continue; var c = 0, e = 1e-9; for (j = 0; j < q; j += st) { var u = rd(l, end + j), v = rd(l, a + j); c += u * v; e += v * v; } c /= Math.sqrt(e); if (c > top) { top = c; best = a; } }
        l.p[0] = end; l.p[1] = best; l.i = 0;
      }
      function capture() {
        // the ringing part: the second half of what has sounded since the last attack, never its first 50 ms
        var age = Math.min(since, 3.2 * sr), from = Math.max(age * .5, Math.min(age, .05 * sr)), n = age - from, l = null, k = R / sr, j; if (since > 5.5 * sr) { age = 1.6 * sr; n = .8 * sr; } n = Math.max(.028 * sr, n);
        for (j = 0; j < LY.length; j++) if (!LY[j].on) { l = LY[j]; break; } if (!l) { l = LY[0]; for (j = 1; j < LY.length; j++) if (LY[j].born < l.born) l = LY[j]; }
        l.n = Math.min(CAP, Math.floor(n * k)); var a = ln.w - 2 - l.n / k, top = 0; for (j = 0; j < l.n + 2; j++) { var v = ln.rd(ln.R, Math.min(ln.w - 2, a + j / k)); l.b[j] = Math.round(v * 32768) / 32768; if (Math.abs(v) > top) top = Math.abs(v); } if (top < .002) return null;
        // evened out, so that a note caught while it dies away holds one level
        var w = Math.max(16, Math.ceil(l.n / 64)), sum = 0; for (j = 0; j < 65; j++) { var c = j / 64 * l.n, z = 0, m = 0; for (var q = Math.max(0, Math.floor(c - w * 2)); q < Math.min(l.n, c + w * 2); q++) { z += l.b[q] * l.b[q]; m++; } l.gn[j] = Math.sqrt(z / Math.max(1, m)); } sum = l.gn[52] + 1e-6; for (j = 0; j < 65; j++) l.gn[j] = Math.min(3, Math.max(.33, sum / (l.gn[j] + 1e-6))); l.gn[65] = l.gn[64];
        l.pk = []; for (j = 0; j < 32; j++) { m = 0; for (q = Math.floor(j * l.n / 32); q < (j + 1) * l.n / 32; q += 3) m = Math.max(m, Math.abs(l.b[q])); l.pk.push(+Math.min(1, m).toFixed(2)); }
        l.len = Math.max(180, Math.min(Math.round(R * .2), Math.floor(l.n / 3))); l.p[1] = Math.max(0, l.n - 2 * l.len - 2); l.p[0] = l.p[1]; l.i = l.len; l.on = true; l.lvl = 0; l.rel = l.kill = false; l.life = 1; l.lp = l.l2 = 0; l.born = ++born; return l;
      }
      function active() { return LY.filter(function (l) { return l.on && !l.kill; }).sort(function (a, b) { return a.born - b.born; }); }
      function press() {
        downAt = now; peak = 0; other = active().length; fresh = capture(); var g = P0.mode > .5, a = active(), lim = g ? Math.round(P0.limit) : ML; if (fresh) { while (a.length > lim) a.shift().kill = true; }
        a.forEach(function (l) { if (l !== fresh) l.rel = !g; });
      }
      function release() { var quick = now - downAt < .22 * sr; if (quick && other) { if (fresh) fresh.kill = true; var a = active(); if (peak > 1) a.forEach(function (l) { l.kill = true; }); else if (a.length) a[a.length - 1].kill = true; } LY.forEach(function (l) { if (l.on) l.rel = true; }); fresh = null; }
      return {
        message: function (m) { if (m.do === "full") md = m.up ? 0 : 1; else if (m.do === "half") md = m.up ? 0 : .45; else if (m.do === "depth") md = Math.max(0, Math.min(1, +m.v || 0)); else if (m.do === "stop") { md = 0; LY.forEach(function (l) { l.kill = true; }); } },
        process: function (I, O, P, N) {
          P0 = P; depth = Math.max(P.depth, md); var z = depth < .15 ? 0 : depth < .7 ? 1 : 2; if (z && !zone) press(); if (z > peak) peak = z; if (!z && zone) release(); zone = z;
          var up = 1 / Math.max(.004 * sr, (P.rise < .01 ? .004 : .02 + 3 * P.rise * P.rise) * sr), tl = tail(P.tail), dn = tl === Infinity ? 1 : Math.pow(.001, 1 / (tl * sr)), lf = P.sustain > .985 ? 1 : Math.pow(.001, 1 / (life(P.sustain) * sr)), kd = Math.pow(.001, 1 / (.05 * sr)), st = R / sr, bl = P.blend * 2, d1 = P.dry > .5 ? 0 : 1; if (dg < 0) dg = d1;
          // half down: quieter and muffled. While a tail rings on by itself it keeps the sound it had
          var hv = zone === 1 ? .5 : 1, hc = zone === 1 ? .11 : 1; if (!zone) { hv = vol || 1; hc = mu || 1; } if (!vol) { vol = hv; mu = hc; }
          for (var s = 0; s < N; s++, now++) {
            var xl = I.L[s], xr = I.R[s], x = (xl + xr) * .5, f = aa[1].set(11500, 1.3).run(aa[0].set(11500, .54).run(x)), y = 0; ln.put(x, f); since++; if (at.run(x)) since = 0;
            for (var j = 0; j < LY.length; j++) { var l = LY[j]; if (!l.on) continue; if (l.i >= l.len) next(l); var t = (l.i + .5) / l.len, g1 = .5 - .5 * Math.cos(Math.PI * Math.min(1, t)), p0 = l.p[0] + l.i, p1 = l.p[1] + l.i, v = rd(l, p0) * lev(l, p0) * (1 - g1) + rd(l, p1) * lev(l, p1) * g1; l.i += st;
              if (l.kill) l.lvl *= kd; else if (l.rel) l.lvl *= dn; else if (l.lvl < 1) l.lvl = Math.min(1, l.lvl + up); if (!l.rel || tl === Infinity) l.life *= lf; if (l.lvl * l.life < .0006 && (l.rel || l.kill || l.life < .0006)) { l.on = false; continue; }
              // fading like a string: the top goes first
              if (lf < 1) { var k = Math.min(1, .03 + .97 * l.life); l.lp += (v - l.lp) * k; l.l2 += (l.lp - l.l2) * k; v = l.l2; } y += v * l.lvl * l.life; }
            vol += (hv - vol) * .0012; mu += (hc - mu) * .0012; m1 += (y - m1) * mu; m2 += (m1 - m2) * mu; mix += (bl - mix) * .003; dg += (d1 - dg) * .003; var w = m2 * vol * mix; O.L[s] = xl * dg + w; O.R[s] = xr * dg + w;
          }
          if ((pcount -= N) <= 0) { pcount = sr / 18; env.post({ depth: depth, zone: zone, layers: active().map(function (l) { return { lvl: +(l.lvl * l.life).toFixed(3), held: !l.rel, secs: +(l.n / R).toFixed(3), env: l.pk, at: +(Math.min(l.n, l.p[1] + l.i) / l.n).toFixed(2), len: +(l.len * 2 / l.n).toFixed(2) }; }) }); }
        }
      };
    } });
  function life(v) { return 1.5 * Math.pow(30, v); }
  function pc(v) { return Math.round(v * 100) + "%"; }
  if (typeof module === "object" && module.exports) module.exports = F;
})();
