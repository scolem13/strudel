// mods-wear.js: two pedals that damage a sound (format: MODULES.md; what they copy and how closely: based-on/worn-tape.md, bad-connection.md).
//   worntape       Worn Tape. in -> saturation (a magnetic hysteresis loop) -> wow, flutter, snags (one tape line) -> machine -> drops, crinkles -> out
//                  messages { do: "aux" } (hold: momentary), { do: "bypass" }; posts { on, aux, frozen, wow (ms), ev: [what just broke, side], drop: [l, r] }
//   badconnection  Bad Connection. in -> reverb -> freeze -> filter -> packets -> loss -> limiter -> gate -> (or the reverb here) -> out
//                  messages { do: "freeze" } (hold: solid), { do: "bypass" } (hold: gate); posts { on, freeze: 0 | 1 slushy | 2 solid, gate, lost: [l, r], bands }
// Both have the slow knob mover (Ramp): it turns chosen knobs once, or back and forth.
(function () {
  "use strict";
  var F = globalThis.FxCore, D = globalThis.FxDsp; if (typeof require === "function") { F = F || require("./core.js"); D = D || require("./dsp.js"); }
  var IN = [{ id: "L", name: "Left" }, { id: "R", name: "Right", normal: "L" }], OUT = [{ id: "L", name: "Left" }, { id: "R", name: "Right" }], TAU = Math.PI * 2;
  function onoff(id, name, def) { return { id: id, name: name, opts: ["Off", "On"], def: def || 0, ui: "select" }; }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }

  // ---- parts
  // a biquad, by the usual cookbook formulas
  function Bq() { this.b0 = 1; this.b1 = this.b2 = this.a1 = this.a2 = this.x1 = this.x2 = 0; }
  Bq.prototype.set = function (sr, type, f, q, db) {
    f = clamp(f, 10, sr * .46); var w = TAU * f / sr, c = Math.cos(w), s = Math.sin(w), al = s / (2 * q), A = Math.pow(10, (db || 0) / 40), a0 = 1 + al, b0, b1, b2, a1 = -2 * c, a2 = 1 - al;
    if (type === "lp") { b1 = 1 - c; b0 = b2 = b1 / 2; } else if (type === "hp") { b1 = -(1 + c); b0 = b2 = -b1 / 2; } else { b0 = 1 + al * A; b1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a2 = 1 - al / A; }
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = a1 / a0; this.a2 = a2 / a0; return this;
  };
  Bq.prototype.run = function (x) { var y = this.b0 * x + this.x1; this.x1 = this.b1 * x - this.a1 * y + this.x2; this.x2 = this.b2 * x - this.a2 * y; return y; };
  // smooth random motion, -1..1, about `hz` turns a second
  function Wander(sr, seed) { this.sr = sr; this.r = D.Rnd(seed); this.p = 1; this.a = this.b = this.c = this.d = 0; this.v = 0; }
  Wander.prototype.run = function (hz) { this.p += hz * 2 / this.sr; if (this.p >= 1) { this.p -= Math.floor(this.p); this.a = this.b; this.b = this.c; this.c = this.d; this.d = this.r() * 2 - 1; } return this.v = D.herm(this.a, this.b, this.c, this.d, this.p); };
  // turns knobs by itself. mode 0 off, 1 once (starts when the pedal is switched on), 2 back and forth; wave 0 triangle, 1 random jumps.
  // knob position k, sweep 0 = between the bottom and the knob, 1 = between the knob and the top; polarity 1 = the other way round
  function Ramp(seed) { this.v = 0; this.t = 0; this.r = D.Rnd(seed); this.j = .5; }
  Ramp.prototype.start = function () { this.t = 0; };
  Ramp.prototype.step = function (P, dt) { this.t += dt / (.08 * Math.pow(250, 1 - P.rampspeed)); if (P.ramp < .5) return; if (P.ramp < 1.5) this.v = Math.min(1, this.t); else { if (this.t >= 1) { this.t -= Math.floor(this.t); this.j = this.r(); } this.v = P.rampwave > .5 ? this.j : 1 - Math.abs(2 * this.t - 1); } if (P.polarity > .5) this.v = 1 - this.v; };
  Ramp.prototype.at = function (P, on, x) { if (P.ramp < .5 || on < .5) return x; return P.sweep > .5 ? 1 + (x - 1) * this.v : x * this.v; };
  function rampParams(list, wave) {
    var a = [{ id: "ramp", name: "Moves by itself", opts: ["Off", "Once", "Back and forth"], ui: "select" }, { id: "rampspeed", name: "How fast", def: .4 }, { id: "sweep", name: "Between", opts: ["Bottom and knob", "Knob and top"], ui: "select" }, { id: "polarity", name: "Direction", opts: ["Forwards", "Backwards"], ui: "select" }];
    if (wave) a.push({ id: "rampwave", name: "Path", opts: ["Smooth", "Random jumps"], ui: "select" }); list.forEach(function (x) { a.push(onoff("r_" + x[0], "Moves " + x[1])); }); return a;
  }

  // ======================================================================= Worn Tape
  // Each machine: filters [type, Hz, Q, dB]. Built from what the manual says each one is and how it was recorded (a built-in microphone, a small
  // speaker, a copy of a copy). The curves are this site's: the maker measured real machines and has not published the result.
  var VCR = [["hp", 85, .8], ["pk", 180, 1, 2.5], ["pk", 2600, 1.1, 3], ["pk", 700, .9, -2.5], ["lp", 5200, .8]], PORTA = [["hp", 45, .75], ["pk", 95, 1.1, 3.5], ["pk", 420, .8, -1.8], ["pk", 6200, .9, 2.4], ["lp", 11500, .7]];
  function times(a, n) { var o = []; while (n--) o = o.concat(a); return o; }
  var MODELS = [["None", []], ["Old video recorder", VCR], ["Video, 2nd copy", times(VCR, 2)], ["Video, 3rd copy", times(VCR, 3)], ["Four-track", PORTA],
    // the four-track played at half speed: everything it does, an octave lower
    ["Four-track, half speed", PORTA.map(function (f) { return [f[0], f[1] / 2, f[2], f[3]]; })],
    ["Camcorder", [["hp", 210, .8], ["pk", 1150, 1.4, 4], ["pk", 3400, 2.2, 6], ["lp", 7200, .9]]], ["Voice recorder, outside mic", [["hp", 330, .9], ["hp", 260, .7], ["pk", 1500, 1.5, 6], ["pk", 2900, 2.5, 4], ["lp", 5200, .9]]],
    ["Voice recorder, own mic", [["hp", 480, 1.1], ["hp", 380, .7], ["pk", 950, 2.4, 7], ["pk", 2200, 2.6, 6], ["lp", 3600, 1], ["lp", 4200, .7]]], ["Toy recorder", [["hp", 650, 1.6], ["hp", 500, .7], ["pk", 1250, 3.5, 11], ["pk", 2500, 4, 6], ["lp", 3000, 1.5], ["lp", 3300, .7]]],
    ["Pocket player", [["hp", 55, .7], ["pk", 110, .9, 4], ["pk", 800, .7, -2], ["pk", 3800, .9, 1.5], ["lp", 8800, .7]]], ["Broken tape", [["hp", 140, .7], ["pk", 320, 1.2, 5], ["pk", 1900, 1, -7], ["lp", 2300, .8], ["lp", 3400, .7]]],
    ["Reel to reel, old tape", [["hp", 32, .8], ["pk", 65, 1, 3], ["pk", 2800, .7, -2.5], ["pk", 9000, 1.1, 2], ["lp", 13500, .7]]]];
  function Bank(sr) { this.sr = sr; this.f = []; for (var i = 0; i < 15; i++) this.f.push(new Bq()); this.n = 0; }
  Bank.prototype.load = function (m) { var l = MODELS[m][1]; this.n = l.length; this.g = level(m, this.sr); for (var i = 0; i < l.length; i++) { this.f[i].set(this.sr, l[i][0], l[i][1], l[i][2], l[i][3]); this.f[i].x1 = this.f[i].x2 = 0; } };
  Bank.prototype.run = function (x) { for (var i = 0; i < this.n; i++) x = this.f[i].run(x); return x * this.g; };
  // machines are set equally loud for a guitar: the mean response from 100 Hz to 4 kHz, weighted towards the low notes
  var LEV = {};
  function level(m, sr) {
    if (LEV[m + "/" + sr]) return LEV[m + "/" + sr]; var e = 0, w = 0, q = new Bq();
    for (var f = 100; f < 4000; f *= 1.12) { var a = 1, v = 1 / Math.sqrt(f), z = TAU * f / sr, c = Math.cos(z), d = Math.sin(z), c2 = Math.cos(2 * z), d2 = Math.sin(2 * z); MODELS[m][1].forEach(function (l) { q.set(sr, l[0], l[1], l[2], l[3]); a *= Math.hypot(q.b0 + q.b1 * c + q.b2 * c2, q.b1 * d + q.b2 * d2) / Math.hypot(1 + q.a1 * c + q.a2 * c2, q.a1 * d + q.a2 * d2); }); e += a * a * v; w += v; }
    return LEV[m + "/" + sr] = Math.min(2.2, 1 / Math.sqrt(e / w));
  }
  // Tape's magnetism remembers: the Jiles-Atherton hysteresis equation, midpoint steps at twice the sample rate
  function Hyst() { this.M = 0; this.H = 0; this.dc = 0; this.set(.3); }
  Hyst.prototype.set = function (s) { this.Ms = .5 + 1.4 * (1 - s); this.a = this.Ms / (.01 + 5.5 * s + .6); this.c = Math.sqrt(1 - .75 * s) * .85; this.k = .42 + .1 * s; };
  Hyst.prototype.slope = function (M, H, up) { var q = (H + .0016 * M) / this.a, L, d, aq = q < 0 ? -q : q; if (aq < .02) { L = q / 3; d = 1 / 3; } else if (aq > 20) { L = q < 0 ? -1 : 1; L -= 1 / q; d = 1 / (q * q); } else { var t = 1 / Math.tanh(q); L = t - 1 / q; d = 1 / (q * q) - t * t + 1; } var m = this.Ms * L - M, go = up ? m > 0 : m < 0, s = up ? 1 : -1, z = this.c * this.Ms / this.a * d, y = z; if (go) y += (1 - this.c) * m / ((1 - this.c) * s * this.k - .0016 * m); return y / (1 - .0016 * z); };
  Hyst.prototype.run = function (x) { var h0 = this.H, dh = (x - h0) * .5, o = 0; for (var i = 0; i < 2; i++) { if (dh > 1e-9 || dh < -1e-9) { var up = dh > 0, k1 = this.slope(this.M, h0, up), k2 = this.slope(this.M + k1 * dh * .5, h0 + dh * .5, up); this.M = clamp(this.M + k2 * dh, -this.Ms, this.Ms); } h0 += dh; o += this.M; } this.H = x; o *= .5; this.dc += (o - this.dc) * .0008; return o - this.dc; };

  // how loud the loop leaves a guitar-sized sound, for each amount and input setting, so that Saturate changes the sound and not the level
  var HG = null; function drive(sa, gi) { return gi * (.5 + 2.2 * sa); }
  function hystGains() {
    if (HG) return HG; HG = []; [.5, 1, 3.2].forEach(function (gi, g) { HG[g] = []; for (var k = 0; k <= 10; k++) { var h = new Hyst(), e = 0; h.set(k / 10); for (var i = 0; i < 1200; i++) { var y = h.run(.3 * Math.sin(TAU * i / 240) * drive(k / 10, gi)); if (i >= 720) e += y * y; } HG[g][k] = .3 * .7071 / Math.sqrt(e / 480); } }); return HG;
  }
  // the faults of one side of the tape. rate 0..1; what it leaves: gain, delay (samples taken off a fixed lead), noise, dull 0..1
  function Faults(sr, seed) { this.sr = sr; this.r = D.Rnd(seed); this.dg = 1; this.dt = 0; this.dto = 1; this.st = 0; this.sl = 1; this.sd = 0; this.ct = 0; this.cg = 1; this.cn = 0; this.pop = 0; this.nz = 0; this.gain = 1; this.lead = 0; this.noise = 0; this.ev = ""; this.pg = 1; this.w = new Wander(sr, seed + 9); }
  Faults.prototype.run = function (f, drops, snags, busy) {
    var sr = this.sr, r = this.r; this.ev = "";
    if (f <= 0 && this.dt <= 0 && this.st <= 0 && this.ct <= 0 && this.dg > .9999) { this.gain = 1; this.lead *= .999; this.noise = 0; this.pop = 0; return; }
    if (f > 0) {
      var u = r();
      if (drops && this.dt <= 0 && !busy && u < f * f * 1.6 / sr) { this.dt = (.03 + .2 * r() * (.4 + f)) * sr; this.dto = r() < .35 + .5 * f ? 0 : .15 + .4 * r(); this.ev = "drop"; }
      u = r(); if (snags && this.st <= 0 && u < f * f * .7 / sr) { this.st = this.sl = (.16 + .2 * r()) * sr; this.sd = (.35 + .65 * r()) * (.3 + .7 * f) * .017 * sr; this.ev = "snag"; }
      u = r(); if (this.ct <= 0 && u < (.15 + 2.2 * f) * f / sr) { this.ct = (.06 + .35 * r()) * sr; this.ev = this.ev || "crinkle"; }
      u = r(); if (u < (.4 + 3 * f) * f / sr) { this.pop = (.4 + .6 * r()) * (r() < .5 ? -1 : 1); this.pg = .35 + .4 * r(); this.ev = this.ev || "pop"; }
    }
    var to = 1; if (this.dt > 0) { this.dt--; to = drops ? this.dto : 1; } this.dg += (to - this.dg) * (to < this.dg ? 260 : 140) / sr;
    // a snag: the tape sticks, then jumps: the place it is read from runs up quickly (pitch up) and slides back
    var ld = 0; if (this.st > 0) { this.st--; var p = 1 - this.st / this.sl; p = p < .22 ? .5 - .5 * Math.cos(Math.PI * p / .22) : .5 + .5 * Math.cos(Math.PI * (p - .22) / .78); if (snags) ld = this.sd * p; }
    var cr = 0, c = 0; if (this.ct > 0) { this.ct--; if (this.ct % 97 === 0) this.cn = r(); cr = 1; c = this.cn * (.35 + .5 * f); } this.cg += (1 - c - this.cg) * 900 / sr; this.pg += (1 - this.pg) * 60 / sr;
    var w = this.w.run(cr ? 34 : 5); ld += cr * w * f * .0009 * sr * (1 - this.cg); this.lead += (ld - this.lead) * 1200 / sr; this.gain = this.dg * this.cg * this.pg;
    var n = r() * 2 - 1; this.nz += (n - this.nz) * .3; this.pop *= .985; this.noise = (cr ? (n - this.nz) * (1 - this.cg) * .5 : 0) + this.pop * .5 * (.6 + .4 * n);
  };

  F.define({ id: "worntape", name: "Worn Tape", group: "pedal", about: "A tape machine taken apart: choose how much its speed wobbles, how hard the tape is driven, which machine it is, and what is broken.", ins: IN, outs: OUT,
    params: [{ id: "wow", name: "Wow", def: .25 }, { id: "flutter", name: "Flutter", def: .2 }, { id: "model", name: "Machine", opts: MODELS.map(function (m) { return m[0]; }), def: 1, ui: "select" }, { id: "sat", name: "Saturate", def: .3 }, { id: "failure", name: "Failure", def: .15 },
      { id: "volume", name: "Tape volume", min: 0, max: 2, def: 1 }, { id: "blend", name: "Clean sound", opts: ["None", "A little", "Equal"], def: 0 }, { id: "noise", name: "Noise", opts: ["None", "Some", "A lot"], def: 0 }, { id: "aux", name: "The extra switch does", opts: ["Stop the tape", "Open the filter", "Everything fails"], def: 0 },
      { id: "classic", name: "Imaginary machine", opts: ["Off", "On"], def: 0, ui: "radio" }, { id: "lp", name: "Low-pass", min: 150, max: 18000, def: 6000, curve: "log", unit: "Hz" }, { id: "gen", name: "Sample rate", min: 800, max: 48000, def: 20000, curve: "log", unit: "Hz" }, { id: "hp", name: "High-pass", min: 20, max: 4000, def: 90, curve: "log", unit: "Hz" },
      { id: "onset", name: "Switch comes on over", def: .35 }, { id: "hiss", name: "Hiss", def: .4 }, { id: "mech", name: "Machine noise", min: -1, max: 1, def: -.4 }, { id: "crinkle", name: "Crinkle and pop level", def: .4 }, { id: "gain", name: "Input", opts: ["Line", "Instrument", "High"], def: 1 },
      onoff("drytype", "Clean sound is damaged too"), onoff("dropbyp", "No drops"), onoff("snagbyp", "No snags"), onoff("humbyp", "No machine noise"), onoff("miso", "Mono in, stereo out"), onoff("spread", "Spread left and right")]
      .concat(rampParams([["wow", "Wow"], ["flutter", "Flutter"], ["sat", "Saturate or Sample rate"], ["failure", "Failure or High-pass"], ["model", "Machine or Low-pass"]], true), [{ id: "dry", name: "Clean sound allowed", opts: ["On", "Off"], ui: "hide" }]),
    buttons: ["aux", "bypass"],
    create: function (sr, env) {
      var ln = new D.Line(sr, 4), dl = new D.Line(sr, .2), on = true, og = 1, aux = false, held = false, ax = 0, extra = 0, speed = 1, fade = 1, rel = false, R = new Ramp(41), rnd = D.Rnd(77), LEAD = Math.round(.021 * sr), lead = 0;
      var w1 = new Wander(sr, 3), w2 = new Wander(sr, 14), f1 = new Wander(sr, 25), f2 = new Wander(sr, 36), old = new D.Wow(sr, 6), oldf = new D.Wow(sr, 7), wowS = new D.Smooth(sr, .05), flS = new D.Smooth(sr, .05), satS = new D.Smooth(sr, .03), volS = new D.Smooth(sr, .03), blS = new D.Smooth(sr, .03), cls = new D.Smooth(sr, .01);
      var FA = [new Faults(sr, 101), new Faults(sr, 202)], HY = [new Hyst(), new Hyst()], bk = [], cur = 0, model = -1, xf = 1, i, j; for (i = 0; i < 2; i++) { bk.push([]); for (j = 0; j < 4; j++) bk[i].push(new Bank(sr)); }   // two sets (old and new machine); each: wet l, r, dry l, r
      var GAINS = hystGains(), cl = [new D.Svf(sr), new D.Svf(sr), new D.Svf(sr), new D.Svf(sr)], sh = [0, 0], sp = 1, fz = [new D.Freeze(sr), new D.Freeze(sr)], fzg = 0, frozen = false, hz1 = 0, hz2 = 0, hum = 0, vb = 0, vf = new Bq().set(sr, "pk", 3200, 1, 9), vh = 0, cnt = 0, evs = [], lv = 0, lastRamp = -1, wowMs = 0;
      function press(v) { if (v === aux) return; aux = v; rel = !v; if (!v) frozen = false; else if (P0.classic > .5 && P0.aux > 1.5 && P0.dropbyp > .5 && P0.snagbyp > .5) { frozen = true; for (var c = 0; c < 2; c++) fz[c].catch(ln, c ? ln.R : ln.L, ln.w); } }
      var P0 = {}, Q = {};
      return { process: function (I, O, P, n, T) {
        for (var k in P) Q[k] = P0[k] = P[k]; if (P.ramp !== lastRamp) { lastRamp = P.ramp; R.start(); } R.step(P, n / sr); var C = P.classic > .5;
        Q.wow = R.at(P, P.r_wow, P.wow); Q.flutter = R.at(P, P.r_flutter, P.flutter); Q.sat = R.at(P, P.r_sat, P.sat); Q.failure = R.at(P, P.r_failure, P.failure); Q.model = Math.round(R.at(P, P.r_model, P.model / 12) * 12);
        var lp = P.r_model > .5 ? 150 * Math.pow(120, R.at(P, 1, Math.log(P.lp / 150) / Math.log(120))) : P.lp, gn = P.r_sat > .5 ? 800 * Math.pow(60, R.at(P, 1, Math.log(P.gen / 800) / Math.log(60))) : P.gen, hp = P.r_failure > .5 ? 20 * Math.pow(200, R.at(P, 1, Math.log(P.hp / 20) / Math.log(200))) : P.hp;
        var on_s = .004 * Math.pow(1200, P.onset) * sr, da = 1 / on_s, kind = Math.round(P.aux), secret = C && kind === 2 && P.dropbyp > .5 && P.snagbyp > .5;
        var m = Q.model; if (m !== model && xf >= 1) { cur = 1 - cur; for (j = 0; j < 4; j++) bk[cur][j].load(m); xf = model < 0 ? 1 : 0; model = m; }
        if (C) for (j = 0; j < 2; j++) { cl[j].set(lp, 1.8); cl[j + 2].set(hp, 1.8); }
        wowS.to(Q.wow); flS.to(Q.flutter); satS.to(Q.sat); volS.to(P.volume); blS.to(P.dry > .5 ? 0 : [0, .32, 1][Math.round(P.blend)]); cls.to(C ? 1 : 0);
        var gi = [.5, 1, 3.2][Math.round(P.gain)], hg = GAINS[Math.round(P.gain)], sat = satS.v; HY[0].set(sat); HY[1].set(sat); var dt = P.drytype > .5, spread = P.spread > .5, miso = P.miso > .5, nl = [0, .35, 1][Math.round(P.noise)], hiss = nl * P.hiss * P.hiss * .05, mech = P.humbyp > .5 ? 0 : nl * P.mech, crk = P.crinkle * P.crinkle * .35, quiet = nl === 0;
        for (var s = 0; s < n; s++) {
          var a = I.L[s], b = I.R[s], a0 = a, b0 = b; if (miso) a = b = (a + b) * .5; var ca = a, cb = b;
          // the extra switch: comes on and goes off over the onset time; the stopped tape starts again from the present
          if (aux) ax = Math.min(1, ax + da); else ax = Math.max(0, ax - (kind === 0 ? 1 : da));
          var stop = kind === 0 ? ax : 0; if (kind === 0 && rel) { fade -= 1 / (.012 * sr); if (fade <= 0) { fade = 0; rel = false; extra = 0; } } else if (kind !== 0) rel = false;
          if (!rel) fade = Math.min(1, fade + 1 / (.012 * sr));
          speed = rel ? speed : 1 - stop; extra += 1 - speed; if (extra > sr * 3.2) extra = sr * 3.2;
          var C1 = cls.run(), sa = satS.run();
          if (!C && sa > .001) { var wx = Math.min(1, sa * 2.5), up = drive(sa, gi), hk = Math.min(9, Math.floor(sa * 10)), dn = hg[hk] + (hg[hk + 1] - hg[hk]) * (sa * 10 - hk); a += (HY[0].run(a * up) * dn - a) * wx; b += (HY[1].run(b * up) * dn - b) * wx; }
          if (frozen || fzg > .001) { fzg += ((frozen ? 1 : 0) - fzg) * da * 3; if (fzg > 1) fzg = 1; a = a * (1 - fzg) + fz[0].run() * fzg; b = b * (1 - fzg) + fz[1].run() * fzg; }
          ln.put(a, b);
          // what is broken now
          var fa = C ? (kind === 2 && !secret ? ax : 0) : Math.min(1, Q.failure + (kind === 2 ? ax * (1 - Q.failure) : 0)), dr = P.dropbyp < .5, sn = P.snagbyp < .5; FA[0].run(fa, dr, sn, spread && FA[1].dt > 0); var X = FA[0], Y = FA[0]; if (spread) { FA[1].run(fa, dr, sn, FA[0].dt > 0); Y = FA[1]; }
          if (X.ev && evs.length < 6) evs.push(X.ev, spread ? "l" : "both"); if (spread && Y.ev && evs.length < 6) evs.push(Y.ev, "r");
          // the tape's speed
          var W = wowS.run(), Fl = flS.run(), d, am = 1, pan = 0;
          if (C) { var o1 = old.run(W, 0), d1 = o1; d = d1 + oldf.run(0, Fl); if (spread && W > 0) pan = clamp((d1 / (W * W * .013 * sr) - 1) * 2.2, -1, 1) * Math.min(1, W * 3); }
          else { var wp = W * W, x1 = w1.run(.45 + .5 * W), x2 = w2.run(1.5), fp = Fl * Math.sqrt(Fl), y1 = f1.run(8.5), y2 = f2.run(14); d = (wp * .025 * (1.15 + .85 * x1 + .16 * x2) + fp * .00026 * (1.4 + y1 + .5 * y2)) * sr; am = 1 - Fl * .32 * (.5 + .5 * (y1 * .7 + y2 * .5)); }
          lead += ((fa > 0 && sn || X.st > 0 || fa > 0 ? LEAD : 0) - lead) * .0006; var base = ln.w - 3 - d - extra - lead, p1 = base + Math.min(lead, Math.max(-20, X.lead)), p2 = spread ? base + Math.min(lead, Math.max(-20, Y.lead)) : p1;
          var u = ln.hr(ln.L, p1) * am, v = ln.hr(ln.R, p2) * am;
          // hiss and the machine's own noise go on the tape, so the machine colours them
          if (!quiet) { var z = rnd() * 2 - 1; hz1 += (z - hz1) * .55; hz2 += ((rnd() * 2 - 1) - hz2) * .55; var h = hiss * (1 + .5 * Fl * f1.v); u += hz1 * h; v += hz2 * h;
            if (mech > 0) { hum += 60 / sr; if (hum >= 1) hum -= 1; z = mech * .035 * (Math.sin(TAU * hum) + .7 * Math.sin(TAU * 2 * hum) + .35 * Math.sin(TAU * 3 * hum) + .2 * Math.sin(TAU * 5 * hum)); u += z; v += z; }
            else if (mech < 0) { vb += 59.94 / sr; if (vb >= 1) { vb -= 1; vh = 1; } vh *= 1 - 700 / sr; z = -mech * (.05 * vh * (.6 + .4 * z) + .006 * z * (1 + Math.sin(TAU * vb))); u += z; v += z; } }
          var fopen = kind === 1 ? ax : 0, q0 = 0, q1 = 0; if (xf < 1) xf = Math.min(1, xf + 1 / (.02 * sr));
          if (C) {
            sp += gn / sr; if (sp >= 1 || gn > 47000) { sp -= Math.floor(sp); sh[0] = u; sh[1] = v; } u = sh[0]; v = sh[1]; var u2 = u, v2 = v; cl[0].run(u); cl[1].run(v); cl[2].run(cl[0].lp); cl[3].run(cl[1].lp); u = cl[2].hp + (u2 - cl[2].hp) * fopen; v = cl[3].hp + (v2 - cl[3].hp) * fopen;
            if (pan) { u *= 1 - Math.max(0, pan); v *= 1 + Math.min(0, pan); }
          } else { var B = bk[cur], uu = B[0].run(u), vv = B[1].run(v); if (xf < 1) { var G = bk[1 - cur]; uu = uu * xf + G[0].run(u) * (1 - xf); vv = vv * xf + G[1].run(v) * (1 - xf); } u = uu + (u - uu) * fopen; v = vv + (v - vv) * fopen; }
          if (fa > 0 || X.gain < 1) { u = u * X.gain + X.noise * crk; v = v * Y.gain + Y.noise * crk; }
          var bl = blS.run(), vo = volS.run() * fade; if (speed < .06) vo *= speed / .06; u *= vo; v *= vo;
          if (bl > 1e-4) {
            if (dt) { dl.put(a, b); a = dl.rd(dl.L, dl.w - 3 - lead + Math.min(lead, Math.max(-20, X.lead))); b = dl.rd(dl.R, dl.w - 3 - lead + Math.min(lead, Math.max(-20, Y.lead))); if (!C) { a = bk[cur][2].run(a); b = bk[cur][3].run(b); } a *= X.gain; b *= Y.gain; } else { a = ca; b = cb; }
            u += a * bl; v += b * bl;
          }
          og += ((on ? 1 : 0) - og) * 200 / sr; O.L[s] = a0 * (1 - og) * (P.dry > .5 ? 0 : 1) + u * og; O.R[s] = b0 * (1 - og) * (P.dry > .5 ? 0 : 1) + v * og; wowMs = d / sr * 1000;
        }
        if (++cnt >= 19) { cnt = 0; env.post({ on: on, aux: aux, frozen: frozen, wow: wowMs, model: C ? -1 : model, ev: evs, drop: [FA[0].dg * FA[0].cg, spread ? FA[1].dg * FA[1].cg : FA[0].dg * FA[0].cg], speed: speed }); evs = []; }
      }, message: function (m) { if (m.do === "stop") { press(false); return; } if (m.do === "aux") { if (m.up) press(false); else if (!m.hold) press(!aux); } else if (m.do === "bypass") { on = !on; if (on) R.start(); } } };
    } });

  // ======================================================================= Bad Connection
  // A small transform codec, starved of bits. Every frame of N samples: about 22 bands on the ear's scale, a masking threshold spread from band to
  // band, a share of the bits for each band by how far it stands above that threshold, and whole numbers instead of values. What gets no bits is gone.
  function Codec(sr, N, seed) {
    var me = this, H = N / 2, i; this.N = N; this.sr = sr; this.rnd = D.Rnd(seed); this.g = new Float32Array(H + 1); this.hm = new Float32Array(H + 1); this.jp = new Float32Array(H + 1); this.jt = new Float32Array(H + 1); this.age = 0; this.loss = 0; this.speed = .5; this.mode = 1; this.weight = 1; this.rep = false; this.kept = new Float32Array(H + 1); this.kw = new Float32Array(H + 1); this.kp = new Float32Array(H + 1); this.lp = new Float32Array(H + 1); this.rg = 0; this.dark = 0; this.ein = this.eout = 1e-9; this.tj = 0;
    function bark(f) { return 13 * Math.atan(.00076 * f) + 3.5 * Math.atan(Math.pow(f / 7500, 2)); }
    this.b = new Uint8Array(H + 1); this.oct = new Float32Array(H + 1); this.nb = 0; for (i = 0; i <= H; i++) { this.b[i] = Math.min(24, Math.floor(bark(i * sr / N))); this.oct[i] = Math.log2(Math.max(20, i * sr / N) / 3200); if (this.b[i] + 1 > this.nb) this.nb = this.b[i] + 1; }
    var nb = this.nb; this.E = new Float64Array(nb); this.T = new Float64Array(nb); this.S = new Float64Array(nb); this.bits = new Float32Array(nb); this.cnt = new Float32Array(nb); for (i = 0; i <= H; i++) this.cnt[this.b[i]]++;
    // the ear hears bass and the very top less well: how much louder a band must be to matter (dB). Dark and Bright lean it one way
    this.ath = [0, 1, 2].map(function (w) { var o = new Float64Array(nb); for (var k = 0; k < nb; k++) { var z = k - 12; o[k] = w === 1 ? 0 : w === 0 ? Math.max(0, z) * 2.6 - Math.max(0, -z) * .4 : Math.max(0, -z) * 2.6 - Math.max(0, z) * 1.4; } return o; });
    this.st = new D.Stft(N, 4, function (re, im) { me.frame(re, im); });
  }
  Codec.prototype.frame = function (re, im) {
    var N = this.N, H = N / 2, b = this.b, nb = this.nb, E = this.E, S = this.S, bits = this.bits, r = this.rnd, i, k, m, hop = N / 4, dtF = hop / this.sr;
    // a lost packet that is filled in: the last good magnitudes, each bin going on at its own pitch
    this.rg += ((this.rep ? 1 : 0) - this.rg) * .7;
    for (i = 1; i < H; i++) { var p = Math.atan2(im[i], re[i]); if (!this.rep) { m = Math.sqrt(re[i] * re[i] + im[i] * im[i]); var dp = p - this.lp[i] - TAU * i * hop / N; dp -= TAU * Math.round(dp / TAU); this.kept[i] += (m - this.kept[i]) * .6; this.kw[i] = TAU * i * hop / N + dp; this.kp[i] = p; } this.lp[i] = p; if (this.rg > .01) { this.kp[i] = (this.kp[i] + (this.rep ? this.kw[i] : 0)) % TAU; if (this.rep) this.kept[i] *= .985; re[i] = re[i] * (1 - this.rg) + this.kept[i] * Math.cos(this.kp[i]) * this.rg; im[i] = im[i] * (1 - this.rg) + this.kept[i] * Math.sin(this.kp[i]) * this.rg; } }
    var L = this.loss; if (L <= .001) return;
    // Loss starts in a narrow strip near 3 kHz and spreads; past three quarters it is everywhere
    var half = L < .75 ? .25 + 7 * Math.pow(L / .75, 1.5) : 99, tot = 1e-12, ei = 0, eo = 0; for (k = 0; k < nb; k++) E[k] = 0;
    for (i = 1; i < H; i++) { m = re[i] * re[i] + im[i] * im[i]; E[b[i]] += m; tot += m; }
    var sm = Math.min(1, dtF * 2.2 * Math.pow(140, this.speed)); this.age += dtF; var renew = this.age > .32 * Math.pow(.02, this.speed);
    if (this.mode < 1.5) {
      if (renew) {
        this.age = 0; var hide = .012 * Math.pow(12, L); for (k = 0; k < nb; k++) { var t = 0; for (var j = 0; j < nb; j++) t += E[j] * Math.pow(10, -(j < k ? (k - j) * 1 : (j - k) * 2.5)); this.T[k] = t * hide + tot * 1e-6; }
        // the bits, one at a time, to the band that stands highest above its threshold (6 dB for each bit it already has); a little luck in it
        var ath = this.ath[Math.round(this.weight)], pool = Math.round(2 + 30 * Math.pow(1 - L, 1.5)), n; for (k = 0; k < nb; k++) { bits[k] = 0; S[k] = E[k] > this.T[k] ? 10 * Math.log10(E[k] / this.T[k] + 1e-9) + 4 * Math.log10(E[k] / tot + 1e-9) - ath[k] + (r() - .5) * 9 * (.3 + L) - this.dark * k * 1.2 : -99; }
        for (n = 0; n < pool; n++) { var top = -60, w = -1; for (k = 0; k < nb; k++) if (S[k] > top) { top = S[k]; w = k; } if (w < 0) break; bits[w]++; S[w] -= 6; }
      }
      for (i = 1; i < H; i++) {
        k = b[i]; var o = Math.abs(this.oct[i]) - half, a = o < 0 ? 1 : o > .3 ? 0 : 1 - o / .3; m = Math.sqrt(re[i] * re[i] + im[i] * im[i]); ei += m * m; if (a <= 0) { this.hm[i] = m; eo += m * m; continue; }
        var q = 0, step; if (bits[k] > 0) { step = Math.sqrt(E[k] / this.cnt[k]) * 3.2 / Math.pow(2, bits[k] * .5); q = Math.round(Math.pow(m / step, .75) - .05); q = q > 0 ? Math.pow(q, 1.3333) * step : 0; }
        if (this.mode < .5) q = Math.max(0, m - Math.min(m, q)) ; this.hm[i] += (q - this.hm[i]) * (q > this.hm[i] ? Math.min(1, sm * 3) : sm); q = this.hm[i]; var x = 1 + ((m > 1e-9 ? q / m : 0) - 1) * a;
        if (m > 1e-9) { x = Math.min(x, 60); re[i] *= x; im[i] *= x; } eo += m * m * x * x;
      }
    } else {
      // Jitter: the clock is unsteady. Every bin's phase and the whole frame's timing are off by a new amount each time
      if (renew) { this.age = 0; this.tj = (r() - .5) * L * L * .006 * this.sr; for (i = 1; i < H; i++) this.jt[i] = (r() + r() - 1) * Math.PI * Math.min(1, L * 1.6); }
      var g = Math.min(1, sm * 4); for (i = 1; i < H; i++) { o = Math.abs(this.oct[i]) - half; a = o < 0 ? 1 : o > .3 ? 0 : 1 - o / .3; if (a <= 0) continue; this.jp[i] += (this.jt[i] - this.jp[i]) * g; var f = (this.jp[i] + (r() - .5) * 2 * L * L + TAU * i * this.tj / N) * a, c = Math.cos(f), s = Math.sin(f), X = re[i]; re[i] = X * c - im[i] * s; im[i] = X * s + im[i] * c; }
      ei = eo = 1;
    }
    this.ein += (ei - this.ein) * .06; this.eout += (eo - this.eout) * .06;
  };
  // reverb of the early digital kind: short all-passes, six lines round and round, at half the sample rate and in coarse numbers, cut towards zero,
  // so a tail breaks up and stops instead of fading for ever
  function Verb(sr) {
    var k = sr / 48000, me = this; this.d = [1117, 1361, 1523, 1777, 1949, 2213].map(function (n) { n = Math.round(n * k); return { b: new Float32Array(n), n: n, i: 0, z: 0 }; }); this.ap = [113, 191, 307, 419].map(function (n) { n = Math.round(n * k); return { l: new Float32Array(n), r: new Float32Array(n), n: n, i: 0 }; }); this.v = new Float32Array(6); this.fb = .8; this.damp = .35; this.half = 0; this.a = this.b = this.na = this.nb = 0; this.xl = this.xr = 0; this.wide = 1; this.sr = sr;
  }
  Verb.prototype.set = function (decay, dark) { var t = .25 * Math.pow(60, decay); this.fb = Math.pow(10, -3 * .07 / t); this.damp = .3 + (dark ? .3 : 0); };
  Verb.prototype.run = function (l, r) {
    this.xl += l * .5; this.xr += r * .5; if (this.half ^= 1) { this.a = this.na; this.b = this.nb; return; }
    var x = this.xl, y = this.xr, i, t; this.xl = this.xr = 0; for (i = 0; i < 4; i++) { var p = this.ap[i], u = p.l[p.i], w = p.r[p.i], g = .62; t = x + u * -g; p.l[p.i] = t; x = u + t * g; t = y + w * -g; p.r[p.i] = t; y = w + t * g; if (++p.i >= p.n) p.i = 0; }
    var s = 0, v = this.v, L = 0, R = 0; for (i = 0; i < 6; i++) { v[i] = this.d[i].b[this.d[i].i]; s += v[i]; } s /= 3;
    for (i = 0; i < 6; i++) { var q = this.d[i]; t = (v[i] - s) * this.fb; q.z += (t - q.z) * (1 - this.damp); t = Math.trunc(q.z * 6000) / 6000; q.b[q.i] = t + (i % 2 ? y : x) * .5; if (++q.i >= q.n) q.i = 0; if (i % 2) R += v[i] * (i % 4 === 1 ? 1 : -1); else L += v[i] * (i % 4 ? -1 : 1); }
    var mid = (L + R) * .5, sd = (L - R) * .5 * this.wide; var na = (mid + sd) * .9, nb = (mid - sd) * .9; this.a = (this.na + na) * .5; this.b = (this.nb + nb) * .5; this.na = na; this.nb = nb;
  };
  var SLOPE = [1, 2, 8];

  F.define({ id: "badconnection", name: "Bad Connection", group: "pedal", about: "Squeezes the sound into too few numbers, like a music file made far too small, and loses parts of it on the way.", ins: IN, outs: OUT,
    params: [{ id: "global", name: "Everything", def: .9 }, { id: "loss", name: "Loss", def: .6 }, { id: "speed", name: "Speed", def: .5 }, { id: "mode", name: "Kind of loss", opts: ["What was thrown away", "What is left", "Unsteady clock"], def: 1 }, { id: "packets", name: "Packets", opts: ["Repeat", "Clean", "Lost"], def: 1 },
      { id: "filter", name: "Filter", def: 0 }, { id: "freq", name: "Frequency", min: 80, max: 10000, def: 1000, curve: "log", unit: "Hz" }, { id: "slope", name: "Slope", opts: ["Gentle", "Medium", "Steep"], def: 1 }, { id: "verb", name: "Reverb", def: .2 },
      { id: "gate", name: "Gate level", def: .5 }, { id: "freezer", name: "Live or frozen", def: 1 }, { id: "decay", name: "Reverb length", def: .5 }, { id: "threshold", name: "Limiter starts at", def: 1 }, { id: "autogain", name: "Even out the level", def: .5 }, { id: "lossgain", name: "Gain (half way: none)", def: .5, fmt: function (v) { var d = Math.round((v - .5) * 72); return (d > 0 ? "+" : "") + d + " dB"; } }, { id: "weighting", name: "Which sounds are kept", opts: ["Dark", "Neutral", "Bright"], def: 1 },
      onoff("miso", "Mono in, stereo out"), onoff("spread", "Spread left and right"), onoff("trails", "Tail after switching off"), onoff("latch", "Holding a switch keeps it on", 1), { id: "prepost", name: "Reverb goes", opts: ["First", "Last"], def: 0, ui: "select" }, onoff("slow", "Slow and dark"), onoff("invert", "Filter inside out"), onoff("allwet", "Undelayed clean sound")]
      .concat(rampParams([["filter", "Filter"], ["freq", "Frequency"], ["speed", "Speed"], ["loss", "Loss"], ["verb", "Reverb"]], false), [{ id: "dry", name: "Clean sound allowed", opts: ["On", "Off"], ui: "hide" }]),
    buttons: ["freeze", "bypass"],
    create: function (sr, env) {
      var on = true, og = 1, fr = 0, gate = false, R = new Ramp(43), rnd = D.Rnd(31), ln = new D.Line(sr, .4), dl = new D.Line(sr, .3), fz = [new D.Freeze(sr), new D.Freeze(sr)], tgt = [new D.Freeze(sr), new D.Freeze(sr)], fg = 0, ft = 0, vb = new Verb(sr), quick = [new Codec(sr, 1024, 5), new Codec(sr, 1024, 5)], slow = [new Codec(sr, 4096, 5), new Codec(sr, 4096, 5)], cds = quick, was = -1, cf = 1;
      var fl = [[], []], fh = [[], []], i, c, pt = 0, lost = [0, 0], pg = [1, 1], lim = 1, gg = 1, ge = 0, ag = 1, cnt = 0, Gs = new D.Smooth(sr, .03), Vs = new D.Smooth(sr, .03), Fs = new D.Smooth(sr, .03), lg = new D.Smooth(sr, .03), lpz = [0, 0], hpz = [0, 0], lastRamp = -1, pending = 0, latch = 1, pre = 0, ff = -1, fq = -1, fs = -1, side = 0, at = 0;
      for (c = 0; c < 2; c++) for (i = 0; i < 8; i++) { fl[c].push(new Bq()); fh[c].push(new Bq()); }
      // sharper and more ringing with each slope; 16th-order Butterworth for the steep one with its last stage pushed up
      function shape(lo, hi, sl, inv) { var n = SLOPE[sl]; for (var c = 0; c < 2; c++) for (var i = 0; i < n; i++) { var q = sl === 1 ? (i ? 1.9 : .6) : i === n - 1 ? 7 : 1 / (2 * Math.cos(Math.PI * (2 * i + 1) / 32)); fl[c][i].set(sr, inv ? "hp" : "lp", hi, q); fh[c][i].set(sr, inv ? "lp" : "hp", lo, q); } }
      function grab(k, now) { for (var c = 0; c < 2; c++) { k[c].catch(ln, c ? ln.R : ln.L, ln.w); if (now) { fz[c].mag.set(k[c].mag); fz[c].w.set(k[c].w); fz[c].ph.set(k[c].ph); fz[c].on = true; fz[c].c = fz[c].h; } } }
      return { process: function (I, O, P, n, T) {
        if (P.ramp !== lastRamp) { lastRamp = P.ramp; R.start(); } R.step(P, n / sr); latch = P.latch;
        var G = Math.sqrt(P.global), loss = R.at(P, P.r_loss, P.loss) * G, speed = R.at(P, P.r_speed, P.speed), fil = R.at(P, P.r_filter, P.filter) * G, vr = R.at(P, P.r_verb, P.verb), fc = P.r_freq > .5 ? 80 * Math.pow(125, R.at(P, 1, Math.log(P.freq / 80) / Math.log(125))) : P.freq, aw = P.allwet > .5, sl = Math.round(P.slope), pk = Math.round(P.packets), S = P.slow > .5 ? 1 : 0, spread = P.spread > .5, inv = P.invert > .5, post = P.prepost > .5, noDry = P.dry > .5, miso = P.miso > .5;
        if (S !== was) { if (was < 0) { was = S; cds = S ? slow : quick; } else if (cf <= 0) { was = S; cds = S ? slow : quick; } }
        for (c = 0; c < 2; c++) { var K = cds[c]; K.loss = loss; K.speed = S ? speed * .7 : speed; K.mode = Math.round(P.mode); K.weight = P.weighting; K.dark = S; }
        var w = 6.5 * Math.pow(1 - fil, 1.4) + .12, f0 = Math.max(15, fc * Math.pow(2, -w)), f1 = Math.min(sr * .45, fc * Math.pow(2, w)), lo = 1 - Math.exp(-TAU * f0 / sr), hi6 = 1 - Math.exp(-TAU * f1 / sr), N = SLOPE[sl], ks = sl + (inv ? 3 : 0);
        if (fil !== ff || fc !== fq || ks !== fs) { ff = fil; fq = fc; fs = ks; if (sl) shape(f0, f1, sl, inv); }
        vb.set(P.decay, S); vb.wide = spread ? 1 + 1.2 * vr : .5; Gs.to(Math.min(1, P.global * 3.5)); Vs.to(aw ? 1 : vr * (.4 + .6 * G)); Fs.to(fil > .004 ? 1 : 0); lg.to(Math.pow(10, (P.lossgain - .5) * 72 / 20));
        var th = Math.pow(10, -(1 - P.threshold) * 36 / 20) * .9, gt = .0015 * Math.pow(170, P.gate), e = cds[0], want = Math.sqrt((e.ein + 1e-9) / (e.eout + 1e-9)); ag += (Math.pow(clamp(want, .25, 6), loss > .001 ? P.autogain * 1.0 : 0) - ag) * .03; var lat = e.N;
        // slushy: the frozen sound is fetched again and again, and turns into the new one; solid: it stays
        if (pending) { grab(tgt, true); pending = 0; ft = 0; } var every = 1.6 * Math.pow(.05, speed) * sr; if (fr === 1) { ft += n; if (ft > every && ft > 2000) { ft = 0; at = ln.w; side = 1; tgt[0].catch(ln, ln.L, at); } else if (side) { side = 0; tgt[1].catch(ln, ln.R, at); tgt[0].got = tgt[1].got = true; }
          for (c = 0; c < 2; c++) if (tgt[c].got) { var A = fz[c].mag, B = tgt[c].mag, a1 = Math.min(1, n / every * 3); for (i = cnt & 1; i < A.length; i += 2) { A[i] += (B[i] - A[i]) * Math.min(.5, a1 * 2); if (B[i] > A[i] * .5) fz[c].w[i] = tgt[c].w[i]; } } }
        for (var s = 0; s < n; s++) {
          var x = I.L[s], y = I.R[s], x0 = x, y0 = y; if (miso) x = y = (x + y) * .5; dl.put(x, y); var xi = x, yi = y;
          og += ((on ? 1 : 0) - og) * 200 / sr; if (og < 1 && P.trails > .5) { x *= og; y *= og; }
          var V = Vs.run(), Vd = Math.cos(V * Math.PI / 2), Vw = Math.sin(V * Math.PI / 2); if (!post) { vb.run(x, y); x = x * Vd + vb.a * Vw; y = y * Vd + vb.b * Vw; }
          ln.put(x, y); fg += ((fr ? 1 : 0) - fg) * 90 / sr; if (fg > .001) { var fx = fz[0].run(), fy = fz[1].run(), ma = fg * Math.sin(P.freezer * Math.PI / 2), li = 1 - fg * (1 - Math.cos(P.freezer * Math.PI / 2)); x = x * li + fx * ma; y = y * li + fy * ma; }
          var fw = Fs.run(); if (fw > .001) for (c = 0; c < 2; c++) {
            var q = c ? y : x, u, h, l;
            if (N === 1) { lpz[c] += (q - lpz[c]) * hi6; hpz[c] += ((inv ? q : lpz[c]) - hpz[c]) * lo; u = inv ? hpz[c] + (q - lpz[c]) : lpz[c] - hpz[c]; }
            else if (inv) { l = q; h = q; for (i = 0; i < N; i++) { l = fh[c][i].run(l); h = fl[c][i].run(h); } u = l + h; } else { u = q; for (i = 0; i < N; i++) u = fl[c][i].run(fh[c][i].run(u)); if (N === 8) u *= .75; }
            u = q + (u - q) * fw; if (c) y = u; else x = u;
          }
          // packets of 20 to 300 ms; a bad patch tends to go on, as real ones do
          if (--pt <= 0) { pt = (.018 + .28 * Math.pow(1 - speed, 2)) * (.7 + .6 * rnd()) * sr; var bad = pk !== 1 && rnd() < (lost[0] || lost[1] ? .25 + .45 * loss : .04 + .5 * loss * loss + .12 * loss) && loss > .01, si = spread ? rnd() < .5 ? 1 : 2 : 3; lost[0] = bad && si & 1 ? 1 : 0; lost[1] = bad && si & 2 ? 1 : 0; if (pk === 0) { cds[0].rep = !!lost[0]; cds[1].rep = !!lost[1]; } else cds[0].rep = cds[1].rep = false; }
          if (pk === 1) { lost[0] = lost[1] = 0; cds[0].rep = cds[1].rep = false; }
          for (c = 0; c < 2; c++) pg[c] += ((pk === 2 && lost[c] ? 0 : 1) - pg[c]) * 700 / sr; x *= pg[0]; y *= pg[1];
          cf += ((S !== was ? -.02 : 1.02) - cf) * 500 / sr; var gc = clamp(cf, 0, 1); x = cds[0].st.run(x) * gc * ag; y = cds[1].st.run(y) * gc * ag;
          var gl = lg.run(); x *= gl; y *= gl; var pe = Math.max(Math.abs(x), Math.abs(y)) * lim; if (pe > th) lim *= Math.max(.6, th / pe); else lim += (1 - lim) * 5 / sr; x *= lim; y *= lim;
          pe = Math.max(Math.abs(x), Math.abs(y)); ge += (pe - ge) * (pe > ge ? 900 : 45) / sr; gg += ((gate && ge < gt ? 0 : 1) - gg) * 500 / sr; x *= gg; y *= gg;
          if (post) { vb.run(x, y); x = x * Vd + vb.a * Vw; y = y * Vd + vb.b * Vw; }
          // Everything near its bottom lets the clean sound back in, delayed to match; or, undelayed, the Reverb knob mixes it
          var g = Gs.run(), da, db; if (aw) { var mx = vr * Math.PI / 2, cd = noDry ? 0 : Math.cos(mx); x = x * Math.sin(mx) + xi * cd; y = y * Math.sin(mx) + yi * cd; } else { cd = noDry ? 0 : Math.sqrt(1 - g * g); x *= g; y *= g; if (cd > 1e-4) { x += dl.rd(dl.L, dl.w - 1 - lat) * cd; y += dl.rd(dl.R, dl.w - 1 - lat) * cd; } }
          var wet = P.trails > .5 ? 1 : og, thru = (1 - og) * (noDry ? 0 : 1); O.L[s] = x0 * thru + x * wet; O.R[s] = y0 * thru + y * wet;
        }
        if (++cnt >= 19) { cnt = 0; env.post({ on: on, freeze: fr, gate: gate, lost: [lost[0], lost[1]], bands: Array.from(cds[0].bits), loss: loss, mode: Math.round(P.mode) }); }
      }, message: function (m) {
        if (m.do === "stop") { fr = 0; return; }
        if (m.do === "freeze") { if (m.up) { if (latch < .5) fr = pre; } else if (m.hold) { fr = pre === 2 ? 1 : 2; if (!pre) pending = 0; } else { pre = fr; if (fr) fr = 0; else { fr = 1; pending = 1; } } }
        if (m.do === "bypass") { if (m.up) { if (latch < .5) gate = false; } else if (m.hold) { on = !on; gate = !gate; if (gate) on = true; } else { on = !on; if (on) R.start(); } }
      } };
    } });
  var X = { MODELS: MODELS, Codec: Codec }; globalThis.FxWear = X; if (typeof module === "object" && module.exports) module.exports = X;
})();
