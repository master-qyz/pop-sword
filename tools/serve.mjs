// 零依赖静态服务器：node tools/serve.mjs [port]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = normalize(join(fileURLToPath(import.meta.url), '../..'));
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.json': 'application/json' };
export const serve = (port = 5173) => new Promise((ok) => {
  const s = createServer(async (q, r) => {
    const p = normalize(join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)));
    if (!p.startsWith(root)) { r.writeHead(403).end(); return; }
    try { const f = p.endsWith('/') ? p + 'index.html' : p; const b = await readFile(f); r.writeHead(200, { 'content-type': types[extname(f)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(b); }
    catch { r.writeHead(404).end('404'); }
  });
  s.listen(port, () => ok(s));
});
if (process.argv[1] === fileURLToPath(import.meta.url)) { const port = +(process.argv[2] || 5173); await serve(port); console.log(`http://localhost:${port}/`); }
