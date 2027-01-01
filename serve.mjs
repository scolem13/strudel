// serve.mjs: the app and the stand-in host page on two addresses, on this computer only.   node serve.mjs
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const ROOT = path.dirname(fileURLToPath(import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.mp3': 'audio/mpeg', '.json': 'application/json', '.wav': 'audio/wav', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.xml': 'application/xml' };
export function serve(port, find, change) {   // change(text) -> text: the tests put their own ports into the scripts
  const s = http.createServer((q, r) => {
    let p; try { p = decodeURIComponent(q.url.split('?')[0]); } catch { r.writeHead(400).end(); return; }
    const [dir, rest] = find(p.endsWith('/') ? p + 'index.html' : p), f = path.join(dir, rest);
    if (!f.startsWith(dir + path.sep)) { r.writeHead(403).end(); return; }
    fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-cache' }); r.end(e ? 'not found' : change && path.extname(f) === '.js' ? change(d.toString()) : d); });
  });
  return new Promise((ok, no) => { s.on('error', no); s.listen(port, 'localhost', () => ok(s)); });
}
const sounds = (p) => p.startsWith('/sounds/') && [path.join(ROOT, 'sounds'), p.slice(8)];
export const online = (p) => [path.join(ROOT, 'out'), p];   // what scripts/publish.mjs made
const full = (p) => p.startsWith('/engines/band/') && fs.existsSync(path.join(ROOT, 'engines/band-full')) && [path.join(ROOT, 'engines/band-full'), p.slice(14)]; // the whole band, where there is one
export const app = (p) => sounds(p) || full(p) || (p.startsWith('/engines/') ? [path.join(ROOT, 'engines'), p.slice(9)] : [path.join(ROOT, 'strudel-app/dist'), p]);
export const site = (p) => sounds(p) || [path.join(ROOT, 'third-party/strudel/website/dist'), path.extname(p) ? p : p + '/index.html'];   // Strudel's own site
export const host = (p) => [path.join(ROOT, 'host-demo'), p];
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await serve(8601, app); await serve(8602, host); await serve(8603, site);
  console.log('Strudel app: http://localhost:8601/\nHost page:   http://localhost:8602/\nStrudel lessons and its own site: http://localhost:8603/');
}
