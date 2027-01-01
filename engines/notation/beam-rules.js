// beam-rules.js: every written rhythm shows the beat. THE rule for notation on this site (CLAUDE.md, rule 8): notation that comes from a book, a data set, a script or a
// keyboard goes through BeamRules.write before it is drawn. The sound does not change: only how lengths are split, tied and beamed.
//   BeamRules.write(body, { meter: "4/4", unit: 8 }) -> body        ABC music lines (no header); unit 8 = L:1/8
//   BeamRules.split(meter, from, to, rest) -> [[from, to], ...]     in sixteenths; BeamRules.problems(body, opts) -> [what is wrong], empty when it obeys
// Splitting (the rules of drills/rhythm-spell.js, tested to agree): a note stays whole inside one beat, or from a beat if it does not cross the middle of 4/4 (a dotted half on beat 1 may),
// or as the off-beat quarter of eighth-quarter-eighth; anything else is cut at the strongest beat inside it and tied. Rests: inside a beat, a beat, or a clear half bar.
// One exception (the user, 2026-12-24): an eighth (note or rest) and a dotted quarter filling a half bar of 4/4 stay so, as jazz books print them; { strict: true } turns it off.
// Tied notes of one pitch and neighbouring rests are joined first, so a badly split rhythm is put right too. A chord symbol keeps its place, and a tuplet is left as it is.
// Beams: plain eighths by the half bar in 4/4 (whole bar in 3/4 when all six are eighths), by the beat as soon as a sixteenth or tuplet is there; compound by the dotted beat. Rests and quarters break a beam.
(function (global) {
  "use strict";
  var EPS = 1e-6, VALID = { 0.5: 1, 1: 1, 1.5: 1, 2: 1, 3: 1, 4: 1, 6: 1, 8: 1, 12: 1, 16: 1, 24: 1 };
  function info(meter) { var m = (meter === "C" ? "4/4" : meter === "C|" ? "2/2" : meter || "4/4").split("/"), n = +m[0], d = +m[1], comp = d === 8 && n % 3 === 0 && n > 3, T = n * 16 / d, odd = d === 8 && !comp;
    return { T: T, b: comp ? 6 : d === 2 ? 8 : 4, comp: comp, mid: T === 16 && !odd ? 8 : comp && n === 12 ? 12 : 0, odd: odd, three: T === 12 && !comp }; }
  function crosses(m, s, e) { return !!m.mid && s < m.mid && m.mid < e; }
  function same(m, s, e) { return Math.floor((s + EPS) / m.b) === Math.floor((e - EPS) / m.b); }
  function ok(m, s, e, rest) { var L = e - s; if (!VALID[L]) return false; if (Math.abs(s * 2 - Math.round(s * 2)) > EPS) return true;
    if (rest) { if (same(m, s, e)) return !m.comp || s % m.b === 0 || L <= 2; if (s % m.b === 0 && L === m.b) return true; if (m.mid && s % m.mid === 0 && L === m.mid) return true; return s === 0 && L === m.T; }
    if (s === 0 && e === m.T) return true; if (same(m, s, e)) return true; if (crosses(m, s, e)) return m.mid === 8 && s === 0 && L === 12; if (m.comp) return s % m.b === 0 && e % m.b === 0; if (s % m.b === 0) return true; return s % m.b === m.b / 2 && L === m.b; }
  function level(m, t) { if (m.mid && t % m.mid === 0) return 5; if (t % m.b === 0) return 4; if (t % (m.comp ? 2 : m.b / 2) === 0) return 3; if (t % 2 === 0) return 2; return t % 1 === 0 ? 1 : 0; }
  function cut(m, s, e, rest) { if (ok(m, s, e, rest) || e - s <= 0.5) return [[s, e]]; var best = -1, at = -1, st = s % 1 || e % 1 ? 0.5 : 1; for (var t = s + st; t < e; t += st) { var l = level(m, t); if (l >= best) { best = l; at = t; } } return at < 0 ? [[s, e]] : cut(m, s, at, rest).concat(cut(m, at, e, rest)); }
  var TOK = /("[^"]*"|![^!]*!|\{[^}]*\}|\[[A-Za-z]:[^\]]*\]|\((?!\d)|[.~HJLMOPSTuv](?=[\[_^=A-Ga-g]))|\((\d(?::\d*){0,2})|(\[(?:[_^=]*[A-Ga-g][,']*)+\]|[_^=]*[A-Ga-g][,']*)(\d*\/*\d*)(-?)|([zx])(\d*\/*\d*)|(\))|(:?\|+[:\]]?|\[\||\|\]|::|:\|)|(\s+|\\|y)|(.)/g;
  function len(s) { if (!s) return 1; var m = /^(\d*)(\/*)(\d*)$/.exec(s); return +(m[1] || 1) / (m[2] ? (m[3] ? +m[3] : Math.pow(2, m[2].length)) : 1); }
  function txt(x) { if (Math.abs(x - 1) < EPS) return ""; for (var d = 1; d <= 16; d *= 2) if (Math.abs(x * d - Math.round(x * d)) < EPS) return (Math.round(x * d) === 1 && d > 1 ? "" : Math.round(x * d)) + (d > 1 ? "/" + (d === 2 ? "" : d) : ""); return null; }
  function read(body, u) {   // -> bars of items { pre, core, L (sixteenths as written), D (sounding), tie, post, rest, tup }
    var bars = [], cur = { items: [], end: "" }, pre = "", tup = null, m; TOK.lastIndex = 0;
    while ((m = TOK.exec(body))) {
      if (m[1]) pre += m[1]; else if (m[2]) { var q = m[2].split(":"), p = +q[0]; tup = { p: p, q: +(q[1] || { 2: 3, 3: 2, 4: 3, 6: 2, 8: 3 }[p] || p - 1), left: +(q[2] || p), txt: "(" + m[2], first: true }; }
      else if (m[3] || m[6]) { var L = len(m[3] ? m[4] : m[7]) * 16 / u, it = { pre: pre, core: m[3] || m[6], L: L, D: L, tie: !!m[5], post: "", rest: !m[3], tup: null }; pre = ""; if (tup) { it.tup = tup; it.head = tup.first ? tup.txt : ""; tup.first = false; it.D = L * tup.q / tup.p; if (!--tup.left) { it.last = true; tup = null; } } cur.items.push(it); }
      else if (m[8]) { if (cur.items.length) cur.items[cur.items.length - 1].post += ")"; else if (bars.length) bars[bars.length - 1].items.slice(-1)[0].post += ")"; }
      else if (m[9]) { cur.end = m[9]; cur.pre = pre; pre = ""; bars.push(cur); cur = { items: [], end: "" }; } else if (m[11]) return null;   // something this reader does not know: leave the music alone
    }
    if (cur.items.length || pre) { cur.pre = pre; bars.push(cur); } return bars;
  }
  function pitch(c, acc) { return c.replace(/([_^=]*)([A-Ga-g][,']*)/g, function (x, a, n) { if (a) acc[n] = a; return (acc[n] || "") + n; }); }
  function write(body, opts) {
    opts = opts || {}; var u = opts.unit || 8, m = info(opts.meter), bars = read(body, u); if (!bars) return body; if (!bars.length) return body;
    var out = bars.map(function (bar, bi) {
      var sum = bar.items.reduce(function (a, x) { return a + x.D; }, 0); if (sum > m.T + 1e-3) return raw(bar, u);
      var t0 = bi === 0 && bars.length > 1 && sum < m.T - 1e-3 ? m.T - sum : 0; if (Math.abs(t0 * 2 - Math.round(t0 * 2)) < 1e-3) t0 = Math.round(t0 * 2) / 2; var t = t0, acc = {}, list = [];
      bar.items.forEach(function (x) { var y = Object.assign({}, x, { s: t, e: t + x.D }); if (Math.abs(y.e * 2 - Math.round(y.e * 2)) < 1e-3) y.e = Math.round(y.e * 2) / 2; y.p = x.rest ? "z" : pitch(x.core, acc); t = y.e; var a = list[list.length - 1];
        if (a && !m.odd && !a.tup && !y.tup && !y.pre && !a.post && ((a.rest && y.rest && a.core === y.core) || (!a.rest && !y.rest && a.tie && a.p === y.p))) { a.e = y.e; a.tie = y.tie; a.post = y.post; } else list.push(y); });
      var ps = []; list.forEach(function (x) { if (x.tup || m.odd) { ps.push(x); return; } var c = cut(m, x.s, x.e, x.rest); if (!x.rest && !opts.strict) c = jazz(m, c, ps[ps.length - 1]); c.forEach(function (q, i) { ps.push({ pre: i ? "" : x.pre, core: i ? x.core.replace(/[_^=]/g, "") : x.core, s: q[0], e: q[1], L: q[1] - q[0], tie: i < c.length - 1 ? !x.rest : x.tie, post: i === c.length - 1 ? x.post : "", rest: x.rest }); }); });
      if (ps.some(function (x) { return txt((x.tup || m.odd ? x.L : x.e - x.s) * u / 16) == null; })) return raw(bar, u);
      var S = "", half = m.mid || m.T; ps.forEach(function (x, i) { var n = ps[i + 1], w = lead(x); S += w + x.core + txt((x.tup || m.odd ? x.L : x.e - x.s) * u / 16) + (x.tie ? "-" : "") + x.post; if (n && !joined(m, ps, i)) S += " "; });
      return S + (bar.pre || "") + (bar.end ? " " + bar.end : "");
    });
    return out.join(" ").replace(/ +/g, " ").trim();
  }
  function jazz(m, c, before) {   // eighth + dotted quarter filling a half bar of 4/4 stays as jazz books print it
    if (m.mid !== 8) return c; var o = []; c.forEach(function (q) { var a = o[o.length - 1], b = o.length > 1 ? { s: o[o.length - 2][0], e: o[o.length - 2][1] } : before; if (a && a[0] % 8 === 2 && a[1] === a[0] + 2 && q[1] === a[0] + 6 && b && !b.tup && b.e === a[0] && b.e - b.s === 2) a[1] = q[1]; else o.push(q.slice()); }); return o; }
  function lead(x) { if (!x.head) return x.pre; var c = ""; var rest = x.pre.replace(/"[^"]*"|\[[A-Za-z]:[^\]]*\]/g, function (y) { c += y; return ""; }); return c + x.head + rest; }   // chord symbols stand before the tuplet mark
  function raw(bar, u) { return bar.items.map(function (x) { return lead(x) + x.core + txt(x.L * u / 16) + (x.tie ? "-" : "") + x.post; }).join("") + (bar.pre || "") + (bar.end ? " " + bar.end : ""); }
  function joined(m, ps, i) {   // is piece i beamed to the next?
    var a = ps[i], n = ps[i + 1]; if (a.tup && n.tup === a.tup) return a.L < 4 && n.L < 4; if (a.rest || n.rest || a.L >= 4 || n.L >= 4) return false; if (m.odd) return true;
    var grp = m.b === 8 ? 4 : m.b, beat = function (x) { return Math.floor((x.s + EPS) / grp); }; if (beat(a) === beat(n)) return true; if (m.comp || a.tup || n.tup) return false;
    var span = m.mid || (m.three ? 12 : 8), k = Math.floor((a.s + EPS) / span); if (k !== Math.floor((n.s + EPS) / span)) return false;
    var g = ps.filter(function (x) { return Math.floor((x.s + EPS) / span) === k; }); return g.every(function (x) { return !x.tup && !x.rest && x.L === 2; }) && g.length === span / 2;
  }
  function problems(body, opts) { var u = (opts || {}).unit || 8, w = write(body, opts), sq = function (s) { return s.replace(/\s+/g, " ").replace(/ ?(\|\]?) ?/g, " $1 ").trim(); }; return sq(w) === sq(body) ? [] : [sq(body) + "  ->  " + sq(w)]; }
  global.BeamRules = { write: write, problems: problems, read: read, split: function (meter, s, e, rest) { return cut(info(meter), s, e, rest); } };
  if (typeof module !== "undefined") module.exports = global.BeamRules;
})(typeof window !== "undefined" ? window : globalThis);
