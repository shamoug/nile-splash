// Nile Splash: a tiny local web server. No dependencies. It serves the game's own files to this
// computer only (127.0.0.1) and nothing else: no uploads, no accounts, no outside requests.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { dirname, join, normalize, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), 'web');
const HOST = '127.0.0.1';
const PORT = Number(process.env.NILE_SPLASH_PORT || 4747);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg' };
// PixiJS builds small functions at run time, so 'unsafe-eval' is needed; everything else stays on this origin.
const CSP = "default-src 'self' blob: data:; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; connect-src 'self' blob: data:; frame-ancestors 'self'; base-uri 'none'; form-action 'none'";

const server = http.createServer(async (req, res) => {
  try {
    const host = (req.headers.host || '').toLowerCase();
    if (host !== `127.0.0.1:${PORT}` && host !== `localhost:${PORT}`) { res.writeHead(403).end('Refused'); return; }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end('Read only'); return; }
    let path; try { path = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(404).end('Not found'); return; }
    if (path.includes('\0')) { res.writeHead(404).end('Not found'); return; }
    if (path.endsWith('/')) path += 'index.html';
    const file = normalize(join(root, path));
    if (file !== root && !file.startsWith(root + sep)) { res.writeHead(404).end('Not found'); return; }
    const info = await stat(file).catch(() => null);
    if (!info || !info.isFile()) { res.writeHead(404).end('Not found'); return; }
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file).toLowerCase()] || 'application/octet-stream', 'Content-Length': body.length, 'Cache-Control': 'no-cache', 'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch (e) {
    res.writeHead(500).end('Something went wrong'); console.error(e.message);
  }
});
server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is already in use. Is the game already running?` : e.message); process.exit(1); });
server.listen(PORT, HOST, () => console.log(`Nile Splash is running: http://${HOST}:${PORT}  (close this window to stop it)`));
