// tune-follow.js — which bar of a drawn tune is sounding (BandTuneFollow). A bar at a time, never note by note (rule 9 in the project's CLAUDE.md). The one place that joins the band's clock to the notation.
//   BandTuneFollow.map(tune, text, bars, shift, from, to, geoOf) -> map: per chart (source) bar, the drawn notes and rests in order:
//        [{ els, pos (beats into the bar, as written), rest }]. tune = abcjs's tune drawn from `text`; bars = TuneChart.parse(...).bars, whose
//        bar.at + shift is a position in `text` (so abcjs must have been given that text and no other: see withTitles in abcjs-basic.js);
//        geoOf(bar) -> { per, beat, compound } in eighths. A pickup's notes sit at the end of a full bar.
//   BandTuneFollow.at(map, where, { last, top }) -> the (source) bar sounding, or -1. where = player.where(); last = index of the form's last bar;
//        top = will the band go from there back to the top? The pickup (bar 0) is found in the last beats of the count-in or of the intro, and in the last bar
//        when that bar was written short to make room for it.
//   BandTuneFollow.light(map, bar, cls) -> draws a band behind that bar (rect.cls, data-bar) and returns the elements, for the caller to remove.
// Test: node tests/band/tune/follow.cdp.js (NEG=1 must fail)
(function (global) {
  function map(tune, text, bars, shift, from, to, geoOf){
    var out = [], b = from, i, fill = [], tup = 1;
    for (i = from; i < to; i++){ out[i] = []; fill[i] = 0; }
    ((tune && tune.lines) || []).forEach(function (ln){ (((ln.staff || [])[0] || {}).voices || [[]])[0].forEach(function (e){
      var es = e.abselem && e.abselem.elemset; if (!es || e.el_type !== "note" || !(e.startChar >= 0)) return;
      var sc = (e.endChar > e.startChar ? e.endChar : e.startChar + 1) - 1; while (sc > e.startChar && /\s/.test(text[sc])) sc--;       // (an element takes in what is written ahead of the note: its end is in the note)
      for (i = from, b = from; i < to; i++){ var a = bars[i].at; if (a == null || a < 0) continue; if (a + shift <= sc) b = i; else break; }
      if (e.startTriplet) tup = e.tripletMultiplier || 1;
      var g = geoOf(bars[b]), d = (e.duration || 0) * tup * 8 / g.beat; if (e.endTriplet) tup = 1;
      if (d > 0){ out[b].push({ els: es.filter(Boolean), pos: fill[b], dur: d, rest: !!e.rest, compound: !!g.compound }); fill[b] += d; }
    }); });
    for (i = from; i < to; i++) if (out[i]){ var full = geoOf(bars[i]).per / geoOf(bars[i]).beat; out[i].full = full; out[i].len = fill[i];
      if (bars[i].anacrusis && fill[i] < full - 1e-6) (function (add){ out[i].pickup = fill[i]; out[i].forEach(function (n){ n.pos += add; }); })(full - fill[i]); }
    return out;
  }
  function at(m, w, o){
    if (!w || !w.info || w.info.ending) return -1;
    var pk = m[0] && m[0].pickup ? m[0] : null, f = w.info, list = m[f.src], lead = pk && w.pos >= w.beats - pk.pickup - 1e-3;      // lead: where the pickup is played, at the end of the bar before the top
    if (f.countIn) return lead && f.bar === -1 ? 0 : -1;
    if (f.intro && !f.between && f.introBar === f.introBars - 1 && lead) return 0;
    if (!f.intro && lead && o && o.top && f.index === o.last && !f.final && list && list.len + pk.pickup <= list.full + 1e-3) return 0;
    return list && list.length ? f.src : -1;
  }
  // The band behind bar i of the drawn tune, from barline to barline (one for each staff the bar is on); returns what it drew, to be removed again.
  function light(m, i, cls){
    var out = [], by = [];
    (m[i] || []).forEach(function (n){ var e = n.els.filter(function (x){ return x.closest; })[0], w = e && e.closest(".abcjs-staff-wrapper"); if (!w) return;
      var r = e.getBoundingClientRect(), g = by.filter(function (x){ return x.w === w; })[0]; if (!g) by.push(g = { w: w, l: r.left, r: r.right }); g.l = Math.min(g.l, r.left); g.r = Math.max(g.r, r.right); });
    by.forEach(function (g){ var svg = g.w.ownerSVGElement, M = svg && svg.getScreenCTM(), st = (g.w.querySelector(".abcjs-staff") || g.w).getBoundingClientRect(), a = null, b = null; if (!M || !st.width) return;
      Array.prototype.forEach.call(g.w.querySelectorAll(".abcjs-bar"), function (x){ var r = x.getBoundingClientRect(), c = (r.left + r.right) / 2; if (c <= g.l && (a == null || c > a)) a = c; if (c >= g.r && (b == null || c < b)) b = c; });
      var gap = st.height / 4, l = a == null ? g.l - gap : a, e = b == null ? Math.max(g.r, st.right) : b, q = document.createElementNS("http://www.w3.org/2000/svg", "rect"), y = st.top - gap;
      q.setAttribute("class", cls); q.setAttribute("data-bar", i); q.setAttribute("x", (l - M.e) / M.a); q.setAttribute("y", (y - M.f) / M.d); q.setAttribute("width", (e - l) / M.a); q.setAttribute("height", (st.height + 2 * gap) / M.d);
      svg.insertBefore(q, svg.firstChild); out.push(q); });
    return out;
  }
  global.BandTuneFollow = { map: map, at: at, light: light };
})(typeof window !== "undefined" ? window : globalThis);
