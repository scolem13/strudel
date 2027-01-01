// mods-stretch.js: Time Bender and Grain Delay (format: MODULES.md; what they are based on, control by control: based-on/time-bender.md, grain-delay.md)
//   timebend    tape speed, time and pitch, each by itself, on what you play or on a short loop. Messages:
//               { do: "hold" } then { do: "hold", up: true }   the loop switch (Latch: a press starts and stops; Momentary: held down = recording)
//               { do: "on" } then { do: "on", up: true }       the effect switch; held 350 ms or more it lets the tape drift; it also ends a loop
//               { do: "onoff" | "drift" | "stop" }             the same without an "up" (Patch Grid)     { lat: samples }
//               posts { state: "live" | "rec" | "play" | "dub", on, drift, lag (s), len (s), pos 0..1, env: [96 peaks] }
//   graindelay  a delay read in grains, eight modes. { do: "freeze" } then { do: "freeze", up: true }; { do: "freezeonoff" }
//               posts { frozen, lvl, grains: [[seconds back, length s, speed, pan]] , env: [96 peaks of the last 5 s] }
(function () {
  "use strict";
  var F = globalThis.FxCore; if (!F && typeof require === "function") F = require("./core.js");
  var D = globalThis.FxDsp; if (!D && typeof require === "function") D = require("./dsp.js");
  var HP = Math.PI / 2, IN = [{ id: "L", name: "Left" }, { id: "R", name: "Right", normal: "L" }], OUT = [{ id: "L", name: "Left" }, { id: "R", name: "Right" }];
  function pct(v) { return Math.round(v * 100) + "%"; }
  function ratio(s) { return Math.pow(2, s / 12); }
  function semis(v) { var r = Math.round(v * 10) / 10; return (r > 0 ? "+" : "") + r + " semitones"; }

  // ---------------------------------------------------------------- Time Bender
  var STEPS = [-24, -22, -19, -17, -15, -14, -12, -10, -7, -5, -3, -2, 0, 2, 3, 5, 7, 10, 12, 14, 15, 17, 19, 22, 24], MAXS = 4.8;
  function snap(list, v) { var b = list[0]; for (var i = 1; i < list.length; i++) if (Math.abs(list[i] - v) < Math.abs(b - v)) b = list[i]; return b; }
  F.define({ id: "timebend", name: "Time Bender", group: "pedal", about: "Bends tape speed, time and pitch, each on its own, on what you play now or on a short loop.", ins: IN, outs: OUT, buttons: ["hold", "onoff", "drift"],
    params: [
      { id: "speed", name: "Speed", min: -1, max: 1, def: 1, fmt: function (v) { return Math.abs(v) < .02 ? "Stopped" : pct(v); } },
      { id: "time", name: "Time", min: .25, max: 4, def: 1, curve: "log", fmt: function (v) { return Math.abs(v - 1) < .02 ? "As played" : v < 1 ? "Stretch 1:" + (1 / v).toFixed(1) : "Squeeze " + v.toFixed(1) + ":1"; } },
      { id: "pitch", name: "Pitch", min: -24, max: 24, def: 0, step: 1, fmt: semis },
      { id: "rand", name: "Random" }, { id: "blend", name: "Blend", def: 1 },
      { id: "hold", name: "Hold does", opts: ["Overdub", "Replace", "Next"], def: 1 }, { id: "dir", name: "Loop goes", opts: ["Forward", "Back and forth", "Backward"] },
      { id: "holdsw", name: "Hold switch", opts: ["Latch", "Momentary"] }, { id: "onsw", name: "Effect switch", opts: ["Latch", "Momentary"] },
      { id: "steps", name: "Pitch steps", opts: ["Chosen intervals", "Every semitone"] }, { id: "glide", name: "Pitch glide", max: 2, fmt: function (v) { return v < .01 ? "Off" : v.toFixed(2) + " s per octave"; } },
      { id: "decay", name: "Old layers lose", max: 32, fmt: function (v) { return v < .1 ? "Nothing" : v > 31.6 ? "Everything" : v.toFixed(1) + " dB"; } },
      { id: "morph", name: "Morph from plain", def: 1 }, { id: "dry", name: "Dry sound", opts: ["On", "Off"] }],
    create: function (sr, env) {
      var ln = new D.Line(sr, 10), MAX = Math.round(MAXS * sr), bl = new Float32Array(MAX), br = new Float32Array(MAX), at = new D.Attack(sr), rnd = D.Rnd(71), X = Math.round(.008 * sr);
      var WIN = .05, W = Math.round(sr * WIN), S = Math.round(sr * .012) + 4;
      // a voice reads one source: 0 the tape as it runs, 1 the loop, 2 the last finished buffer (Next). A change of source fades from one voice to the other
      function Voice() {
        var v = { src: 0, base: 0, n: 1, alt: false }, self = v;
        function q(p) { var n = self.n; if (self.alt) { p -= Math.floor(p / (2 * n)) * 2 * n; return p >= n ? 2 * n - p - .001 : p; } return p - Math.floor(p / n) * n; }
        function rd(b, big, p) {
          if (self.src === 0) { var top = ln.w - 2; return ln.rd(big, p > top ? top : p); }
          var u = q(p), n = self.n; if (self.src === 1) { var i = Math.floor(u), f = u - i, a = b[i], c = b[i + 1 >= n ? (self.alt ? i : 0) : i + 1]; return a + (c - a) * f; }
          var y = ln.rd(big, self.base + u); if (!self.alt && u > n - X && n > 2 * X) { var g = (u - n + X) / X; y += (ln.rd(big, self.base + u - n) - y) * g; } return y;
        }
        v.q = q; v.st = new D.Stretch(sr, function (p) { return rd(bl, ln.L, p); }, function (p) { return rd(br, ln.R, p); }, WIN); v.fresh = true;
        // tape speed alone (adv = rat) needs no splice: the next piece goes on exactly where the tape is
        v.run = function (adv, rat) { var t = v.st, H = t.H; if (v.fresh) { v.fresh = false; t.p[1] = t.pos - H * rat; } if (t.i >= H && Math.abs(adv - rat) < 1e-6) { var old = t.p[1] + H * rat; if (v.src || Math.abs(old - t.pos) < 2) { t.p[0] = old; t.p[1] = t.pos; t.i = 0; } } return t.run(adv, rat); };
        return v;
      }
      var A = Voice(), Z = Voice(), fade = 1, on = true, was = true, en = 1, hs = "live", mode = 1, n = 0, r0 = 0, swap = 0, cur = 0, first = true;
      var sp = 1, ramp = false, tm = 1, pt = null, neu = 1, seg = .5 * sr, su = 0, hits = [0, 0], drift = false, dg = 1, onDown = -1, justOn = false, lat = 0, dub = 0, adv = 1;
      var rs = 0, reps = 0, segl = 0, anchor = 0, jumped = false, pm = 1, sm = 1, hx = [0, 0], hy = [0, 0], cv = 0, cw = 0, PK = new Float32Array(160), pkw = -1, pc = 0, BIN = Math.round(.03 * sr), lenv = [], dirty = false, momentary = false;
      function take(src, pos, base, alt) { var o = Z; Z = A; A = o; A.src = src; A.base = base || 0; A.n = Math.max(1, n); A.alt = alt; A.st.seek(pos); A.fresh = true; fade = 0; }
      function live() { hs = "live"; take(0, ln.w - S); su = 0; jumped = false; reps = 0; }
      function copy(from) { for (var i = 0; i < n; i++) { bl[i] = ln.L[(from + i) & ln.M]; br[i] = ln.R[(from + i) & ln.M]; }
        // the last 8 ms lead into the first note: they fade to what came just before it
        var x = Math.min(X, n >> 2); for (i = 0; i < x; i++) { var k = n - x + i, g = (i + 1) / x, m = (from - x + i) & ln.M; bl[k] += (ln.L[m] - bl[k]) * g; br[k] += (ln.R[m] - br[k]) * g; } dirty = true; }
      var back = false, alt = false;
      function begin() { return back ? n - 1 : 0; }
      function finish() { n = Math.max(64, Math.min(ln.w - r0, mode === 2 ? MAX >> 1 : MAX)); hs = "play"; jumped = false; reps = 0; cur = begin(); if (mode === 2) { swap = ln.w + n; take(2, cur, ln.w - n, alt); } else { copy(ln.w - n); take(1, cur, 0, alt); } }
      function down() { if (hs === "live") { was = on; on = true; hs = "rec"; r0 = ln.w; } else if (hs === "rec") finish(); else if (hs === "play") { if (mode === 0) hs = "dub"; else { take(0, ln.w - S); hs = "rec"; r0 = ln.w; } } else hs = "play"; }
      function engage() { on = true; ramp = true; sp = 1; take(0, ln.w - S); su = 0; }
      return {
        message: function (m) {
          if (m.lat != null) lat = +m.lat || 0;
          if (m.do === "hold") { if (!m.up) { if (!momentary || hs !== "rec") down(); } else if (momentary) { if (hs === "rec") finish(); else if (hs === "dub") hs = "play"; } }
          else if (m.do === "on") {
            if (!m.up) { if (hs !== "live") { live(); on = was; onDown = -1; return; } onDown = ln.w; if (ons) { on = true; drift = true; take(0, ln.w - S); } else if (!on) { engage(); justOn = true; } else justOn = false; }
            else if (onDown >= 0) { onDown = -1; if (ons) { on = false; drift = false; } else if (drift) { drift = false; take(0, ln.w - S); su = 0; } else if (!justOn) on = false; }
          }
          else if (m.do === "onoff") { if (hs !== "live") { live(); on = was; } else if (on) on = false; else engage(); }
          else if (m.do === "drift") { drift = !drift; if (!drift) take(0, ln.w - S); }
          else if (m.do === "stop" && hs !== "live") { live(); on = was; }
        },
        process: function (I, O, P, N, T) {
          var e = P.morph, tS = 1 + (P.speed - 1) * e, tT = Math.pow(P.time, e), tP = (P.steps > .5 ? Math.round(P.pitch) : snap(STEPS, P.pitch)) * e, a = P.rand * e, md = Math.round(P.hold), dr = Math.round(P.dir), wb = Math.sin(P.blend * HP), db = P.dry > .5 ? 0 : Math.cos(P.blend * HP), wetOnly = P.dry > .5 ? 0 : 1;
          momentary = P.holdsw > .5; ons = P.onsw > .5; if (pt === null) { pt = tP; tm = tT; }
          if (alt !== (dr === 1) || back !== (dr === 2)) { alt = dr === 1; if (hs === "play" || hs === "dub") { var u = A.q(A.st.pos); take(A.src, u, A.base, alt); cur = u; } back = dr === 2; }
          // changing what Hold does while a loop plays: the loop carries over
          if (md !== mode) { if (hs === "play" || hs === "dub") { if (mode === 2) { copy(A.base); take(1, A.st.pos, 0, alt); hs = "play"; } else if (md === 2) { if (n > MAX >> 1) n >>= 1; hs = "play"; swap = ln.w + n; cur = begin(); take(2, cur, ln.w - n, alt); } } else if (hs === "rec" && md === 2 && ln.w - r0 > MAX >> 1) r0 = ln.w - (MAX >> 1); mode = md; }
          var kd = P.decay > 31.6 ? 0 : Math.pow(10, -P.decay / 20);
          if (onDown >= 0 && !ons && !drift && ln.w - onDown > .35 * sr) drift = true;
          for (var s = 0; s < N; s++) {
            var x = I.L[s], y = I.R[s], hit = at.run(x + y); ln.put(x, y); var pb = Math.floor(ln.w / BIN); if (pb !== pkw) { pkw = pb; PK[pb % 160] = 0; } var ax = Math.max(Math.abs(x), Math.abs(y)); if (ax > PK[pb % 160]) PK[pb % 160] = ax;
            if (ramp) { var dS = tS - sp, st = 1 / (.45 * sr); if (Math.abs(dS) <= st) { sp = tS; ramp = false; } else sp += dS > 0 ? st : -st; } else sp += (tS - sp) * (20 / sr);
            tm += (tT - tm) * (20 / sr); if (P.glide > .01) { var g = 12 / (P.glide * sr); pt += Math.max(-g, Math.min(g, tP - pt)); } else pt += (tP - pt) * (150 / sr); if (Math.abs(pt - tP) < .002) pt = tP;
            var r = ratio(pt), v, w = ln.w, q; if (Math.abs(sp) < .004 && Math.abs(tS) < .02) sp = 0;
            if (hs === "rec" && w - r0 >= (mode === 2 ? MAX >> 1 : MAX)) finish();
            var looping = hs === "play" || hs === "dub", rat, minL = S;
            if (!looping) {
              v = sp * sm; adv = v * Math.min(1, tm); rat = v * r * pm; minL = S + W * Math.max(0, rat - 1); var lag = w - A.st.pos;
              if (!drift) {
                dg += (1 - dg) * .01;
                if (jumped) { if (lag < minL) A.st.pos = w - minL; }
                else if (sp > .02) { if (lag < minL) A.st.pos = w - minL; else if (lag > minL + .35 * sr || hit && lag > minL + .06 * sr) A.st.pos = w - minL; }
                else if (sp < -.02) { if (hit) { q = w - hits[1]; hits[0] = hits[1]; hits[1] = w; if (q > .1 * sr && q < 2 * sr) seg = Math.max(.2 * sr, Math.min(sr, q)); } if (++su >= seg) { su = 0; A.st.pos = w - S; } }
              } else { if (lag < minL) A.st.pos = w - minL; dg += ((lag > MAX ? 0 : 1) - dg) * .002; if (lag > MAX) { adv = 0; rat = 0; } }
            } else {
              dg += (1 - dg) * .01; v = sp * r * (back ? -1 : 1); rat = v * sm * pm; adv = v * tm;
              if (A.src === 2 && w >= swap) { swap = w + n; cur = v < 0 ? n - 1 : 0; take(2, cur, w - n, alt); }
              if (!jumped) A.st.pos = cur; cur += adv; if (cur > 4 * n) { cur -= 2 * n; A.st.pos -= 2 * n; A.st.p[0] -= 2 * n; A.st.p[1] -= 2 * n; } else if (cur < -4 * n) { cur += 2 * n; A.st.pos += 2 * n; A.st.p[0] += 2 * n; A.st.p[1] += 2 * n; }
            }
            // Random: every so often a piece is stuttered (low), repeated (middle) or taken from somewhere else (high); then back on time
            if (a > .01) {
              if (--rs <= 0) {
                if (reps > 0) { reps--; A.st.pos = anchor; rs = segl; }
                else if (rnd() < .12 + .85 * a) {
                  jumped = true; pm = sm = 1; if (a < .4) { segl = sr * (.03 + .06 * rnd()); reps = 2 + Math.floor(rnd() * 3); anchor = A.st.pos - segl; } else if (a < .75) { segl = sr * (.1 + .16 * rnd()); reps = 1 + Math.floor(rnd() * 2); anchor = A.st.pos - segl; } else { segl = sr * (.05 + .1 * rnd()); reps = 0; anchor = looping ? rnd() * n : w - minL - rnd() * 1.2 * sr; }
                  A.st.pos = anchor; rs = segl; if (Math.abs(pt) > .1 && rnd() < a) pm = [1, 1 / r, 1 / (r * r)][Math.floor(rnd() * 3)]; if (Math.abs(sp) > .05 && Math.abs(sp) < .97 && rnd() < a) sm = (sp + (1 - sp) * rnd()) / sp; if (Math.abs(sm) > 4) sm = 1;
                } else { if (jumped) { jumped = false; pm = sm = 1; A.st.pos = looping ? cur : w - S; } rs = sr * (.08 + .3 * rnd()) * (1.25 - a); }
              }
            } else if (jumped || pm !== 1) { jumped = false; pm = sm = 1; reps = 0; A.st.pos = looping ? cur : w - S; }
            var l = A.run(adv, rat), R = A.st.b;
            if (fade < 1) { fade += 1 / X; var o = Math.max(0, 1 - fade), z = Z.run(Z.src ? adv : 0, Z.src ? rat : Math.max(.2, Math.abs(rat)) * (rat < 0 ? -1 : 1) * (Z.st.pos < w - W * 2 ? 1 : .5)); l = l * (1 - o) + z * o; R = R * (1 - o) + Z.st.b * o; }
            // sound on sound: what is played goes onto the loop where the tape is now, at the speed it is moving
            dub += ((hs === "dub" ? 1 : 0) - dub) * .01;
            if (dub > .001 && A.src === 1 && looping) { var h1 = A.st.pos - lat * adv, h0 = h1 - adv, lo = Math.min(h0, h1), hi = Math.max(h0, h1); for (var k = Math.ceil(lo); k < hi; k++) { var c = Math.floor(A.q(k + (adv < 0 ? .0005 : .0005))), f = Math.abs((k - h0) / adv), xl = ln.L[(w - 2) & ln.M], xr = ln.R[(w - 2) & ln.M], keep = 1 - (1 - kd) * dub; if (c < 0 || c >= n) continue; bl[c] = soft(bl[c] * keep + (xl + (x - xl) * f) * dub); br[c] = soft(br[c] * keep + (xr + (y - xr) * f) * dub); } dirty = true; }
            // plain settings: the sound itself, with no delay
            var plain = !looping && !drift && !jumped && Math.abs(sp - 1) < .003 && tm > .99 && Math.abs(pt) < .01; neu += ((plain ? 1 : 0) - neu) * .004; l = l * (1 - neu) + x * neu; R = R * (1 - neu) + y * neu;
            // a stopped tape leaves a standing level: taken out below 15 Hz
            hy[0] = l - hx[0] + hy[0] * .998; hx[0] = l; hy[1] = R - hx[1] + hy[1] * .998; hx[1] = R; var wl = plain && neu > .999 ? l : hy[0], wr = plain && neu > .999 ? R : hy[1];
            en += ((on ? 1 : 0) - en) * .006; cv += (wb - cv) * .003; cw += (db - cw) * .003; var d = cw * en + (1 - en) * wetOnly; O.L[s] = x * d + wl * cv * dg * en; O.R[s] = y * d + wr * cv * dg * en;
          }
          if ((pc -= N) <= 0) {
            pc = sr / 18; var E = [], i, j; if (looping) { if (A.src === 2) { for (i = 0; i < 96; i++) { var m = 0; for (j = 0; j < n / 96; j += 24) m = Math.max(m, Math.abs(ln.L[(A.base + Math.floor(i * n / 96 + j)) & ln.M])); E.push(+m.toFixed(2)); } } else { if (dirty) { lenv = []; for (i = 0; i < 96; i++) { m = 0; for (j = 0; j < n / 96; j += 16) m = Math.max(m, Math.abs(bl[Math.floor(i * n / 96 + j)])); lenv.push(+m.toFixed(2)); } dirty = false; } E = lenv; } }
            else for (i = 159; i >= 0; i--) E.push(+PK[(pkw - i + 1600000) % 160].toFixed(2));
            env.post({ state: hs, on: on, drift: drift, lag: (ln.w - A.st.pos) / sr, len: hs === "rec" ? (ln.w - r0) / sr : n / sr, pos: looping ? A.q(A.st.pos) / n : 0, env: E, next: mode === 2 });
          }
        }
      };
      function soft(v) { var q = v < 0 ? -v : v; return q < .9 ? v : (v < 0 ? -1 : 1) * (.9 + .3 * Math.tanh((q - .9) / .3)); }
      var ons;
    } });

  // ---------------------------------------------------------------- Grain Delay
  var MODES = ["Delay: density", "Delay: time stretch", "Delay: reverse", "Delay: pitch jumps", "Delay: random", "Pitch: detune", "Pitch: sweep", "Pitch: density"];
  var FBM = ["Through the grains", "Through the grains, side to side", "After the grains", "After the grains, side to side", "Repeat each grain", "Repeat, 1 in 2", "Repeat, 3 in 8", "Repeat, 1 in 4", "Repeat, 1 in 8", "Chance of a repeat", "What suits the mode"], CH = [0, 0, 0, 0, 1, .5, .375, .25, .125];
  var QN = ["Free", "Semitones", "Octave up", "Octave down", "Fifths and octaves", "Intervals", "Intervals and inversions"], INT = [0, 3, 4, 5, 7, 10, 12];
  var NOTE = [["Off", 0], ["2 bars", 8], ["1 bar", 4], ["1/2", 2], ["Dotted 1/4", 1.5], ["1/4", 1], ["1/4 triplet", 2 / 3], ["Dotted 1/8", .75], ["1/8", .5], ["1/8 triplet", 1 / 3], ["1/16", .25], ["1/16 triplet", 1 / 6], ["1/32", .125], ["1/64", .0625]], LNOTE = [["Off", 0], ["8 bars", 32], ["4 bars", 16], ["2 bars", 8], ["1 bar", 4], ["1/2", 2], ["1/4", 1]];
  function names(x) { return x.map(function (q) { return q[0]; }); }
  function qset(q) { return q === 1 ? null : q === 2 ? [0, 12] : q === 3 ? [-12, 0] : q === 4 ? [-12, -5, 0, 7, 12] : q === 5 ? [-12, -10, -7, -5, -4, -3, 0, 3, 4, 5, 7, 10, 12] : [-12, -9, -8, -7, -5, -2, 0, 3, 4, 5, 7, 10, 12]; }
  F.define({ id: "graindelay", name: "Grain Delay", group: "pedal", about: "A delay that is read back in small slices, each with its own place, direction and pitch.", ins: IN, outs: OUT, buttons: ["freezeonoff"],
    params: [
      { id: "mode", name: "Mode", opts: MODES, ui: "select" }, { id: "blend", name: "Blend", def: .5 },
      { id: "chop", name: "Chop / Freeze", def: .25, fmt: function (v) { return v <= .5 ? "Grain " + Math.round(size(v) * 1000) + " ms" : v > .995 ? "Always frozen" : "Freeze under " + Math.round(20 * Math.log10(thr(v))) + " dB"; } },
      { id: "delay", name: "Delay", max: 2.5, def: .4, fmt: function (v) { return v < 1 ? Math.round(v * 1000) + " ms" : v.toFixed(2) + " s"; } }, { id: "pitch", name: "Pitch", min: -12, max: 12, def: 0, fmt: semis },
      { id: "param", name: "Amount", def: .5 }, { id: "fdbk", name: "Feedback", def: 0 },
      { id: "fbmode", name: "Feedback goes", opts: FBM, def: 10 }, { id: "tone", name: "Feedback tone", min: 300, max: 18000, def: 12000, curve: "log", unit: "Hz" },
      { id: "spread", name: "Random stereo", def: 0 }, { id: "pan", name: "Place, left to right", min: -1, max: 1, def: 0, fmt: function (v) { return Math.abs(v) < .02 ? "Middle" : pct(Math.abs(v)) + (v < 0 ? " left" : " right"); } },
      { id: "quant", name: "Pitch steps", opts: QN }, { id: "fztype", name: "Freeze holds", opts: ["The delay's memory", "The delay's output"] }, { id: "expert", name: "Combine modes", opts: ["Off", "On"] },
      { id: "ddiv", name: "Delay note value", opts: names(NOTE) }, { id: "cdiv", name: "Grain note value", opts: names(NOTE) }, { id: "ndiv", name: "Density note value", opts: names(NOTE) }, { id: "ldiv", name: "Sweep note value", opts: names(LNOTE) },
      { id: "on", name: "Effect", opts: ["Off", "On"], def: 1 }, { id: "trails", name: "Echoes ring on when off", opts: ["No", "Yes"] }, { id: "dry", name: "Dry sound", opts: ["On", "Off"] }],
    create: function (sr, env) {
      var ln = new D.Line(sr, 10), po = new D.Line(sr, 3), rnd = D.Rnd(37), G = [], i, next = 0, w2 = [0, 0, 0, 0], frz = false, fz = false, latch = false, lev = new D.Follow(sr, .002, .06), dl = null, lfo = 0, scan = 0, fa = 0, fb = 0, en = 1, dcl = -1, wcl = 0, wg = 1, pc = 0, dots = [], seen = 0, was = -1;
      for (i = 0; i < 64; i++) G.push({ on: false, p: 0, k: 1, len: 1, i: 0, gl: 0, gr: 0, e: 1 });
      // every parameter the modes share. A mode sets two; unless modes are combined, the others go back to these
      var REST = { dens: -1, rate: 1, fwd: 1, jump: 0, drand: 0, det: 0, lrate: 0, pset: 0 }, E = Object.assign({}, REST), live = { p: 0, k: 1, len: 1, pan: .5, g: 1, rel: 0 }, rep = Object.assign({}, live), last = Object.assign({}, live), count = 0, PK = new Float32Array(160), pkw = -1, BIN = Math.round(sr / 32), ph = 0, tapD = 0;
      function put(o, d) { d.p = o.p; d.k = o.k; d.len = o.len; d.pan = o.pan; d.g = o.g; }
      function det(a) { return (rnd() * 2 - 1) * a; }
      // Delay: pitch jumps, in semitones, by the pitch-step setting (the manual's table)
      function jump(q, p, a) {
        if (q === 2) return rnd() < a ? 12 : 0; if (q === 3) return rnd() < a ? -12 : 0;
        if (q === 4) { var L = [0, -5, 7, -7, 12, -12]; return L[Math.floor(rnd() * (1 + Math.round(a * 5)))]; }
        var c = Math.floor(rnd() * 3), b = c === 0 ? 0 : c === 1 ? p : q === 1 || q === 6 ? (p ? p - 12 : 0) : -p;
        if (a < .35) return b + det(a); if (q >= 5) return b + INT[Math.floor(rnd() * (2 + (a - .35) * 8))] * (rnd() < .5 ? 1 : -1); return b + Math.round(det(1) * (a - .3) * 17);
      }
      function cloud(q, p, a) { if (q === 0) return p + det(a * a * 12); var y = p + det(Math.min(a, .5) * .5), L = p > .5 ? [12, 7, 0, -12, 19 - p] : p < -.5 ? [-12, -5, 0, 12] : [12, -12, 7, -5]; if (a > .5 && rnd() < (a - .5) * 1.7) y += L[Math.floor(rnd() * (1 + (a - .5) * 2 * (L.length - 1)))]; return Math.max(-24, Math.min(24, y)); }
      function spawn(P, n, hop, g, edge, q, pit, md) {
        var o = live, a, s = 0; if (E.jump > 0 || md === 3) s = jump(q, pit, E.jump); else if (E.det > 0 || md === 5) s = cloud(q, pit, E.det); else s = pit; if (E.lrate > 0) s = pit * lfo;
        var back = rnd() >= E.fwd, k = ratio(s), d = dl * (1 - E.drand * rnd()), L; if (Math.abs(E.rate - 1) > .01 || md === 1) d = Math.max(0, scan);
        if (back) { d = Math.max(d, n * k); L = d - n * k; o.p = ln.w - L - 2; o.k = -k; } else { d = Math.max(d, frz ? n * k : n * (k - 1)); o.p = ln.w - d - 2; o.k = k; }
        o.len = n; o.pan = Math.max(0, Math.min(1, .5 + P.pan * .5 + det(.5) * P.spread)); o.g = g;
        // the feedback modes that repeat grains instead of feeding sound back
        var f = Math.round(P.fbmode), u = o, R = Math.round(P.fdbk * 8); if (f >= 4 && f <= 9 && P.fdbk > .01) { if (f === 9) { if (rnd() < P.fdbk) u = last; } else if (R > 1) { if (count <= 0) { put(o, rep); count = R; } count--; if (count === R - 1 && f === 4 || rnd() < CH[f]) u = rep; } } put(u, last);
        for (var j = 0; j < 64; j++) { var z = G[j]; if (z.on) continue; z.on = true; z.p = u.p; z.k = u.k; z.len = Math.max(32, Math.round(u.len)); z.i = 0; z.gl = u.g * Math.min(1, 2 * (1 - u.pan)); z.gr = u.g * Math.min(1, 2 * u.pan); z.e = Math.max(8, Math.min(z.len / 2, edge)); break; }
        if (dots.length < 14) dots.push([+((ln.w - u.p) / sr).toFixed(3), +(u.len / sr).toFixed(3), +u.k.toFixed(2), +u.pan.toFixed(2)]);
      }
      return {
        message: function (m) { if (m.do === "freeze") { fz = !m.up; } else if (m.do === "freezeonoff") latch = !latch; else if (m.do === "stop") { fz = false; latch = false; } },
        process: function (I, O, P, N, T) {
          var md = Math.round(P.mode), q = Math.round(P.quant), a = P.param, b = 60 / T.bpm * sr, X = P.expert > .5, on = P.on > .5, tr = P.trails > .5; if (!X || was < 0) { for (var kk in REST) E[kk] = REST[kk]; E.pset = 0; }
          was = md; if (md === 0 || md === 7) E.dens = a; else if (md === 1) E.rate = .25 * Math.pow(16, a); else if (md === 2) E.fwd = a; else if (md === 3) E.jump = a; else if (md === 4) E.drand = a; else if (md === 5) E.det = a; else E.lrate = .05 * Math.pow(160, a); if (md >= 5) E.pset = 1;
          var pit = E.pset || X ? (q === 0 ? P.pitch : q === 1 ? Math.round(P.pitch) : snap(qset(q), P.pitch)) : 0, over = P.chop > .5, dv = NOTE[Math.round(P.ddiv)][1] * b, dt = dv ? Math.min(2.5 * sr, dv) : md >= 5 && !X ? 0 : P.delay * sr; if (dl === null) dl = dt;
          var hz = LNOTE[Math.round(P.ldiv)][1] ? sr / (LNOTE[Math.round(P.ldiv)][1] * b) : E.lrate, cd = NOTE[Math.round(P.cdiv)][1] * b, nd = NOTE[Math.round(P.ndiv)][1] * b, th = thr(P.chop), fm = Math.round(P.fbmode), c = 1 - Math.exp(-2 * Math.PI * P.tone / sr), v1 = P.fztype > .5; if (fm === 10) fm = md === 0 ? 2 : 0;
          var dg = P.dry > .5 ? 0 : Math.min(1, 2 * (1 - P.blend)), wt = Math.min(1, 2 * P.blend), one = P.dry > .5 ? 0 : 1, fbk = P.fdbk * (md >= 5 ? .9 : .97); if (dcl < 0) dcl = dg;
          for (var s = 0; s < N; s++) {
            var x = I.L[s], y = I.R[s], lv = lev.run(Math.max(Math.abs(x), Math.abs(y))), want = fz || latch || over && (P.chop > .995 || lv < (frz ? th : th * .7)) && on;
            if (want !== frz) { frz = want; if (!frz) seen = 0; next = Math.min(next, 64); if (frz && !v1) for (i = 1; i <= 96; i++) { var m = (ln.w - i) & ln.M; ln.L[m] *= i / 97; ln.R[m] *= i / 97; } }
            var keep = fm < 2 ? 1 : 0, feed = v1 && frz ? 1 : fbk * keep, u = fa, v = fb; if (fm === 1) { u = fb; v = fa; } var ig = Math.min(1, ++seen / 96) * (on || !tr ? 1 : 0);
            if (!frz) ln.put(x * ig + Math.tanh(u * feed), y * ig + Math.tanh(v * feed)); else if (v1) ln.put(Math.tanh(w2[0]), Math.tanh(w2[1]));
            dl += (dt - dl) * (v1 ? 8 : 40) / sr; if (Math.abs(dl - dt) < 1) dl = dt; ph = ln.w;
            // the time stretch walks through the memory at its own rate; the sweep climbs from no change to the pitch set
            if (Math.abs(E.rate - 1) > .01 || md === 1) { var span = Math.max(.01 * sr, dl); scan += (frz && !v1 ? 0 : 1) - E.rate; if (scan >= span) scan -= span; else if (scan < 0) scan += span; } else scan = 0; lfo += hz / sr; if (lfo >= 1) lfo -= 1;
            if (--next <= 0) {
              var n = cd ? Math.min(cd, 2.5 * sr) : over ? (frz && dl > .02 * sr ? dl : .5 * sr) : size(P.chop) * sr, hop = n / 2, g = 1, edge = n / 2, still = frz && !v1;
              if (E.det > 0 || md === 5) { var vv = 2 + E.det * 8; hop = n / vv; g = Math.sqrt(2 / vv); }
              if (E.dens >= 0) { var io = nd || sr * Math.pow(.01, E.dens); if (md === 7 || X && md >= 5) { hop = Math.max(io, n / 8); g = Math.min(1, Math.sqrt(2 * hop / n)); } else hop = Math.max(io, n / 2); }
              if (still && E.det <= 0 && !(E.dens >= 0 && hop > n)) { edge = Math.min(n * .25, .008 * sr); hop = n - edge; g = 1; }   // one slice, end to end
              spawn(P, n, hop, g, edge, q, pit, md); next = Math.max(16, hop); if (md === 1 && !still && next > hop) next = hop;
            }
            var l = 0, r = 0; for (i = 0; i < 64; i++) { var z = G[i]; if (!z.on) continue; var e = Math.min(z.i + .5, z.len - z.i - .5) / z.e, h = e >= 1 ? 1 : Math.sin(e * HP); h *= h; var pp = Math.min(z.p, ln.w - 2); l += ln.rd(ln.L, pp) * h * z.gl; r += ln.rd(ln.R, pp) * h * z.gr; z.p += z.k; if (++z.i >= z.len) z.on = false; }
            w2[0] = l; w2[1] = r;
            if (fm === 2 || fm === 3) { var pd = Math.max(.06 * sr, dl), pl = po.rd(po.L, po.w - pd), pr = po.rd(po.R, po.w - pd); w2[2] += (pl - w2[2]) * c; w2[3] += (pr - w2[3]) * c; pl = l + Math.tanh((fm === 3 ? w2[3] : w2[2]) * fbk); pr = r + Math.tanh((fm === 3 ? w2[2] : w2[3]) * fbk); po.put(pl, pr); l = pl; r = pr; } else po.put(0, 0);
            fa += (l - fa) * c; fb += (r - fb) * c;
            en += ((on ? 1 : 0) - en) * .004; wg += ((on || tr ? 1 : 0) - wg) * .004; dcl += (dg - dcl) * .003; wcl += (wt - wcl) * .003; var d = dcl * en + one * (1 - en); O.L[s] = x * d + l * wcl * wg; O.R[s] = y * d + r * wcl * wg;
            var bn = Math.floor(ln.w / BIN); if (bn !== pkw) { pkw = bn; PK[bn % 160] = 0; } var ax = Math.max(Math.abs(ln.L[(ln.w - 1) & ln.M]), Math.abs(ln.R[(ln.w - 1) & ln.M])); if (ax > PK[bn % 160]) PK[bn % 160] = ax;
          }
          if ((pc -= N) <= 0) { pc = sr / 18; var ee = []; for (i = 159; i >= 0; i--) ee.push(+PK[(pkw - i + 1600000) % 160].toFixed(2)); env.post({ frozen: frz, grains: dots, env: ee, on: on }); dots = []; }
        }
      };
    } });
  // Chop: up to the middle, the grain from 8 ms to half a second; past it, the level under which the memory freezes
  function size(v) { return .008 * Math.pow(62.5, Math.min(1, v * 2)); }
  function thr(v) { return v <= .5 ? 0 : .003 * Math.pow(150, (v - .5) * 2); }
  if (typeof module === "object" && module.exports) module.exports = F;
})();
