// kit.js: a small drum kit made from oscillators and noise, so grooves can be heard without any samples.
//   MadeKit.play(ctx, "kick" | "snare" | "hat", when) -> { node, stop(t), source }    connect node; source fires "ended"
(function (G) {
  "use strict";
  var noise = new WeakMap();
  function hiss(ctx) {
    var b = noise.get(ctx); if (b) return b;
    b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); var d = b.getChannelData(0), s = 7;
    for (var i = 0; i < d.length; i++) { s = (Math.imul(s, 1103515245) + 12345) | 0; d[i] = (s >>> 8) / 8388608 - 1; }
    noise.set(ctx, b); return b;
  }
  function fall(ctx, from, level, t, secs) {
    var g = ctx.createGain(); g.gain.setValueAtTime(level, t); g.gain.exponentialRampToValueAtTime(.0005, t + secs); from.connect(g); return g;
  }
  function tone(ctx, hz, to, t, secs) {
    var o = ctx.createOscillator(); o.frequency.setValueAtTime(hz, t); o.frequency.exponentialRampToValueAtTime(to, t + .07); o.start(t); o.stop(t + secs); return o;
  }
  function wash(ctx, type, hz, t, secs) {
    var s = ctx.createBufferSource(), f = ctx.createBiquadFilter(); s.buffer = hiss(ctx); f.type = type; f.frequency.value = hz; s.connect(f); s.start(t); s.stop(t + secs); return { s: s, f: f };
  }
  G.MadeKit = {
    pieces: ["kick", "snare", "hat"],
    play: function (ctx, piece, t) {
      var out = ctx.createGain(), src = [], n, o;
      if (piece === "kick") { o = tone(ctx, 150, 48, t, .32); fall(ctx, o, .9, t, .3).connect(out); src = [o]; }
      else if (piece === "snare") { n = wash(ctx, "highpass", 1400, t, .2); o = tone(ctx, 240, 180, t, .2); fall(ctx, o, .3, t, .12).connect(out); fall(ctx, n.f, .4, t, .18).connect(out); src = [n.s, o]; }
      else if (piece === "hat") { n = wash(ctx, "highpass", 8000, t, .07); fall(ctx, n.f, .28, t, .06).connect(out); src = [n.s]; }
      else return null;
      return { node: out, source: src[0], stop: function (at) { src.forEach(function (x) { try { x.stop(at); } catch (e) {} }); } };
    }
  };
})(globalThis);
