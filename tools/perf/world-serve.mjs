#!/usr/bin/env node
// The staged game with the World map from a source checkout, for measurements: tools/serve.mjs knows neither the World's data nor the staging switch.
//   node tools/perf/world-serve.mjs <port> <version dir> [<stage dir>]
// version dir: a checkout or an export of one (src, index.html, node_modules/three, assets). stage dir (default <version dir>/.cache/world-stage):
//   map.json, map/<block>.bin, atlas/, data/, versions.json …   Loopback only, GET only, byte ranges. The page gets globalThis.irtifaStageGame = true.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MIME = { html: 'text/html; charset=utf-8', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', wasm: 'application/wasm', glb: 'model/gltf-binary', webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png', svg: 'image/svg+xml',
  ico: 'image/x-icon', ttf: 'font/ttf', woff2: 'font/woff2', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4', webm: 'audio/webm' };
const DATA = '/js/dunya-2712-v1/';

// log: an array that gets [time, path, first byte, bytes] of every answer (which tile was on its way in a long frame).
export function worldServer(root, stage = path.join(root, '.cache', 'world-stage'), log = null) {
  root = path.resolve(root); const missing = new Map(), inside = (dir, p) => { const f = path.resolve(dir, '.' + path.posix.normalize('/' + p)); return f.startsWith(dir + path.sep) ? f : null; };
  const server = http.createServer((q, s) => {
    let p; try { p = decodeURIComponent(new URL(q.url, 'http://x').pathname); } catch { s.writeHead(400).end(); return; }
    if (q.method !== 'GET' && q.method !== 'HEAD') { s.writeHead(405).end(); return; }
    if (p === '/' || p === '/index.html') {   // the switch stands before every script of the page
      const h = fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace(/<head[^>]*>/i, (m) => `${m}<script>globalThis.irtifaStageGame=true</script>`);
      s.writeHead(200, { 'Content-Type': MIME.html, 'Cache-Control': 'no-store' }).end(h); return;
    }
    if (p === '/build.json') { let v = {}; try { v = JSON.parse(fs.readFileSync(path.join(root, '.world', 'version.json'), 'utf8')); } catch { /* a plain checkout */ } s.writeHead(200, { 'Content-Type': MIME.json }).end(JSON.stringify({ version: v.ref || 'local', commit: v.commit || 'local', target: 'local' })); return; }
    const f = p === DATA + 'map-worker.js' ? path.join(root, '.world', 'map-worker.js') : p === DATA + 'data/tr/airfields.json' ? path.join(root, 'data/tr/airfields.json')
      : p === '/assets/versions.json' ? path.join(stage, 'versions.json') : p.startsWith(DATA) ? inside(path.resolve(stage), p.slice(DATA.length)) : inside(root, p);
    let st = null; try { st = f && fs.statSync(f); } catch { /* missing */ }
    if (!st || !st.isFile()) { missing.set(p, (missing.get(p) || 0) + 1); s.writeHead(404).end(); return; }
    const head = { 'Content-Type': MIME[path.extname(f).slice(1).toLowerCase()] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache', 'Last-Modified': st.mtime.toUTCString() };
    const r = /^bytes=(\d+)-(\d*)$/.exec(q.headers.range || ''); let a = 0, b = st.size - 1, code = 200;
    if (r) { a = +r[1]; b = r[2] ? Math.min(+r[2], b) : b; if (a > b) { s.writeHead(416, { 'Content-Range': `bytes */${st.size}` }).end(); return; } code = 206; head['Content-Range'] = `bytes ${a}-${b}/${st.size}`; }
    log?.push([Date.now(), p, a, b - a + 1]); head['Content-Length'] = st.size ? b - a + 1 : 0; s.writeHead(code, head); if (q.method === 'HEAD' || !st.size) { s.end(); return; }
    const d = fs.createReadStream(f, { start: a, end: b }); d.on('error', () => s.destroy()); s.on('close', () => d.destroy()); d.pipe(s);
  });
  server.missing = missing; return server;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [port, root, stage] = process.argv.slice(2);
  worldServer(root, stage).listen(Number(port), '127.0.0.1', () => console.log(`http://127.0.0.1:${port}/ ← ${root}`));
}
