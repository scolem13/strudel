// host.js: what a password page would do. It has no Strudel code; it only writes messages to the frame.
(function () {
  "use strict";
  var APP = "http://localhost:8601", was = false, f = document.getElementById("f"), s = document.getElementById("s");
  function hits(sound, starts, vel, length) { return starts.map(function (t) { return { sound: sound, start: t, length: length || .25, vel: vel }; }); }
  function tune(sound, part, list) { return list.map(function (n) { return { sound: sound, part: part, note: n[0], start: n[1], length: n[2], vel: .75 }; }); }
  // two bars of 4/4 each, made up for this test
  var GROOVES = {
    A: hits("kick", [0, 2.5, 4, 5.5, 6.5], .9).concat(hits("snare", [1, 3, 5, 7], .8), hits("hat", [0, .5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5], .5), tune("crunch", "guitar", [[52, 0, 1], [59, 0, 1], [55, 1.5, .5], [57, 2, 1], [52, 4, 1], [59, 5.5, .5], [57, 6, 1.5]]), tune("triangle", "bass", [[28, 0, 1.5], [31, 2.5, .5], [33, 3, 1], [28, 4, 1.5], [35, 5.5, .5], [33, 6, 2]])),
    B: hits("kick", [0, .75, 3, 4, 4.75], .9).concat(hits("snare", [2, 6, 7.5], .8), hits("hat", [0, 1, 2, 3, 4, 5, 6, 7], .5), tune("crunch", "guitar", [[57, 0, 2], [55, 2, 1], [52, 4, 3]]), tune("triangle", "bass", [[33, 0, 2], [31, 2, 1], [28, 4, 3]]))
  };
  function send(m) { f.contentWindow.postMessage(m, APP); }        // the exact address: no other page can receive it
  function groove(k) { send({ type: "groove", groove: { name: "demo-" + k.toLowerCase(), beats: 8, open: !/[?&]closed/.test(location.search), show: !/[?&]hide/.test(location.search), events: GROOVES[k] } }); }   // open: may be unpacked into code; show: may be drawn
  function use(k) { send({ type: "use", name: k, instead: ["demo-a", "demo-b"].filter(function (x) { return x !== k; }) }); }   // k takes the other one's place in the code
  addEventListener("message", function (e) {
    if (e.origin !== APP || e.source !== f.contentWindow) return;
    var m = e.data;
    if (m.type === "ready") { groove("A"); groove("B"); send({ type: "code", code: 'setcpm(100/4)\n\n// the notes come from the page around this app\nstack(\n  groove("demo-a", "drums"),\n  groove("demo-a", "bass").lpf(800),\n  groove("demo-a", "guitar")\n    .pedal("worntape", { failure: "<.1 .6>", wow: .3 })\n)' }); }
    else if (m.type === "groove") s.textContent = m.error ? m.error : "The app has the grooves.";
    else if (m.type === "use") s.textContent = m.error ? m.error : m.edited ? "The code there uses its own edited copy." : m.found ? "The code uses " + m.name + "." : "The code there uses neither groove.";
    else if (m.type === "state") { if (m.error) s.textContent = m.error; else if (m.started !== was) s.textContent = m.started ? "Playing" : "Stopped"; was = m.started; }
  });
  document.getElementById("play").onclick = function () { send({ type: "play" }); };
  document.getElementById("stop").onclick = function () { send({ type: "stop" }); };
  document.getElementById("a").onclick = function () { use("demo-a"); };
  document.getElementById("b").onclick = function () { use("demo-b"); };
  f.src = APP + "/";
})();
