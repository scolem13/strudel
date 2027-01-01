//
//   opts.extras   unset / "" = none (the drummer plays exactly the notes it always did)   "some" = about one in eight bars   "more" = about one in four
//   BandDrumExtras.IDEAS -> { swing, beat, latin }: [{ id, label, bars, w, when?(evs, ctx), play(evs, k, ctx, A) -> evs }]
//   The first event of a bar that has one carries .idea = its label (the Choruses panel marks those bars).
//
// The extras are this site's own, after things drummers commonly do; the places and chances are guesses, not yet heard.
(function (global) {
  "use strict";
  var T = 1 / 3, D = global.BandDrums; if (!D || !D.create || D.withExtras) return;
  function rngOf(a) { return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function near(e, p) { return Math.abs(e.pos - p) < 0.05; }
  function has(evs, re, p) { return evs.some(function (e) { return re.test(e.piece || "") && (p == null || near(e, p)); }); }
  function without(evs, re, test) { return evs.filter(function (e) { return !(re.test(e.piece || "") && (!test || test(e))); }); }
  function turn(evs, re, to, test) { return evs.map(function (e) { return re.test(e.piece || "") && (!test || test(e)) ? Object.assign({}, e, { piece: to }) : e; }); }
  // hits: [pos, piece, vel]; a hit already there on that piece stays as it is. Sixteenths and triplets are not swung.
  function add(evs, hits) {
    hits.forEach(function (h) { if (evs.some(function (e) { return e.piece === h[1] && near(e, h[0]) && (e.vel || 0) >= 0.3; })) return;
      var e = { pos: h[0], piece: h[1], vel: h[2] }, f = h[0] * 2; if (Math.abs(f - Math.round(f)) > 0.01) { e.straight = true; if (Math.abs(h[0] * 4 - Math.round(h[0] * 4)) < 0.01) e.six = true; } evs = evs.concat([e]); });
    return evs;
  }
  var BEATCYM = /^(ride|hatClosed)$/, KICK = /^kick$/, HAT = /^hat(Closed|Open)$/, onBeat = function (e) { return near(e, Math.round(e.pos)); };
  function loud(ctx) { return (ctx.intensity == null ? 0.5 : ctx.intensity) >= 0.55; }
  function openAt(evs, p) { var had = evs.some(function (e) { return HAT.test(e.piece || "") && near(e, p); }); return had ? turn(evs, HAT, "hatOpen", function (e) { return near(e, p); }) : add(evs, [[p, "hatOpen", 0.42]]); }
  var IDEAS = {
    swing: [
      { id: "click4", label: "Cross-stick on 4", bars: 2, w: 4, when: function (evs) { return !has(evs, /^rim$/); }, play: function (evs) { return add(evs, [[3, "rim", 0.42]]); } },
      { id: "answer", label: "Snare and kick answer each other", bars: 2, w: 4, play: function (evs, k) { return add(evs, k ? [[0.5, "snare", 0.34], [1.5, "kick", 0.4], [3.5, "snare", 0.4]] : [[1.5, "snare", 0.34], [2.5, "kick", 0.42]]); } },
      { id: "three", label: "Threes across the bar", bars: 2, w: 2, play: function (evs, k) { return add(evs, k ? [[0.5, "snare", 0.32], [2, "snare", 0.32], [3.5, "snare", 0.42]] : [[0, "snare", 0.3], [1.5, "snare", 0.32], [3, "snare", 0.32]]); } },
      { id: "trip", label: "Triplet into the next bar", bars: 1, w: 3, when: function (evs, ctx) { return !(ctx.tempo > 190); }, play: function (evs) { return add(evs, [[3, "snare", 0.32], [3 + T, "snare", 0.36], [3 + 2 * T, "kick", 0.42]]); } },
      { id: "chords", label: "Plays with the chords", bars: 1, w: 4, when: function (evs, ctx) { return (ctx.compBar || []).some(function (e) { return e && e.pos > 0.4 && e.pos < 4; }); },
        play: function (evs, k, ctx) { return add(evs, ctx.compBar.filter(function (e) { return e && e.pos > 0.4 && e.pos < 4; }).slice(0, 3).map(function (e, i) { return [Math.round(e.pos * 2) / 2, i % 2 ? "kick" : "snare", 0.4]; }).filter(function (h) { return h[0] < 4; })); } },
      { id: "splash", label: "Hi-hat opens on the and of 4", bars: 1, w: 2, play: function (evs) { return openAt(evs, 3.5); } },
      { id: "quarters", label: "Ride in plain quarters", bars: 2, w: 3, when: function (evs) { return has(evs, BEATCYM, 1.5) || has(evs, BEATCYM, 3.5); }, play: function (evs) { return without(evs, BEATCYM, function (e) { return !onBeat(e); }); } },
      { id: "bell", label: "Ride bell on 1 and 3", bars: 2, w: 2, when: function (evs, ctx) { return loud(ctx) && has(evs, /^ride$/, 2); }, play: function (evs) { return turn(evs, /^ride$/, "rideBell", function (e) { return near(e, 0) || near(e, 2); }); } }],
    beat: [
      { id: "open4", label: "Hi-hat opens on the and of 4", bars: 1, w: 4, play: function (evs) { return openAt(evs, 3.5); } },
      { id: "open24", label: "Hi-hat opens before 3 and 1", bars: 2, w: 2, when: function (evs, ctx) { return loud(ctx) && has(evs, HAT, 1.5); }, play: function (evs) { return openAt(openAt(evs, 1.5), 3.5); } },
      { id: "kicks", label: "More kick", bars: 2, w: 4, play: function (evs, k) { var free = [2.5, 3.5, 1.5].filter(function (p) { return !has(evs, KICK, p); }).slice(0, k ? 2 : 1); return add(evs, free.map(function (p) { return [p, "kick", 0.48]; })); } },
      { id: "nokick", label: "The kick drops out after 1", bars: 1, w: 3, when: function (evs) { return evs.filter(function (e) { return KICK.test(e.piece || ""); }).length > 1; }, play: function (evs) { return without(evs, KICK, function (e) { return e.pos > 0.1; }); } },
      { id: "ghosts", label: "Quiet snare notes between the beats", bars: 2, w: 3, play: function (evs, k) { return add(evs, k ? [[1.75, "snare", 0.24], [2.25, "snare", 0.22], [3.75, "snare", 0.26]] : [[1.75, "snare", 0.24], [2.25, "snare", 0.22]]); } },
      { id: "six", label: "Sixteenths on the hi-hat, beat 4", bars: 1, w: 3, when: function (evs, ctx) { return has(evs, HAT, 3) && ctx.tempo < 150; }, play: function (evs) { return add(evs, [[2.75, "hatClosed", 0.34], [3.25, "hatClosed", 0.34], [3.75, "hatClosed", 0.36]]); } },
      { id: "tom", label: "Floor tom under beat 4", bars: 1, w: 2, play: function (evs) { return add(evs, [[3, "tomLo", 0.5], [3.5, "tomLo", 0.46]]); } },
      { id: "space", label: "Leaves the end of the bar empty", bars: 1, w: 2, play: function (evs) { return evs.filter(function (e) { return e.pos < 3.1; }); } },
      { id: "bell", label: "Ride bell on the beats", bars: 2, w: 2, when: function (evs, ctx) { return loud(ctx) && has(evs, /^ride$/, 1); }, play: function (evs) { return turn(evs, /^ride$/, "rideBell", onBeat); } }],
    latin: [
      { id: "toms", label: "Two notes on the high tom, 4 and", bars: 1, w: 4, when: function (evs) { return !has(evs, /^tom/); }, play: function (evs) { return add(evs, [[3, "tomHi", 0.42], [3.5, "tomHi", 0.46]]); } },
      { id: "low3", label: "Floor tom on beat 3", bars: 2, w: 3, play: function (evs) { return add(evs, [[2, "tomLo", 0.4]]); } },
      { id: "nostick", label: "The cross-stick rests", bars: 2, w: 3, when: function (evs) { return has(evs, /^rim$/); }, play: function (evs) { return without(evs, /^rim$/); } },
      { id: "open4", label: "Hi-hat opens on the and of 4", bars: 1, w: 3, when: function (evs) { return has(evs, HAT); }, play: function (evs) { return openAt(evs, 3.5); } },
      { id: "bell", label: "Ride bell on the beats", bars: 2, w: 2, when: function (evs) { return has(evs, /^ride$/, 1); }, play: function (evs) { return turn(evs, /^ride$/, "rideBell", onBeat); } }]
  };
  var LATIN = /^(bossa|bossaInv|samba|choro|clave|clave32|chacha|ym\w+|eg(2[6-9]|3[1-8]))$/;
  function kindOf(evs, ctx) {
    var o = ctx.opts || {}, g = String(o.groove || "auto").split("+")[0]; if (/^(none|click)$/.test(g) || o.written) return null;
    if (LATIN.test(g)) return "latin"; if (!o.feel || o.feel === "swing") return has(evs, /^snare$/, 1) && evs.some(function (e) { return e.piece === "snare" && near(e, 1) && e.vel > 0.5; }) ? null : "swing";     // (a shuffle with a backbeat is left alone)
    return evs.some(function (e) { return e.piece === "snare" && e.vel > 0.3; }) ? "beat" : null;
  }
  function pick(list, r) { var sum = list.reduce(function (a, i) { return a + i.w; }, 0), x = r() * sum, k = 0; while (k < list.length - 1 && (x -= list[k].w) > 0) k++; return list[k]; }
  function wrap(inner, seed) {
    var now = null, memo = {};
    // what the four bars that ctx is in have: { from (0..3), n: which of the chorus's ideas } or null
    function plan(ctx, from) {
      var i = ctx.index || 0, g = Math.floor((i - from) / 4), key = (ctx.chorus | 0) + ":" + from + ":" + g; if (key in memo) return memo[key];
      var r = rngOf(seed + 131 * ((ctx.chorus | 0) + 1) + 17 * g + 7 * from), more = ctx.opts.extras === "more", p = more ? 0.92 : 0.5; if (ctx.plan && ctx.plan.drums === "time") p *= 0.6;
      var x = r(), y = r(), z = r(); return (memo[key] = x < p ? { key: key, at: y < 0.2 ? 1 : y < 0.65 ? 2 : 3, n: (g + Math.floor(z * 2)) % (more ? 3 : 2) } : null);
    }
    function pool(ctx, kind, n) {                         // the chorus's own few, always drawn in the same order
      var r = rngOf(seed + 977 * ((ctx.chorus | 0) + 1)), left = IDEAS[kind].slice(), out = []; while (left.length) { var d = pick(left, r); left.splice(left.indexOf(d), 1); out.push(d); } return out.slice(n).concat(out.slice(0, n));
    }
    function extra(evs, ctx) {
      var o = ctx.opts || {}, was = now; now = null;
      if (!o.extras || o.extras === "off" || !evs || !evs.length || ctx.compound || (ctx.beats || 4) !== 4 || ctx.stop || ctx.last || ctx.final || ctx.finalNext || ctx.intro || ctx.fill || (o.timeFeel && o.timeFeel !== "normal" && o.timeFeel !== "")) return evs;
      var i = ctx.index || 0, f = ctx.form, from = 0; if (f) for (var q = i; q >= 0; q--) if (f[q] && f[q].section != null) { from = q; break; }
      var pos = (i - from) % 4, kind = kindOf(evs, ctx), id = null, k = 0; if (!kind) return evs;
      if (was && was.kind === kind && was.k + 1 < was.idea.bars && pos) { id = was.idea; k = was.k + 1; }
      else { var p = plan(ctx, from); if (!p || p.at !== pos) return evs; id = pool(ctx, kind, p.n).filter(function (d) { return (d.bars === 1 || pos < 3) && (!d.when || d.when(evs, ctx)); })[0]; if (!id) return evs; }
      var out = id.play(evs.slice(), k, ctx).slice().sort(function (a, b) { return a.pos - b.pos; }); if (!out.length) return evs;
      now = { kind: kind, idea: id, k: k }; out[0] = Object.assign({}, out[0], { idea: id.label }); return out;
    }
    return Object.assign({}, inner, { bar: function (ctx) { return extra(inner.bar(ctx), ctx); }, ending: function (ctx) { now = null; return inner.ending ? inner.ending(ctx) : []; }, reset: function () { now = null; memo = {}; if (inner.reset) inner.reset(); } });
  }
  var create = D.create; D.withExtras = true;
  D.create = function (o) { return wrap(create.call(D, o), o && o.seed != null ? o.seed | 0 : 4177); };
  global.BandDrumExtras = { IDEAS: IDEAS };
})(typeof window !== "undefined" ? window : globalThis);
