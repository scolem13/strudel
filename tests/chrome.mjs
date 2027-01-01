// chrome.mjs: a small headless-Chrome driver (no packages). b.eval(code, address) runs in the page or frame at that address.
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
export async function launch() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-chrome-'));
  const proc = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + dir, '--no-first-run', '--mute-audio', '--window-size=1100,900', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  process.on('exit', () => proc.kill());
  const url = await new Promise((ok, no) => { let s = ''; proc.stderr.on('data', (d) => { s += d; const m = /listening on (ws:\S+)/.exec(s); if (m) ok(m[1]); }); setTimeout(() => no(new Error('Chrome did not start')), 15000).unref(); });
  const list = await (await fetch(`http://127.0.0.1:${/:(\d+)\//.exec(url)[1]}/json`)).json();
  const ws = new WebSocket(list.find((t) => t.type === 'page').webSocketDebuggerUrl); await new Promise((r) => ws.addEventListener('open', r, { once: true }));
  let id = 0; const wait = new Map(), errors = [], requests = []; let ctxs = [];
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id) { const w = wait.get(m.id); wait.delete(m.id); m.error ? w.no(new Error(m.error.message)) : w.ok(m.result); }
    else if (m.method === 'Runtime.executionContextCreated') ctxs.push(m.params.context);
    else if (m.method === 'Runtime.executionContextDestroyed') ctxs = ctxs.filter((c) => c.id !== m.params.executionContextId);
    else if (m.method === 'Runtime.executionContextsCleared') ctxs = [];
    else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
    else if (m.method === 'Network.requestWillBeSent') requests.push(m.params.request.url);
  });
  const send = (method, params = {}) => new Promise((ok, no) => { wait.set(++id, { ok, no }); ws.send(JSON.stringify({ id, method, params })); });
  for (const d of ['Runtime', 'Page', 'Network']) await send(d + '.enable');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const b = { errors, requests, sleep, send,
    async goto(u) { await send('Page.navigate', { url: 'about:blank' }); await sleep(150); await send('Page.navigate', { url: u }); await sleep(400); },
    async eval(expression, origin) {
      const all = ctxs.filter((x) => x.origin === origin), c = all.filter((x) => x.auxData?.frameId === all[0].auxData?.frameId).pop(); /* the page, not a frame of its own inside it */ if (!c) throw new Error('nothing open at ' + origin);
      const r = await send('Runtime.evaluate', { expression, contextId: c.id, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value;
    },
    async until(expression, origin, ms = 20000) { const t = Date.now(); for (;;) { try { if (await b.eval(expression, origin)) return true; } catch { /* not there yet */ } if (Date.now() - t > ms) return false; await sleep(100); } },
    async click(x, y) { for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); },
    async shot(f) { fs.writeFileSync(f, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); },
    close() { ws.close(); proc.kill(); return new Promise((r) => proc.once('exit', () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* Chrome is still letting go */ } r(); })); } };
  return b;
}
