// notes-abc.js: any list of notes as ABC, one staff a part (NotesAbc). No page, no audio, no Strudel.
//   NotesAbc.write({ meter: "4/4", bars: 2, perLine: 4, staves: [{ name, drums: true, events } | { name, bass, octave: 1, events }] })
//        -> { abc, moved, cut }     moved: some note was put on the nearest sixteenth or triplet; cut: some note was shortened to the next one
//   events: [{ start, len, midi | piece }]     start and len in bars, from 0; piece = the band's drum names (BandNotation.drumWritten)
//   octave: written that many octaves above the sound (guitar and bass: 1)
//   NotesAbc.meter("6/8") -> { beats, tick, bar, comp }      ticks: 12 to a quarter note
// Rhythms go through BeamRules, so the beat always shows. Needs beam-rules.js and band-notation.js.
(function (G) {
  "use strict";
  var LET = ["C", "D", "E", "F", "G", "A", "B"], NAT = [0, 2, 4, 5, 7, 9, 11], MAJOR = [0, 2, 4, 5, 7, 9, 11];
  function meter(m) { var a = m.split("/"), n = +a[0], d = +a[1], comp = d === 8 && n > 3 && n % 3 === 0, tick = comp ? 18 : 48 / d; return { beats: comp ? n / 3 : n, tick: tick, bar: n * 48 / d, comp: comp }; }
  // flats or sharps: whichever major key holds most of the notes
  function flats(midis) {
    var best = -1, f = false; [0, 7, 5, 2, 10, 9, 3, 4, 8, 11, 1].forEach(function (k) {
      var n = midis.filter(function (m) { return MAJOR.indexOf(((m - k) % 12 + 12) % 12) >= 0; }).length; if (n > best) { best = n; f = [5, 10, 3, 8, 1].indexOf(k) >= 0; } });
    return f;
  }
  function spell(m, flat) {
    var pc = ((m % 12) + 12) % 12, i = NAT.indexOf(pc), acc = 0; if (i < 0) { acc = flat ? -1 : 1; i = NAT.indexOf(pc - acc); }
    var o = Math.floor((m - acc) / 12) - 5, s = LET[i]; return { acc: acc, name: o >= 1 ? s.toLowerCase() + "'".repeat(o - 1) : s + ",".repeat(-o) };
  }
  // each beat is written in sixteenths or as a triplet, whichever its notes are nearer to
  function grids(starts, M, total) {
    var g = []; for (var b = 0; b < total / M.tick; b++) {
      var inb = starts.filter(function (t) { return t >= b * M.tick - 1 && t < (b + 1) * M.tick - 1; }).map(function (t) { return t - b * M.tick; });
      var err = function (st) { return inb.reduce(function (a, t) { return a + Math.abs(t - Math.round(t / st) * st); }, 0); };
      g.push(M.tick === 12 && err(4) + .3 < err(3) ? 4 : 3);
    } return g;
  }
  function snap(t, g, M) { var b = Math.min(g.length - 1, Math.floor((t + 1) / M.tick)), o = b * M.tick; return o + Math.round((t - o) / g[b]) * g[b]; }
  // the notes of one voice -> [{ s, e, notes }] in ticks, one after another
  function line(evs, M, total, drums, say) {
    var g = grids(evs.map(function (e) { return e.start * M.bar; }), M, total), at = {};
    evs.forEach(function (e) {
      var raw = e.start * M.bar, s = snap(raw, g, M); if (s >= total) return; if (Math.abs(s - raw) > .5) say.moved = true;
      var c = at[s] || (at[s] = { s: s, end: 0, notes: [] }); c.end = Math.max(c.end, raw + e.len * M.bar); if (c.notes.indexOf(e.note) < 0) c.notes.push(e.note);
    });
    var list = Object.keys(at).map(Number).sort(function (a, b) { return a - b; }).map(function (k) { return at[k]; });
    list.forEach(function (c, i) {
      var next = i + 1 < list.length ? list[i + 1].s : total, beat = (Math.floor(c.s / M.tick) + 1) * M.tick, e;
      if (drums) e = Math.min(next, beat);                       // a hit is written short: up to the next one or the end of its beat
      else {
        if (c.end > next + 1.5) say.cut = true;
        var up = Math.ceil((c.end - .01) / M.tick) * M.tick;
        e = next - c.end <= Math.max(1.6, Math.min(3, .25 * (c.end - c.s))) ? next : up - c.end <= 2.5 ? up : snap(c.end, g, M);
        e = Math.min(next, Math.max(e, c.s + g[Math.floor(c.s / M.tick)]));
      }
      c.e = e;
    });
    list.g = g; return list;
  }
  // -> one ABC body a bar, unit 1/16
  function bars(list, M, total, rest, tok) {
    var out = [];
    for (var b0 = 0; b0 < total; b0 += M.bar) {
      var s = "", acc = {};
      for (var b = b0; b < b0 + M.bar; b += M.tick) {
        var end = b + M.tick, trip = list.g[b / M.tick] === 4, parts = [], t = b;
        while (t < end) {
          var c = list.filter(function (x) { return x.s <= t && x.e > t; })[0], n = c ? Math.min(end, c.e) : Math.min.apply(null, [end].concat(list.filter(function (x) { return x.s > t; }).map(function (x) { return x.s; })));
          parts.push({ c: c, a: t, z: n }); t = n;
        }
        if (parts.length === 1) trip = false;
        if (trip) s += "(3:2:" + parts.length;
        parts.forEach(function (p) {
          var L = trip ? (p.z - p.a) / 2 : (p.z - p.a) / 3, k = L === 1 ? "" : L;
          s += p.c ? tok(p.c.notes, acc, p.a > p.c.s, p.a === b0) + k + (p.c.e > p.z ? "-" : "") : (trip ? "z" : rest) + k;
        }); s += " ";
      }
      out.push(s.trim());
    } return out;
  }
  function pitched(flat) {
    return function (notes, acc, held, newBar) {
      var t = notes.slice().sort(function (a, b) { return a - b; }).map(function (m) {
        var p = spell(m, flat), show = !held && (acc[p.name] === undefined ? p.acc !== 0 : acc[p.name] !== p.acc);
        if (held && newBar && p.acc) acc[p.name] = "tied"; else if (!held) acc[p.name] = p.acc;      // a note tied over the bar line keeps its sharp, the next one needs its own
        return (show ? p.acc > 0 ? "^" : p.acc < 0 ? "_" : "=" : "") + p.name; });
      return t.length > 1 ? "[" + t.join("") + "]" : t[0];
    };
  }
  // drum heads: BeamRules reads plain letters, so a head that is not plain gets an octave of its own there and its mark afterwards
  var HEADS = [["", ""], ["x", ","], ["open", ",,"], ["harmonic", ",,,"]], MARK = { "": "", ",": "!style=x!", ",,": "!open!!style=x!", ",,,": "!style=harmonic!" };
  function headOf(piece) { var w = G.BandNotation.drumWritten(piece); return w.letter + HEADS.filter(function (h) { return h[0] === (w.open ? "open" : w.style); })[0][1]; }
  function heads(notes) { return notes.length > 1 ? "[" + notes.join("") + "]" : notes[0]; }
  // in a chord one head a line, and !open! goes before the bracket: inside it abcjs stops reading the chord
  function mark(body) {
    return body.replace(/\[([^\]]*)\]|([A-Ga-g],*)/g, function (x, chord, one) {
      var seen = {}, open = "", t = (chord || one).match(/[A-Ga-g],*/g).filter(function (n) { return seen[n[0]] ? false : (seen[n[0]] = true); }).map(function (n) {
        var m = MARK[n.slice(1)]; if (chord && /open/.test(m)) { open = "!open!"; m = "!style=x!"; } return m + n[0]; });
      return open + (t.length > 1 ? "[" + t.join("") + "]" : t[0]); });
  }

  function write(o) {
    var M = meter(o.meter || "4/4"), total = o.bars * M.bar, per = o.perLine || 4, say = { moved: false, cut: false }, voices = [], score = [];
    var all = []; o.staves.forEach(function (s) { if (!s.drums) s.events.forEach(function (e) { all.push(e.midi); }); }); var flat = flats(all);
    o.staves.forEach(function (st, i) {
      var id = "P" + (i + 1), name = ' name="' + String(st.name).replace(/["\\\n%]/g, "") + '"';
      if (st.drums) {
        var up = [], down = []; st.events.forEach(function (e) { (G.BandNotation.drumWritten(e.piece).down ? down : up).push({ start: e.start, len: e.len, note: headOf(e.piece) }); });
        var two = up.length && down.length; score.push(two ? "(" + id + "U " + id + "D)" : id + (up.length ? "U" : "D"));
        if (up.length) voices.push({ id: id + "U", def: "clef=perc stem=up" + name, b: bars(line(up, M, total, true, say), M, total, "z", heads), drums: true });
        if (down.length) voices.push({ id: id + "D", def: "clef=perc stem=down" + (two ? "" : name), b: bars(line(down, M, total, true, say), M, total, two ? "x" : "z", heads), drums: true });
      } else {
        score.push(id); var lift = 12 * (st.octave || 0);
        voices.push({ id: id, def: "clef=" + (st.bass ? "bass" : "treble") + name, b: bars(line(st.events.map(function (e) { return { start: e.start, len: e.len, note: e.midi + lift }; }), M, total, false, say), M, total, "z", pitched(flat)) });
      }
    });
    var out = ["X:1", "M:" + (o.meter || "4/4"), "L:1/16", "%%score " + score.join(" ")]; voices.forEach(function (v) { out.push("V:" + v.id + " " + v.def); }); out.push("K:C");
    voices.forEach(function (v) { v.b = v.b.map(function (b) { var w = G.BeamRules.write(b, { meter: o.meter || "4/4", unit: 16 }); return v.drums ? mark(w) : w; }); });
    for (var s = 0; s < o.bars; s += per) voices.forEach(function (v) { out.push("[V:" + v.id + "] " + v.b.slice(s, s + per).join(" | ") + (s + per >= o.bars ? " |]" : " |")); });
    return { abc: out.join("\n"), moved: say.moved, cut: say.cut };
  }
  G.NotesAbc = { write: write, meter: meter };
  if (typeof module === "object" && module.exports) module.exports = G.NotesAbc;
})(globalThis);
