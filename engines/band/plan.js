// plan.js: a plan for a whole performance (BandPlan). A backing track knows the tune and the number of choruses beforehand, so the
// band can decide where to be sparse, where to peak and who rests, in place of a steady build. Pure logic: no audio, no page.
//
//   BandPlan.make({ form, choruses, seed, opts }) -> plan | null     null = no plan: opts.plan unset or "off", Variation at Strict (0),
//                                                                    a form under 8 bars, a meter other than 4/4, or a straight
//                                                                    style with no entry in KITS
//                                                                    (o.detail: another seed for what each chorus makes of it; seed still picks the plan)
//   plan.at(chorus, index) -> { role, level, bass, comp, cym, drums, riff, fill, rest: [..] }     what one bar is asked for
//   BandPlan.apply(plan, ctx, level)      lays it on a bar's context, under what the user has set; level(x) = the player's own reading
//                                         of a level (following the listener), optional. Used by player.js and midi.js alike.
//   BandPlan.list -> [{ id, label, desc, straight }] (straight: rock and Latin have it too; BandPlan.fits(opts))     opts.plan: "auto" (one of them, by the seed) or an id
//
// The same seed, form, choruses and options always give the same plan, so the player may throw bars away and make them again.
//
// What the fields do. level: ctx.intensity. bass: "two" | "walk" (opts.walk 0 | 1; left alone when the user has moved the Walking slider).
// comp: 0 rests, 1 sparse, 2 ordinary, 3 busy, "held" long chords, "riff" one two-bar figure repeated (comp.js reads ctx.plan.comp).
// cym: "hat" | "ride" (opts.ride, only when the page's own choice is the ride). fill: a size, in the last bar of a joint, never when Drum
// fills is None. drums: "time" | "comp" | "drive": how often the snare or
// kick doubles an off-beat chord (drums.js).
// Rock and Latin (STRAIGHT, KITS): there the players find one pattern and keep it for a whole section, and what changes between sections is which
// pattern. So a chorus asks for a gear, 1 to 3, and KITS says which of the style's own bass lines and comping rhythms that is (opts.styleId names the
// style). A part the user has changed from the style's own is left alone.
// The drummer under a plan (drums.js "UNDER A PLAN") keeps one groove through a chorus, and fills only where the plan says. opts.extras adds a little (drum-extras.js).
// Who wins: the chart's own marks, then what the user set (How hard, Sitting out, the Walking slider, a cymbal), then the plan.
//
(function (global) {
  "use strict";
  var PLANS = {
    arch: { label: "Arch", w: 0.4, wb: 0.3, desc: "Plain under the tune (in swing, the bass in two), fuller after it, the peak in the third chorus, and back down for the last.", ch: [
      { role: "head", all: { level: 0.28, bass: "two", comp: 1, drums: "time", cym: "hat" }, at: [{ sel: "B", bass: "walk", cym: "ride", level: 0.42, p: 0.6 }, { sel: "last2", bass: "walk", fill: "medium" }] },
      { role: "solo", all: { level: 0.5, bass: "walk", comp: 1, drums: "comp", cym: "ride" }, at: [{ sel: "lastA", comp: 2 }, { sel: "joint8", fill: "small", p: 0.5 }] },
      { role: "solo", all: { level: 0.8, bass: "walk", comp: 3, drums: "drive", cym: "ride" }, at: [{ sel: "joint8", fill: "medium", p: 0.7 }, { sel: "last2", fill: "large" }] },
      { role: "headout", all: { level: 0.42, bass: "two", comp: 1, drums: "comp", cym: "ride" }, at: [{ sel: "B", bass: "walk", level: 0.66, comp: 2, drums: "drive" }, { sel: "last4", bass: "walk" }] }] },
    riff: { label: "Riff", w: 0.3, wb: 0.4, desc: "Walks from the start. The second and last choruses are built on a repeated two-bar figure.", ch: [
      { role: "head", all: { level: 0.42, bass: "walk", comp: 1, drums: "time", cym: "ride" }, at: [{ sel: "last2", fill: "small" }] },
      { role: "solo", all: { level: 0.55, bass: "walk", comp: "riff", drums: "time", cym: "ride" }, at: [{ sel: "last2", fill: "medium" }] },
      { role: "solo", all: { level: 0.66, bass: "walk", comp: 2, drums: "comp", cym: "ride" }, at: [{ sel: "lastA", comp: 3, level: 0.74 }, { sel: "joint8", fill: "medium", p: 0.6 }] },
      { role: "headout", all: { level: 0.85, bass: "walk", comp: "riff", drums: "drive", cym: "ride" }, at: [{ sel: "joint8", fill: "medium" }, { sel: "last2", fill: "large" }] }] },
    late: { label: "Late chords", w: 0.3, wb: 0.3, desc: "Held chords under the tune, then bass and drums alone for a while before the chords come back and build.", ch: [
      { role: "head", all: { level: 0.28, bass: "two", comp: "held", drums: "time", cym: "hat" }, at: [{ sel: "last2", bass: "walk", fill: "small" }] },
      { role: "solo", all: { level: 0.46, bass: "walk", comp: 1, drums: "comp", cym: "hat" }, at: [{ sel: "open", comp: 0 }] },
      { role: "solo", all: { level: 0.62, bass: "walk", comp: 2, drums: "comp", cym: "hat" }, at: [{ sel: "B", cym: "ride", level: 0.7 }, { sel: "lastA", cym: "ride", level: 0.74 }, { sel: "joint8", fill: "small", p: 0.6 }] },
      { role: "headout", all: { level: 0.82, bass: "walk", comp: 3, drums: "drive", cym: "ride" }, at: [{ sel: "joint8", fill: "medium", p: 0.7 }, { sel: "last4", level: 0.5, comp: 1, drums: "time" }] }] }
  };
  // The same three plans for rock and Latin, in gears: 1 plain, 2 the style's own part, 3 full; "held" and 0 as in swing. The numbers are guesses, not yet heard.
  var STRAIGHT = {
    arch: [
      { role: "head", all: { level: 0.32, bass: 1, comp: 1, drums: "time", cym: "hat" }, at: [{ sel: "B", bass: 2, comp: 2, level: 0.42 }, { sel: "end", fill: "small" }] },
      { role: "solo", all: { level: 0.52, bass: 2, comp: 2, drums: "comp", cym: "hat" }, at: [{ sel: "end", fill: "medium" }] },
      { role: "solo", all: { level: 0.82, bass: 3, comp: 3, drums: "drive", cym: "ride" }, at: [{ sel: "half", fill: "small", p: 0.6 }, { sel: "end", fill: "medium" }] },
      { role: "headout", all: { level: 0.5, bass: 2, comp: 2, drums: "comp", cym: "hat" }, at: [{ sel: "B", level: 0.66, comp: 3, cym: "ride" }] }],
    late: [
      { role: "head", all: { level: 0.3, bass: 1, comp: "held", drums: "time", cym: "hat" }, at: [{ sel: "end", fill: "small" }] },
      { role: "solo", all: { level: 0.46, bass: 2, comp: 1, drums: "comp", cym: "hat" }, at: [{ sel: "open", comp: 0 }, { sel: "end", fill: "small", p: 0.6 }] },
      { role: "solo", all: { level: 0.62, bass: 2, comp: 2, drums: "comp", cym: "hat" }, at: [{ sel: "end", fill: "medium" }] },
      { role: "headout", all: { level: 0.84, bass: 3, comp: 3, drums: "drive", cym: "ride" }, at: [{ sel: "half", fill: "small", p: 0.6 }] }]
  };
  // A part that is not on the page (no such entry in the catalog) is passed over.
  var KITS = {
    rock:    { bass: ["roots", "", "eighths"], guitar: ["strumQuarters", "|strum332", "strumEights|strum16"], keys: ["pad|quarters", "", "eighths"], drums: ["", "", ""] },
    emo:     { bass: ["roots", "", ""], guitar: ["strumQuarters", "", "strumEights"], keys: ["pad", "", ""], drums: ["halftime", "", ""] },
    strum:   { bass: ["halves|roots", "", "alt|"], guitar: ["strumQuarters", "|strumFolk", "strumFolk|strumEights|strum16"], keys: ["pad", "|ballSync", "|ballRock"] },
    motown:  { bass: ["", "", "|motown"], guitar: ["quarters", "|funkPocket", ""], keys: ["quarters", "", ""], ride: "hat" },
    funk:    { bass: ["", "", "|funk16"], guitar: ["", "|funkScratch", "funkChank"], keys: ["", "", ""], ride: "hat", drums: ["", "", "funk16|"] },
    funk16:  { bass: ["funkPocket", "", ""], guitar: ["funkPocket", "", "|funkChank"], keys: ["stabs", "", ""], drums: ["funkPocket", "", ""], ride: "hat" },
    bossa:   { guitar: ["", "", ""], keys: ["pad", "", ""], drums: ["bossa|", "", ""], calm: true },
    samba:   { bass: ["", "", ""], guitar: ["", "", ""], keys: ["pad", "", ""], drums: ["bossa", "", ""], calm: true },
    montuno: { bass: ["tumbao", "", "tumbao|"], guitar: ["montuno", "", ""], keys: ["montuno", "|guajeo", "guajeo|"], drums: ["", "", ""], congas: ["tumbao", "", "tumbao2"], ride: "bell", calm: true },
    chacha:  { bass: ["chacha", "", "tumbao|"], guitar: ["chacha", "", ""], keys: ["chacha", "", "|chacha"], drums: ["chacha", "", ""], congas: ["tumbao", "", "|opens"], ride: "bell", calm: true }
  };
  function styleOf(o) { return (o.sectionStyle !== "menus" && o.sectionStyle) || o.styleId; }      // ("menus" = a section with settings of its own on the page)
  function straight(o) { return o.feel === "straight"; }
  function family(o) { return !o.feel || o.feel === "swing" ? "swing" : straight(o) && KITS.hasOwnProperty(styleOf(o)) ? styleOf(o) : null; }
  function rngOf(a) { return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function clamp(x) { return Math.max(0, Math.min(1, x)); }

  // the form's parts: { len, blues, B: {bar: true}, lastA: {..} }. A chart's own section names come first, else eights that are alike.
  function shape(form) {
    var f0 = form[0];                                                        // a pickup written as a bar of its own: the form is counted from the next one
    if (form.length > 8 && form.length % 4 === 1 && !(f0.chords || []).some(function (c) { return c.chord && !c.chord.nc; })) {
      var s = shape(form.slice(1)), up = function (o) { var r = {}; Object.keys(o).forEach(function (k) { r[+k + 1] = true; }); return r; };
      return { len: s.len, blues: s.blues, B: up(s.B), lastA: up(s.lastA), lead: 1 }; }
    var N = form.length, blues = N % 12 === 0 && N <= 24, B = {}, lastA = {}, i, k;
    function mark(o, from, n) { for (var q = from; q < from + n && q < N; q++) o[q] = true; }
    if (blues) for (i = 0; i < N; i += 12) { mark(B, i + 4, 4); mark(lastA, i + 8, 4); }
    else {
      var named = [], at = -1; form.forEach(function (b, x) { if (b.section != null) { named.push({ name: String(b.section), from: x }); at = x; } });
      var bridge = named.filter(function (s) { return /^(b\b|b$|bridge)/i.test(s.name.trim()); });
      if (bridge.length) bridge.forEach(function (s) { var nx = named.filter(function (z) { return z.from > s.from; })[0]; mark(B, s.from, (nx ? nx.from : N) - s.from); });
      else {
        var sig = []; for (k = 0; k + 8 <= N; k += 8) sig.push(form.slice(k, k + 6).map(function (b) { return (b.chords || []).map(function (c) { return c.pos + (c.chord ? c.chord.key || c.chord.root : "-"); }).join(","); }).join("|"));
        if (sig.length >= 4) { if (sig[2] === sig[0] && sig[1] !== sig[0]) { mark(B, 8, 8); mark(B, 24, 8); } else mark(B, 16, 8); }
      }
      mark(lastA, Math.max(0, N - 8), 8);
    }
    return { len: N, blues: blues, B: B, lastA: lastA };
  }
  function selects(sel, at, s) {
    var i = at - (s.lead || 0); if (sel === "B") return !!s.B[at]; if (sel === "lastA") return !!s.lastA[at];
    var N = s.len, j8 = s.blues ? i % 12 === 7 || i % 12 === 11 : i % 8 === 7;
    return sel === "all" || (sel === "first4" && i < 4) || (sel === "open" && i < (N >= 16 && !s.blues ? 8 : 4)) ||
      (sel === "end" && i === N - 1) || (sel === "half" && !s.blues && N >= 16 && i === (N >> 4) * 8 - 1) || (sel === "last4" && i >= N - 4) || (sel === "last2" && i >= N - 2) || (sel === "joint8" && j8);
  }
  // which of a plan's four choruses the c-th one is (n = how many there are, 0 = until stopped)
  function chorusOf(c, n) {
    if (n === 1) return 0; if (n > 1 && c >= n - 1) return 3;
    return c === 0 ? 0 : n === 3 ? 2 : c % 2 ? 1 : 2;
  }
  function make(o) {
    var opts = o.opts || {}, form = o.form || [], id = opts.plan, fam = family(opts), swing = fam === "swing";
    if (!id || id === "off" || opts.variation === 0 || form.length < 8 || !fam) return null;
    if (form.some(function (b) { return b.compound || (b.beats || 4) !== 4; })) return null;
    var s = shape(form), seed = (o.seed | 0) + 1201, rng = rngOf(seed), n = Math.max(0, o.choruses | 0), ids = Object.keys(swing ? PLANS : STRAIGHT), x = rng();
    if (ids.indexOf(id) < 0) { var k = 0, W = ids.map(function (i) { return s.blues ? PLANS[i].wb : PLANS[i].w; }), sum = W.reduce(function (a, b) { return a + b; }, 0); x *= sum; while (k < ids.length - 1 && (x -= W[k]) > 0) k++; id = ids[k]; }
    var own = o.detail == null ? seed : (o.detail | 0) + 1201, memo = {}, SH = swing ? PLANS[id].ch : STRAIGHT[id];
    function chorus(c) {                                   // one chorus settled: which of its chances come off, its levels a little moved, its riff
      if (memo[c]) return memo[c];
      var r = rngOf(own + 7919 * (c + 1)), t = SH[chorusOf(c, n)], bars = [], jig = (r() - 0.5) * 0.08, riff = Math.floor(r() * 1000), i, turn = Math.floor(r() * 12);
      var use = t.at.filter(function (e) { var y = r(); return e.p == null || y < e.p; });
      for (i = 0; i < form.length; i++) {
        var b = Object.assign({ role: t.role, fill: null, rest: [] }, t.all), src = n === 1 && i >= form.length / 2 ? SH[2] : null;
        if (src) b = Object.assign(b, src.all, { role: "solo" });                       // once through: the second half opens up
        else use.forEach(function (e) { if (selects(e.sel, i, s)) Object.keys(e).forEach(function (q) { if (q !== "sel" && q !== "p") b[q] = e[q]; }); });
        if (n === 1 && swing && i === form.length - 1) b.fill = "medium";
        b.turn = turn; if (!swing && KITS[fam].calm && b.fill) b.fill = c % 2 ? "small" : null;             // (a Latin drummer: a light one after every other chorus)
        if (b.fill && !(selects("joint8", i, s) || i === form.length - 1)) b.fill = null;       // (a fill belongs to the last bar of what it closes)
        b.level = clamp(b.level + jig); b.riff = b.comp === "riff" ? riff + (s.blues ? ((i - (s.lead || 0)) % 12 >= 8 ? 1 : 0) : ((i - (s.lead || 0)) % 16 >= 12 ? 1 : 0)) : null;     // something new in the last four
        if (b.comp === 0) b.rest = ["comp"];
        bars.push(b);
      }
      return (memo[c] = bars);
    }
    return { id: id, family: fam, at: function (c, i) { return chorus(Math.max(0, c | 0))[i] || null; } };
  }
  var WALKS = { "": 1, walk: 1, walkdev: 1, walkrec: 1 };            // (someone who chose the line "In two" keeps it)
  function kitted(o, k, b) {                                          // the style's part for this bar's gear, where the user has left the style's own
    var C = global.BandCatalog, st = C && C.styles.filter(function (s) { return s.id === styleOf(o); })[0]; if (!st) return;
    var fam = o.compSound ? C.instOf(o.compSound) : o.comp === "guitar" ? "guitar" : "piano";
    function one(p) { p = p.split("|"); return p[b.turn % p.length]; }
    function known(list, id) { return id && C.byId(C[list], id) ? id : null; }

    var all = k.whole && b.bass === 3 ? known("bass", one(k.whole)) : null, gearD = { time: 1, comp: 2, drive: 3 }[b.drums];
    function part(list, gear, where) { var e = all && C.byId(C[where], all); if (e && !(where === "comp" && e.inst && (e.inst === "guitar") !== (fam === "guitar"))) return all;      // (written for the other instrument only: that player keeps to the list)
      var p = list && list[gear - 1]; return p ? known(where, one(p)) : null; }
    var p = typeof b.bass === "number" && o.bassFeel === st.bass && part(k.bass, b.bass, "bass");
    if (p) o.bassFeel = p;
    if (fam !== "organ" && o.compRhythm === C.rhythmFor(st.id, fam)) { p = b.comp === "held" ? (C.comp.some(function (e) { return e.id === "pad" && e.fits.indexOf(st.id) >= 0; }) ? "pad" : null) : part(fam === "guitar" ? k.guitar : k.keys, b.comp, "comp"); if (p) { o.compRhythm = p; o.rhythmMix = null; } }
    if (gearD && o.groove === st.drums && (p = part(k.drums, gearD, "drums"))) o.groove = p;
    if (gearD && st.congas && o.congas === st.congas && (p = part(k.congas, gearD, "congas"))) o.congas = p;
    if (o.ride === st.sound.cymbal) o.ride = b.cym === "ride" ? k.ride || "ride" : b.cym;
  }
  function apply(plan, ctx, level) {
    var b = plan && plan.at(ctx.chorus, ctx.index); if (!b || (ctx.opts && plan.family !== family(ctx.opts))) return ctx;       // (a section in another style plays as that style does)
    var o = Object.assign({}, ctx.opts), out = b.rest.slice(), swing = plan.family === "swing"; ctx.plan = b;
    var nx = ctx.nextIndex == null ? ctx.index + 1 : ctx.nextIndex; ctx.nextPlan = plan.at(ctx.chorus + (nx <= ctx.index ? 1 : 0), nx) || b;
    if (o.level == null) ctx.intensity = level ? level(b.level) : b.level;
    if (!swing) kitted(o, KITS[plan.family], b);
    else if (o.walk == null && WALKS[o.bassFeel || ""]) o.walk = b.bass === "two" ? 0 : 1;
    if (swing && (!o.ride || o.ride === "ride")) o.ride = b.cym;
    if (swing && b.comp === "held" && (!o.compRhythm || o.compRhythm === "auto")) o.compRhythm = "pad";
    if (b.fill && !ctx.fill && o.fills !== "none") { ctx.fill = b.fill; ctx.planFill = true; }
    if (out.length) ctx.tacet = (ctx.tacet ? ctx.tacet + " " : "") + out.join(" ");
    ctx.opts = o; return ctx;
  }
  var api = { make: make, apply: apply, fits: function (o) { return !!family(o || {}); }, KITS: KITS,
    list: Object.keys(PLANS).map(function (k) { return { id: k, label: PLANS[k].label, desc: PLANS[k].desc, straight: !!STRAIGHT[k] }; }), _shape: shape };
  global.BandPlan = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
