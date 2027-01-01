// mods-texture.js: the Texture Pedal's modules (format: MODULES.md). All stereo, all usable alone in the Patch Grid.
//   microloop  Little Loops: short pieces of what was just played, looped and stacked at other pitches
//   cloud      Cloud: many short grains of the last seconds (after "cloud" in lessons/ambient-fx.js)
//   stutter    Stutter: pieces cut on the beat, repeated, shuffled, played at other speeds
//   echoes     Echo Pattern: up to six echoes in a rhythm ("taps" and "rise" of ambient-fx.js)
//   looper     Looper, 60 s. Messages { do: "tap" | "rec" | "play" | "dub" | "stop" | "clear" | "undo" | "reverse" | "half" }, { lat: samples }
//              posts { state: "empty" | "rec" | "play" | "dub" | "stop", len, pos (seconds), undo, rev, half }
//   reverb     Reverb: eight delay lines fed back through a Householder matrix
// The four effects share their controls: kind (the variation), div (note value, from the tempo), activity, repeats, tone, mix, dry.
// Times come from T.beat, so every effect falls on the page's beat. All sizes and curves are this site's choices, not measured from a pedal.
(function () {
  "use strict";
  var F = globalThis.FxCore; if (!F && typeof require === "function") F = require("./core.js");
  var DIV = [["1/16", .25], ["1/8 triplet", 1 / 3], ["1/8", .5], ["Dotted 1/8", .75], ["1/4", 1], ["1/2", 2], ["1 bar (4 beats)", 4]], HP = Math.PI / 2;
  var IN = [{ id: "L", name: "Left" }, { id: "R", name: "Right", normal: "L" }], OUT = [{ id: "L", name: "Left" }, { id: "R", name: "Right" }];
  function params(kinds, div, act, rep) {
    return [{ id: "kind", name: "Variation", opts: kinds }, { id: "div", name: "Time", opts: DIV.map(function (d) { return d[0]; }), def: div }, { id: "activity", name: "Activity", def: act }, { id: "repeats", name: "Repeats", def: rep },
      { id: "tone", name: "Tone", min: 300, max: 16000, def: 9000, curve: "log", unit: "Hz" }, { id: "mix", name: "Mix", def: .5 }, { id: "dry", name: "Dry sound", opts: ["On", "Off"] }];
  }
  // the parts (tape line, grains, clock, attack, mixer) are in dsp.js, shared with the other pedals
  var D_ = globalThis.FxDsp; if (!D_ && typeof require === "function") D_ = require("./dsp.js"); var Line = D_.Line, Grains = D_.Grains, Clock = D_.Clock, Attack = D_.Attack, Rnd = D_.Rnd, Mixer = D_.Mixer;
  function divOf(P) { return DIV[Math.max(0, Math.min(DIV.length - 1, Math.round(P.div)))][1]; }

  // ---- Little Loops
  F.define({ id: "microloop", name: "Little Loops", group: "texture", about: "Catches a short piece of what you just played, loops it, and stacks it with copies at other pitches.", ins: IN, outs: OUT,
    params: params(["Octaves", "Rhythm", "Slides", "Long overlap"], 4, .5, .6),
    create: function (sr) {
      var ln = new Line(sr), gr = new Grains(ln, 28), ck = new Clock(), mx = new Mixer(sr), at = new Attack(sr), rnd = Rnd(7), S = [], hit = -1e9, e = 0, step = 0, duck = 0, i;
      for (i = 0; i < 4; i++) S.push({ p: 0, lev: 0, n: 0 });
      var RAT = [1, 2, .5, 1.5, 1, 2, .75, 4], RH = [1, 0, 1, 1, 0, 1, 0, 1];
      return { process: function (I, O, P, n, T) {
        ck.block(T); mx.block(P); var k = Math.round(P.kind), dv = divOf(P), D = dv / ck.db, act = P.activity, keep = P.repeats >= .995 ? 1 : .25 + .72 * P.repeats, many = 1 + Math.round(act * 3), vary = 1 + Math.round(act * 7);
        while (D > ln.N / 4) D /= 2;
        for (var s = 0; s < n; s++) {
          var x = I.L[s], y = I.R[s]; ln.put(x, y); e += (Math.abs(x) + Math.abs(y) - e) * .0004; if (at.run(x + y)) hit = ln.w - 90;
          if (ck.tick(dv)) {
            step++;
            for (var j = 0; j < 4; j++) { S[j].lev *= keep; S[j].n++; if (j >= many) S[j].lev *= .6; if (S[j].lev < .03 || ln.w - S[j].p > ln.N - 3 * D) S[j].lev = 0; }
            // a new piece, in the place of the quietest: from the last attack if one came within the note value, else the last D samples
            if (e > .004) { var q = S[0]; for (j = 1; j < many; j++) if (S[j].lev < q.lev) q = S[j]; if (q.lev < .35 || step % 2 === 0) { q.p = ln.w - hit < D * 1.5 && ln.w - hit > D * .25 ? hit : ln.w - D; q.lev = 1; q.n = 0; } }
            for (j = 0; j < 4; j++) { var c = S[j]; if (!c.lev) continue; var r = RAT[(c.n + j * 2) % vary], pan = .5 + (j % 2 ? 1 : -1) * (.12 + .1 * j), v = c.lev * .5;
              if (k === 0) gr.add(c.p, r, r, D * 1.08, v, pan, .06);
              else if (k === 1) for (i = 0; i < 4; i++) { if (RH[(c.n * 4 + i + j * 3) % 8] || rnd() < act * .4) gr.add(c.p, i % 2 ? r : 1, i % 2 ? r : 1, D / 4 * .9, v * 1.1, pan, .08, Math.round(i * D / 4)); }
              else if (k === 2) { var up = (c.n + j) % 2, z = 1 + act; gr.add(c.p, up ? 1 : z, up ? z : 1, D * 1.08, v, pan, .1); }
              else gr.add(c.p, j === 3 && act > .7 ? 2 : j === 2 && act > .4 ? .5 : 1, j === 3 && act > .7 ? 2 : j === 2 && act > .4 ? .5 : 1, Math.min(D * 2, ln.N / 5), v * 1.2, pan, .5); }
          }
          gr.run(); mx.tone(gr.a, gr.b); mx.out(I, O, s);
        }
      } };
    } });

  // ---- Cloud
  F.define({ id: "cloud", name: "Cloud", group: "texture", about: "Breaks the last moments into dozens of tiny grains and scatters them, so notes melt into a haze.", ins: IN, outs: OUT,
    params: params(["Drift", "Octaves", "Held", "Backwards"], 4, .6, .4),
    create: function (sr) {
      var ln = new Line(sr), gr = new Grains(ln, 48), mx = new Mixer(sr), at = new Attack(sr), rnd = Rnd(11), next = 0, held = -1, since = 1e9, lev = 0, fa = 0, fb = 0, ha = 0, hb = 0, hc = 1 - Math.exp(-2 * Math.PI * 70 / sr);
      return { process: function (I, O, P, n, T) {
        mx.block(P); var k = Math.round(P.kind), D = Math.min(ln.N / 3, divOf(P) * 60 / T.bpm * sr), dens = 6 + 74 * P.activity * P.activity, fbk = k === 2 ? 0 : P.repeats * .55;
        for (var s = 0; s < n; s++) {
          var x = I.L[s], y = I.R[s]; ln.put(x + Math.tanh(fa * fbk), y + Math.tanh(fb * fbk)); since++;
          if (at.run(x + y)) since = 0;
          if (since === Math.round(sr * .18)) { held = ln.w - Math.round(sr * .15); lev = 1; }   // Held: the note itself, just after its attack
          if (k === 2 && P.repeats < .995) lev *= 1 - 1 / (sr * (.3 + 12 * P.repeats * P.repeats));
          if (--next <= 0) {
            next = sr / dens * (.6 + .8 * rnd()); var len = sr * (k === 2 ? .1 + .12 * rnd() : .12 + .3 * rnd()), g = (k === 2 ? 1.5 / Math.pow(Math.max(1, dens * .2), .8) : 1.25 / Math.sqrt(Math.max(1, dens * .2))), pan = rnd(), r = 1, p;
            if (k === 2) { if (held > 0 && ln.w - held < ln.N - sr) { p = held + rnd() * sr * .05; r = rnd() < .25 * P.activity ? 2 : 1; if (lev > .01) gr.add(p - (r - 1) * len, r, r, len, g * lev, pan, .5); } else held = -1; }
            else { if (k === 1) r = [1, 2, .5, 2, 1, 4][Math.floor(rnd() * 6)]; else r = 1 + (rnd() - .5) * .012; p = ln.w - 4 - rnd() * D; if (k === 3) gr.add(p, -1, -1, len, g, pan, .5); else gr.add(p, r, r, len, r > 3 ? g * .5 : g, pan, .5); }
          }
          gr.run(); // the grains add in step at very low pitches, so those are kept out: a high-pass at 70 Hz
          ha += (gr.a - ha) * hc; hb += (gr.b - hb) * hc; mx.tone(gr.a - ha, gr.b - hb); fa = mx.l2; fb = mx.r2; mx.out(I, O, s);
        }
      } };
    } });

  // ---- Stutter
  F.define({ id: "stutter", name: "Stutter", group: "texture", about: "Cuts what you play into pieces on the beat, then repeats and rearranges them.", ins: IN, outs: OUT,
    params: params(["Repeat", "Shuffle", "Break in", "Speeds"], 2, .6, .5),
    create: function (sr) {
      var ln = new Line(sr), gr = new Grains(ln, 24), ck = new Clock(), mx = new Mixer(sr), rnd = Rnd(23), left = 0, src = 0, duck = 1, busy = 0, sub = 1, r = 1;
      return { process: function (I, O, P, n, T) {
        ck.block(T); mx.block(P); var k = Math.round(P.kind), dv = divOf(P), D = dv / ck.db; while (D > ln.N / 10) D /= 2;
        for (var s = 0; s < n; s++) {
          ln.put(I.L[s], I.R[s]); if (busy > 0) busy--;
          if (ck.tick(dv)) {
            // hold the same piece for a few note values (Repeats), or take a new one
            if (--left < 0) { var go = rnd() < .15 + .85 * P.activity; left = go ? Math.floor(rnd() * (1 + 5 * P.repeats)) : 0; src = go ? ln.w - D * (k === 1 || k === 3 ? 1 + Math.floor(rnd() * 7) : 1) : k === 2 ? 0 : ln.w - D; sub = go ? [1, 2, 2, 3, 4, 4, 6, 8][Math.floor(rnd() * (2 + 6 * P.activity))] : 1; r = k === 3 ? [1, .5, 2, 1.5, .75, 2][Math.floor(rnd() * (2 + 4 * P.activity))] : 1; if (k === 1) sub = Math.min(2, sub); }
            if (src > 0) { gr.cut(); for (var i = 0; i < sub; i++) { var z = k === 1 && rnd() < P.activity * .3 ? -1 : r; gr.add(z < 0 ? src + D / sub : src, z, z, D / sub * .97, .95 * (1 - .35 * i / sub), .5 + (rnd() - .5) * .5, Math.min(.2, .004 * sr / (D / sub)), Math.round(i * D / sub)); } busy = D; }
          }
          duck += ((k === 2 && busy > 0 ? 0 : 1) - duck) * .004;   // Break in: the dry sound gives way
          gr.run(); mx.tone(gr.a, gr.b); mx.out(I, O, s, duck);
        }
      } };
    } });
  // ---- Echo Pattern
  var TAPS = [[1, 2, 3, 4, 5, 6], [.75, 1, 1.75, 2, 2.75, 3], [2 / 3, 1, 5 / 3, 2, 8 / 3, 3], [.84, 1.36, 1.88, 2.52, 3.24, 4], [1, 2, 3, 4, 5, 6]], TG = [.8, .68, .58, .5, .43, .37];
  F.define({ id: "echoes", name: "Echo Pattern", group: "texture", about: "Up to six echoes in a rhythm, spread left and right.", ins: IN, outs: OUT,
    params: params(["Even", "Gallop", "Triplet", "Uneven", "Climbing"], 2, .5, .35),
    create: function (sr) {
      var ln = new Line(sr), mx = new Mixer(sr), t = null, A = [0, 0, 0, 0, 0, 0], K = -1, g = 1, k = 0, ph = 0, W = Math.round(sr * .1), fa = 0, fb = 0, dcA = 0, dcB = 0;
      function sh(b, d, u) { var y = 0; for (var j = 0; j < 2; j++) { var p = (ph + j / 2) % 1, v = Math.sin(Math.PI * p); y += ln.rd(b, ln.w - 1 - (d + 2 + (1 - p) * W * u)) * v; } return y * .8; }
      return { process: function (I, O, P, n, T) {
        mx.block(P); var want = Math.round(P.kind), D = divOf(P) * 60 / T.bpm * sr, far = 6.1; while (D * far + W * 2 > ln.N) D /= 2; if (t === null) { t = D; k = want; }
        var N = 1 + P.activity * 5, f = P.repeats * .92, j;
        for (var s = 0; s < n; s++) {
          if (Math.abs(D - t) > 1) t += Math.max(-.5, Math.min(.5, (D - t) * .0006)); else t = D;   // a new time glides, like tape
          if (want !== k) { g -= .002; if (g <= 0) { g = 0; k = want; } } else if (g < 1) g = Math.min(1, g + .002);
          var a = 0, b = 0, tp = TAPS[k], last = 0;
          if (k === 4) { ph += 1 / W; if (ph >= 1) ph -= 1; }
          for (j = 0; j < 6; j++) { var to = Math.max(0, Math.min(1, N - j)); A[j] += (to - A[j]) * .001; if (A[j] < .001) continue; var d = t * tp[j], v = TG[j] * A[j] * .8, pl = j % 2 ? .35 : 1, x, y;
            if (k === 4 && j) { var u = 1; x = sh(ln.L, d, u); y = sh(ln.R, d, u); if (j < 2) { x = x * .8; y = y * .8; } } else { x = ln.rd(ln.L, ln.w - d); y = ln.rd(ln.R, ln.w - d); }
            a += x * v * pl; b += y * v * (1.35 - pl); if (to > 0) last = j; }
          // what goes round: the pattern's own last whole step, so the pattern starts again where it ends
          var L = t * tp[Math.round(N) - 1 > 0 ? (k === 1 || k === 2 ? (Math.round(N) - 1) | 1 : Math.round(N) - 1) : 0], q0 = k === 4 ? sh(ln.R, L, 1) : ln.rd(ln.R, ln.w - L), q1 = k === 4 ? sh(ln.L, L, 1) : ln.rd(ln.L, ln.w - L);
          fa += (q0 - fa) * mx.c; fb += (q1 - fb) * mx.c; ln.put(I.L[s] + Math.tanh(fa * f), I.R[s] + Math.tanh(fb * f));
          mx.tone(a * g, b * g); mx.out(I, O, s);
        }
      } };
    } });

  // ---- Looper. The loop is a table of pages; an overdub writes on copies of pages, so undo only swaps the table back
  var PG = 4096;
  F.define({ id: "looper", name: "Looper", group: "texture", about: "Records up to a minute, plays it round, and adds layers.", buttons: ["tap", "stop", "clear", "undo", "reverse", "half"],
    ins: [{ id: "L", name: "Left" }, { id: "R", name: "Right", normal: "L" }, { id: "recL", name: "Record only, left" }, { id: "recR", name: "Record only, right", normal: "recL" }], outs: OUT,
    params: [{ id: "level", name: "Loop level", max: 1.5, def: 1 }, { id: "keep", name: "Older layers", def: 1 }, { id: "sync", name: "Loop length", opts: ["Free", "Whole beats"] }],
    create: function (sr, env) {
      var MAX = Math.floor(60 * sr), X = Math.round(.006 * sr), stp = 1 / X, pool = [], A = [], U = null, fresh = [], st = "empty", len = 0, pos = 0, rate = 1, dir = 1, cnt = 0, goal = 0, tail = -1, g = 0, od = 0, lat = 0, odGo = 0, odEnd = 0, after = null, said = 0, half = 0;
      function page() { return pool.pop() || [new Float32Array(PG), new Float32Array(PG)]; }
      function drop(T, not) { if (T) for (var i = 0; i < T.length; i++) if (!not || T[i] !== not[i]) pool.push(T[i]); }
      function rd(c, i) { var p = A[i >> 12]; return p ? p[c][i & 4095] : 0; }
      function own(i) { var q = i >> 12; if (!fresh[q]) { var n = page(); if (A[q]) { n[0].set(A[q][0]); n[1].set(A[q][1]); } else { n[0].fill(0); n[1].fill(0); } if (!U && A[q]) pool.push(A[q]); A[q] = n; fresh[q] = true; } return A[q]; }
      function say(now) { if (!now && ++said < sr / 128 / 12) return; said = 0; env.post({ state: st, len: len / sr, pos: (st === "rec" ? cnt : pos) / sr, undo: !!U, rev: dir < 0, half: rate !== 1 }); }
      function wipe() { drop(U, A); drop(A); A = []; U = null; fresh = []; len = pos = cnt = goal = 0; tail = -1; st = "empty"; od = 0; dir = 1; rate = 1; }
      function finish(T, then) {   // the end of the first recording: length n, exactly here, or at a whole beat before or after
        after = then; var n = cnt; if (T && T.sync) { var b = 60 / T.bpm * sr; n = Math.max(1, Math.round(cnt / b)) * b; while (n > MAX) n -= b; n = Math.round(n); } goal = Math.max(X * 4, n); if (goal <= cnt) close();
      }
      function close() {
        len = goal; var over = Math.min(X, cnt - len); for (var i = 0; i < over; i++) seam(i, rd(0, len + i), rd(1, len + i)); tail = over < X ? over : -1; pos = (cnt - len) % len; st = after || "play"; goal = 0; g = st === "stop" ? 0 : 1; if (st === "dub") { st = "play"; dub(); } say(1);
      }
      // the sound just after the end runs into the start, so the join is as smooth as the playing was
      function seam(i, l, r) { var p = own(i), f = i / X, j = i & 4095; p[0][j] = p[0][j] * f + l * (1 - f); p[1][j] = p[1][j] * f + r * (1 - f); }
      function dub() { if (tail >= 0) tail = -1; drop(U, A); U = A.slice(); fresh = []; st = "dub"; odGo = lat; odEnd = -1; }
      var cur = { bpm: 100, sync: 0 }, wish = null;
      function act(m) {
        if (st === "rec" && goal) return;
        if (m === "tap") m = st === "empty" ? "rec" : st === "play" ? "dub" : "play";
        if (m === "rec") { if (st === "rec") return finish(cur, "play"); if (st !== "empty") { wish = "rec"; return; } wipe(); st = "rec"; }
        else if (m === "play") { if (st === "rec") return finish(cur, "play"); if (st === "dub") { st = "play"; odEnd = lat; } else if (st === "stop") { st = "play"; pos = dir > 0 ? 0 : len - 1; } }
        else if (m === "dub") { if (st === "rec") return finish(cur, "dub"); if (st === "stop") { pos = 0; st = "play"; } if (st === "play" && od === 0) dub(); }
        else if (m === "stop") { if (st === "rec") return finish(null, "stop"); if (st !== "empty") { if (st === "dub") odEnd = 0; st = "stop"; } }
        else if (m === "clear") { if (st === "rec") wipe(); else if (st !== "empty") wish = "clear"; }
        else if (m === "undo") { if (U && st !== "rec") { if (st === "dub") { st = "play"; odEnd = 0; } wish = "undo"; } }
        else if (m === "reverse") { if (len) dir = -dir; }
        else if (m === "half") { if (len) rate = rate === 1 ? .5 : 1; }
        say(1);
      }
      return { message: function (m) { if (m.lat != null) lat = Math.max(0, Math.min(sr >> 1, Math.round(m.lat))); if (m.do) act(m.do); },
        process: function (I, O, P, n, T) {
          cur.bpm = T.bpm; cur.sync = P.sync > .5; var l = I.L, r = I.R, a = I.recL, b = I.recR;
          for (var s = 0; s < n; s++) {
            var x = l[s] + a[s], y = r[s] + b[s], u = 0, v = 0;
            if (st === "rec") { var p = own(cnt); p[0][cnt & 4095] = x; p[1][cnt & 4095] = y; cnt++; if (goal ? cnt >= goal : cnt >= MAX) { if (!goal) { goal = cnt; after = "play"; } close(); } }
            else if (len) {
              if (tail >= 0) { seam(tail, x, y); if (++tail >= X || tail >= len) tail = -1; }
              var on = st !== "stop" && !wish; g = on ? Math.min(1, g + stp) : Math.max(0, g - stp);
              if (g > 0) {
                var i0 = Math.floor(pos), f = pos - i0, i1 = i0 + 1 >= len ? 0 : i0 + 1; u = rd(0, i0); v = rd(1, i0); if (f) { u += (rd(0, i1) - u) * f; v += (rd(1, i1) - v) * f; }
                if (odGo > 0) odGo--; if (odEnd > 0) odEnd--; var w = st === "dub" ? odGo === 0 : odEnd > 0; if (st !== "dub" && odEnd === 0) odEnd = -1; od = w ? Math.min(1, od + stp) : Math.max(0, od - stp);
                if (od > 0) { var wp = Math.floor(pos - dir * lat * rate) % len; if (wp < 0) wp += len; var q = own(wp), z = wp & 4095, h = rate, kp = 1 - (1 - P.keep) * od * h; q[0][z] = q[0][z] * kp + x * od * h; q[1][z] = q[1][z] * kp + y * od * h; }
                pos += dir * rate; if (pos >= len) pos -= len; else if (pos < 0) pos += len;
              } else {
                od = 0;
                if (wish) { var wi = wish; wish = null; if (wi === "undo") { var t = A; A = U; U = t; fresh = []; pos += dir * rate; if (pos >= len) pos -= len; else if (pos < 0) pos += len; } else { wipe(); if (wi === "rec") st = "rec"; } say(1); }
              }
            }
            var e = g * P.level; O.L[s] = l[s] + u * e; O.R[s] = r[s] + v * e;
          }
          if (st !== "empty" && st !== "stop") say();
        } };
    } });

  // ---- Reverb
  F.define({ id: "reverb", name: "Reverb", group: "texture", about: "A room around the sound, from a small one to one that rings for half a minute.",
    ins: [{ id: "L", name: "Left" }, { id: "R", name: "Right", normal: "L" }, { id: "sendL", name: "Reverb only, left" }, { id: "sendR", name: "Reverb only, right", normal: "sendL" }], outs: OUT,
    params: [{ id: "mix", name: "Space", def: .35 }, { id: "decay", name: "Decay", min: .3, max: 30, def: 3, curve: "log", unit: "s" }, { id: "tone", name: "Tone", min: 500, max: 14000, def: 6000, curve: "log", unit: "Hz" }],
    create: function (sr) {
      var LN = [1423, 1777, 2137, 2473, 2851, 3251, 3643, 4099].map(function (x) { return Math.round(x * sr / 48000); }), M = 8191; while (M < LN[7] + 64) M = M * 2 + 1;
      var D = LN.map(function () { return new Float32Array(M + 1); }), z = new Float32Array(8), h = new Float32Array(8), q = new Float32Array(8), G = new Float32Array(8), w = 0, ph = 0, mw = null, md = 1, i;
      var AP = [142, 379, 107, 277].map(function (x) { var k = Math.round(x * sr / 48000); return { n: k, l: new Float32Array(k), r: new Float32Array(k), i: 0 }; });
      return { process: function (I, O, P, n) {
        var c = 1 - Math.exp(-2 * Math.PI * Math.min(P.tone, sr * .45) / sr), tw = Math.min(1, P.mix * 2), td = Math.min(1, 2 - P.mix * 2); if (mw === null) { mw = tw; md = td; }
        for (i = 0; i < 8; i++) G[i] = Math.pow(10, -3 * LN[i] / sr / P.decay);
        for (var s = 0; s < n; s++) {
          var x = I.L[s] + I.sendL[s], y = I.R[s] + I.sendR[s], a = 0, b = 0, sum = 0;
          for (i = 0; i < 4; i++) { var p = AP[i], u = p.l[p.i], v = p.r[p.i], xl = x + u * .62, xr = y + v * .62; x = u - xl * .62; y = v - xr * .62; p.l[p.i] = xl; p.r[p.i] = xr; if (++p.i >= p.n) p.i = 0; }
          ph += .6 / sr; if (ph >= 1) ph -= 1; var m0 = Math.sin(2 * Math.PI * ph) * 9 + 10, m1 = 20 - m0;
          for (i = 0; i < 8; i++) { var d = LN[i] + (i === 6 ? m0 : i === 7 ? m1 : 0), t = w - d, k = Math.floor(t), f = t - k, e = D[i][k & M]; if (f) e += (D[i][(k + 1) & M] - e) * f; z[i] += (e - z[i]) * c; h[i] += (z[i] - h[i]) * .0013; q[i] = (z[i] - h[i]) * G[i]; sum += q[i]; if (i & 1) b += (i & 2 ? -1 : 1) * z[i]; else a += (i & 2 ? -1 : 1) * z[i]; }
          sum *= .25; for (i = 0; i < 8; i++) D[i][w & M] = (i & 1 ? y : x) * .27 + q[i] - sum; w++;
          mw += (tw - mw) * .002; md += (td - md) * .002; O.L[s] = I.L[s] * md + a * mw; O.R[s] = I.R[s] * md + b * mw;
        }
      } };
    } });
})();
