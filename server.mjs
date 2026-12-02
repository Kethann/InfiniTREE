import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCircleApi } from './circle-api.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 4173);
const origin = process.env.APP_ORIGIN || 'http://localhost:' + port;
const api = await createCircleApi({dataDir:process.env.CIRCLE_DATA_DIR || path.join(root,'.data'),origin,secureCookies:new URL(origin).protocol === 'https:'});
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const server = http.createServer(async (request, response) => {
  response.setHeader('X-Content-Type-Options','nosniff');
  response.setHeader('Referrer-Policy','no-referrer');
  response.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' blob:; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
  if (request.url.startsWith('/api/')) { await api(request,response); return; }
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const segments = pathname.split('/').filter(Boolean);
    if (segments.some(segment => segment.startsWith('.') || segment.includes('\\'))) throw new Error('Invalid path');
    const file = path.resolve(root, segments.join('/') || 'index.html');
    const relative = path.relative(root, file);
    const contentType = types[path.extname(file)];
    if (relative.startsWith('..') || path.isAbsolute(relative) || !contentType) throw new Error('Invalid path');
    const content = await readFile(file);
    response.writeHead(200, { 'Content-Type': contentType, 'Cache-Control': 'no-store' });
    response.end(content);
  } catch {
    response.writeHead(404);
    response.end('Not found');
  }
}).listen(port, '127.0.0.1', () => console.log('InfiniTREE: ' + origin));
let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  server.closeIdleConnections();
  await new Promise(resolve => server.close(resolve));
  await api.close();
}
process.on('SIGINT', () => { stop().catch(error => { console.error(error.message); process.exitCode = 1; }); });
process.on('SIGTERM', () => { stop().catch(error => { console.error(error.message); process.exitCode = 1; }); });
server.on('error', async error => { console.error(error.message); await api.close(); process.exitCode = 1; });
