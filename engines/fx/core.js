// core.js: one engine for the pedal pages (Texture Pedal, Patch Grid): modules joined by cables, run in one AudioWorklet.
// The same file runs in three places: the page, the worklet (addModule), and node (tests). Module files do too: they call
// FxCore.define(...) at the top level and must not touch window or document. Format, units and who owns what: MODULES.md.
//   FxCore.define(def)                 add a module type          FxCore.types[id], FxCore.list()
//   new FxCore.Graph(sr, post)         .set(patch) .amount(from, to, amt) .param(node, id, v) .send(node, msg) .transport({bpm, playing, beat}) .process(inL, inR, outL, outR)
//   FxCore.render(patch, inL, inR, sr, { bpm, at: [[seconds, fn(graph)]] }) -> [L, R]      offline, for tests
//   FxCore.node(ctx, files) -> Promise of an AudioWorkletNode with .set .amount .param .send .transport .watch .kill and .onpost(node, msg)
(function (G) {
  "use strict";
  if (G.FxCore) return;
  var B = 128, types = {}, F = G.FxCore = { BLOCK: B, types: types };
  F.define = function (d) {
    if (!d.id || typeof d.create !== "function") throw new Error("FxCore.define needs id and create");
    types[d.id] = Object.assign({ name: d.id, group: "other", ins: [], outs: [], params: [] }, d); return types[d.id];
  };
  F.list = function () { return Object.keys(types).map(function (k) { return types[k]; }); };
  // a parameter's place 0..1 along its range, and back (curve "log" for times and frequencies; opts: a menu, its value is the index)
  F.toPos = function (p, v) { return p.max === p.min ? 0 : p.curve === "log" ? Math.log(v / p.min) / Math.log(p.max / p.min) : (v - p.min) / (p.max - p.min); };
  F.fromPos = function (p, x) { x = Math.max(0, Math.min(1, x)); var v = p.curve === "log" ? p.min * Math.pow(p.max / p.min, x) : p.min + (p.max - p.min) * x; return p.step ? Math.round(v / p.step) * p.step : v; };
  function norm(p) { if (p.opts) return Object.assign({ min: 0, max: p.opts.length - 1, step: 1, def: 0 }, p); return Object.assign({ min: 0, max: 1, def: 0 }, p); }
  F.param = function (type, id) { var d = types[type], p = d && d.params.filter(function (x) { return x.id === id; })[0]; return p ? norm(p) : null; };

  F.define({ id: "in", name: "Input", group: "io", outs: [{ id: "L" }, { id: "R" }], create: function () { return { process: function () {} }; } });
  F.define({ id: "out", name: "Output", group: "io", ins: [{ id: "L" }, { id: "R", normal: "L" }], create: function () { return { process: function () {} }; } });

  function Graph(sr, post) {
    this.sr = sr; this.post = post || function () {}; this.nodes = {}; this.order = []; this.T = { sr: sr, bpm: 100, playing: true, beat: 0, time: 0 };
    this.zero = new Float32Array(B); this.gain = 1; this.next = null; this.bad = {};
  }
  Graph.prototype = {
    // patch: { nodes: [{ id, type, params: {}, bypass }], cables: [{ from: [node, port], to: [node, port | "p:param"], amt }] }
    // A node with an id and type already playing keeps its state (its tails go on). The change is made at silence, 5 ms down and up.
    set: function (patch) { this.next = patch; if (!this.order.length) this.swap(); },
    swap: function () {
      var g = this, patch = this.next, old = this.nodes, N = {}; this.next = null; this.bad = {};
      patch.nodes.forEach(function (n) {
        var d = types[n.type]; if (!d) { g.post(n.id, { missing: n.type }); return; }
        var o = old[n.id], keep = o && o.def === d, x = keep ? o : { id: n.id, def: d, O: {}, I: {}, P: {}, base: {}, mix: {} };
        x.bypass = !!n.bypass; x.cv = []; x.src = {};
        if (!keep) {
          d.outs.forEach(function (p) { x.O[p.id] = new Float32Array(B); }); d.ins.forEach(function (p) { x.mix[p.id] = new Float32Array(B); });
          x.spec = {}; d.params.forEach(function (p) { x.spec[p.id] = norm(p); });
          x.inst = d.create(g.sr, { post: function (m) { g.post(n.id, m); }, block: B });
        }
        d.params.forEach(function (p) { var v = n.params && n.params[p.id]; x.base[p.id] = v == null ? (keep ? x.base[p.id] : x.spec[p.id].def) : +v; });
        N[n.id] = x;
      });
      Object.keys(old).forEach(function (k) { if (N[k] !== old[k] && old[k].inst.free) old[k].inst.free(); });
      var cables = (patch.cables || []).filter(function (c) { return N[c.from[0]] && N[c.to[0]] && N[c.from[0]].O[c.from[1]]; });
      // sources first; a cable that closes a circle reads the block before (128 samples late), through tanh so it cannot run away
      var done = {}, open = {}, order = [];
      function visit(id) { if (done[id]) return; open[id] = 1; cables.forEach(function (c) { if (c.to[0] !== id) return; if (c.from[0] === id || (open[c.from[0]] && !done[c.from[0]])) c = null; else visit(c.from[0]); }); done[id] = 1; open[id] = 0; order.push(id); }
      patch.nodes.forEach(function (n) { if (N[n.id]) visit(n.id); });
      var at = {}; order.forEach(function (id, i) { at[id] = i; });
      cables.forEach(function (c) {
        var x = N[c.to[0]], e = { c: c, b: N[c.from[0]].O[c.from[1]], amt: c.amt == null ? 1 : +c.amt, goal: c.amt == null ? 1 : +c.amt, back: at[c.from[0]] >= at[c.to[0]] };
        if (c.to[1].slice(0, 2) === "p:") { e.p = c.to[1].slice(2); if (x.spec[e.p]) x.cv.push(e); } else if (x.mix[c.to[1]]) (x.src[c.to[1]] = x.src[c.to[1]] || []).push(e);
      });
      // the block-late copy of an output that feeds back is the output's own buffer: it is only overwritten when its module runs
      this.nodes = N; this.order = order.map(function (id) { return N[id]; });
    },
    param: function (id, k, v) { var n = this.nodes[id]; if (n && n.spec[k]) n.base[k] = +v; if (this.next) this.next.nodes.forEach(function (x) { if (x.id === id) (x.params = x.params || {})[k] = +v; }); },
    // one cable's amount while it plays, with no new patch: it slides there in about 20 ms
    amount: function (from, to, v) {
      function same(c) { return c.from[0] === from[0] && c.from[1] === from[1] && c.to[0] === to[0] && c.to[1] === to[1]; }
      var n = this.nodes[to[0]]; if (!isFinite(v)) return;
      if (n) (to[1].slice(0, 2) === "p:" ? n.cv : n.src[to[1]] || []).forEach(function (e) { if (same(e.c)) e.goal = +v; });
      if (this.next) (this.next.cables || []).forEach(function (c) { if (same(c)) c.amt = +v; });
    },
    bypass: function (id, on) { var n = this.nodes[id]; if (n) n.bypass = !!on; },
    send: function (id, m) { var n = this.nodes[id]; if (n && n.inst.message) n.inst.message(m); },
    transport: function (t) { Object.assign(this.T, t); },
    // on: 24 times a second post("", { live: { node: { param: place 0..1, may pass the ends } }, outs: { node: { output: value } } }) for what cables move
    watch: function (on) { this.live = !!on; this.since = 0; },
    gather: function (x) {
      var I = x.I, z = this.zero;
      x.def.ins.forEach(function (p) {
        var s = x.src[p.id]; if (!s) { I[p.id] = p.normal ? I[p.normal] : z; return; }
        if (s.length === 1 && s[0].amt === 1 && s[0].goal === 1 && !s[0].back) { I[p.id] = s[0].b; return; }
        var m = x.mix[p.id]; m.fill(0); for (var k = 0; k < s.length; k++) { var b = s[k].b, a = s[k].amt, d = (slide(s[k]) - a) / B, i; if (s[k].back) for (i = 0; i < B; i++) m[i] += Math.tanh(b[i] * (a + d * i)); else for (i = 0; i < B; i++) m[i] += b[i] * (a + d * i); }
        I[p.id] = m;
      });
      var P = x.P, k, j; for (k in x.spec) P[k] = x.base[k];
      if (x.cv.length) {
        var pos = {}; for (j = 0; j < x.cv.length; j++) { var e = x.cv[j], t = 0; for (var i = 0; i < B; i++) t += e.b[i]; if (pos[e.p] == null) pos[e.p] = F.toPos(x.spec[e.p], x.base[e.p]); pos[e.p] += t / B * slide(e); }
        for (k in pos) P[k] = F.fromPos(x.spec[k], pos[k]);
        if (this.tell) this.tell[x.id] = pos;
      }
    },
    process: function (iL, iR, oL, oR) {
      var i, k, self = this, step = B / (.005 * this.sr), out = []; this.tell = null; if (this.live && (this.since += B) > this.sr / 24) { this.since = 0; this.tell = {}; }
      if (this.next && this.gain <= 0) this.swap();
      for (var q = 0; q < this.order.length; q++) {
        var x = this.order[q], t = x.def.id; if (this.bad[x.id]) continue;
        if (t === "in") { x.O.L.set(iL || this.zero); x.O.R.set(iR || iL || this.zero); continue; }
        this.gather(x); if (t === "out") { out.push(x.I); continue; }
        if (x.bypass) { x.def.outs.forEach(function (p, n) { var a = x.def.ins[n]; if (a && a.type !== "cv" && p.type !== "cv") x.O[p.id].set(x.I[a.id]); else x.O[p.id].fill(0); }); continue; }
        try { x.inst.process(x.I, x.O, x.P, B, this.T); } catch (err) { this.fail(x, String(err)); continue; }
        for (k in x.O) if (!isFinite(x.O[k][0]) || !isFinite(x.O[k][B - 1])) { self.fail(x, "not a number"); break; }
      }
      oL.fill(0); oR.fill(0); for (k = 0; k < out.length; k++) for (i = 0; i < B; i++) { oL[i] += out[k].L[i]; oR[i] += out[k].R[i]; }
      var g0 = this.gain, g1 = this.next ? Math.max(0, g0 - step) : Math.min(1, g0 + step); this.gain = g1;
      for (i = 0; i < B; i++) { var g = g0 + (g1 - g0) * i / B; oL[i] = lim(oL[i] * g); oR[i] = lim(oR[i] * g); }
      if (this.tell) { var outs = {}; this.order.forEach(function (x) { x.def.outs.forEach(function (p) { if (p.type === "cv") (outs[x.id] = outs[x.id] || {})[p.id] = x.O[p.id][B - 1]; }); }); this.post("", { live: this.tell, outs: outs }); this.tell = null; }
      this.T.time += B; if (this.T.playing) this.T.beat += B / this.sr * this.T.bpm / 60;
    },
    // a module that breaks is silenced and reported, the rest plays on
    fail: function (x, why) { this.bad[x.id] = why; for (var k in x.O) x.O[k].fill(0); this.post(x.id, { error: why }); }
  };
  function slide(e) { if (e.amt !== e.goal) { e.amt += (e.goal - e.amt) * .4; if (Math.abs(e.goal - e.amt) < 1e-4) e.amt = e.goal; } return e.amt; }
  // straight to .8, then bends; never past 1
  function lim(v) { if (!(v > -1e6 && v < 1e6)) return 0; var a = v < 0 ? -v : v; return a <= .8 ? v : (v < 0 ? -1 : 1) * (.8 + .2 * Math.tanh((a - .8) / .2)); }
  F.Graph = Graph;

  F.render = function (patch, inL, inR, sr, o) {
    o = o || {}; var g = new Graph(sr, o.post), n = inL.length, L = new Float32Array(n), R = new Float32Array(n), a = new Float32Array(B), b = new Float32Array(B), x = new Float32Array(B), y = new Float32Array(B), ev = (o.at || []).slice(); g.set(patch); if (o.bpm) g.transport({ bpm: o.bpm });
    for (var p = 0; p + B <= n; p += B) { while (ev.length && ev[0][0] * sr <= p) ev.shift()[1](g); a.set(inL.subarray(p, p + B)); b.set((inR || inL).subarray(p, p + B)); g.process(a, b, x, y); L.set(x, p); R.set(y, p); }
    return [L, R];
  };

  var here = G.document && G.document.currentScript ? G.document.currentScript.src : "", loads = typeof WeakMap === "function" ? new WeakMap() : null;
  F.node = function (ctx, files) {
    if (!ctx.audioWorklet) return Promise.reject(new Error("This browser cannot run these effects (no AudioWorklet)."));
    var L = loads.get(ctx); if (!L) { L = {}; loads.set(ctx, L); }
    var chain = [here || "/apps/shared/fx/core.js"].concat(files || []).reduce(function (p, f) { return p.then(function () { return L[f] || (L[f] = ctx.audioWorklet.addModule(f)); }); }, Promise.resolve());
    return chain.then(function () {
      var n = new AudioWorkletNode(ctx, "fx-graph", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 2, channelCountMode: "explicit" });
      n.set = function (p) { n.port.postMessage({ set: p }); }; n.param = function (id, k, v) { n.port.postMessage({ param: [id, k, v] }); }; n.amount = function (from, to, v) { n.port.postMessage({ amount: [from, to, v] }); }; n.bypass = function (id, on) { n.port.postMessage({ bypass: [id, on] }); };
      n.send = function (id, m, transfer) { n.port.postMessage({ send: [id, m] }, transfer || []); }; n.transport = function (t) { n.port.postMessage({ transport: t }); }; n.watch = function (on) { n.port.postMessage({ watch: !!on }); };
      n.kill = function () { n.port.postMessage({ kill: 1 }); n.disconnect(); }; n.port.onmessage = function (e) { if (n.onpost) n.onpost(e.data[0], e.data[1]); }; return n;
    });
  };
  if (typeof G.registerProcessor === "function") {
    G.registerProcessor("fx-graph", class extends G.AudioWorkletProcessor {
      constructor() {
        super(); this.g = new Graph(G.sampleRate, (id, m) => this.port.postMessage([id, m])); this.live = true;
        this.port.onmessage = e => { const m = e.data, g = this.g; if (m.set) g.set(m.set); if (m.param) g.param(...m.param); if (m.amount) g.amount(...m.amount); if (m.bypass) g.bypass(...m.bypass); if (m.send) g.send(...m.send); if (m.transport) g.transport(m.transport); if (m.watch != null) g.watch(m.watch); if (m.kill) this.live = false; };
      }
      process(I, O) { const i = I[0] || [], o = O[0]; this.g.process(i[0], i[1], o[0], o[1] || new Float32Array(B)); return this.live; }
    });
  }
  if (typeof module === "object" && module.exports) module.exports = F;
})(globalThis);
