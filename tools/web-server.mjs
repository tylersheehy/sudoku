// Zero-dependency static server for running Sudoku for Fun as a standalone web app / PWA.
// Usage: node tools/web-server.mjs   (optional: PORT=8080 HOST=127.0.0.1 SUDOKU_API_URL=http://127.0.0.1:8081)
import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || '127.0.0.1';
const API_URL = process.env.SUDOKU_API_URL ? new URL(process.env.SUDOKU_API_URL) : null;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

function sendError(res, status, message) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
  res.end(message);
}

function proxyRequest(req, res) {
  const target = new URL(req.url, API_URL);
  const client = target.protocol === 'https:' ? https : http;
  const upstream = client.request(
    {
      protocol: target.protocol,
      hostname: target.hostname,
      port: target.port || (target.protocol === 'https:' ? 443 : 80),
      path: target.pathname + target.search,
      method: req.method,
      headers: { ...req.headers, host: target.host },
    },
    (upRes) => {
      res.writeHead(upRes.statusCode || 502, upRes.headers);
      upRes.pipe(res);
    },
  );
  upstream.on('error', () => {
    if (!res.headersSent) sendError(res, 502, 'API upstream unavailable');
    else res.end();
  });
  req.pipe(upstream);
}

function resolveStaticPath(rawUrl) {
  let pathname;
  try {
    pathname = decodeURIComponent((rawUrl || '/').split('?')[0].split('#')[0]);
  } catch (err) {
    return null;
  }
  if (pathname.includes('\0') || pathname.includes('\\')) return null;
  if (pathname === '/') pathname = '/index.html';
  const parts = pathname.split('/').filter(Boolean);
  if (parts.some((p) => p === '..' || p.startsWith('.'))) return null;
  const candidate = path.resolve(ROOT, ...parts);
  if (candidate !== ROOT && !candidate.startsWith(ROOT + path.sep)) return null;
  return candidate;
}

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (API_URL && (urlPath === '/health' || urlPath.startsWith('/v1/'))) {
    proxyRequest(req, res);
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendError(res, 405, 'Method not allowed');
    return;
  }
  const resolved = resolveStaticPath(req.url || '/');
  if (!resolved) {
    sendError(res, 400, 'Bad path');
    return;
  }
  fs.stat(resolved, (err, stat) => {
    if (err) {
      sendError(res, 404, 'Not found');
      return;
    }
    const filePath = stat.isDirectory() ? path.join(resolved, 'index.html') : resolved;
    const realRoot = fs.realpathSync(ROOT);
    let realFile;
    try {
      realFile = fs.realpathSync(filePath);
    } catch (realErr) {
      sendError(res, 404, 'Not found');
      return;
    }
    if (realFile !== realRoot && !realFile.startsWith(realRoot + path.sep)) {
      sendError(res, 403, 'Forbidden');
      return;
    }
    const ext = path.extname(realFile).toLowerCase();
    const type = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': type,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    const stream = fs.createReadStream(realFile);
    stream.on('error', () => {
      if (!res.headersSent) sendError(res, 500, 'Read error');
      else res.end();
    });
    stream.pipe(res);
  });
});

server.listen(PORT, HOST, () => {
  console.log(`Sudoku for Fun web server running at http://${HOST}:${PORT}`);
  if (API_URL) console.log(`Proxying /v1/* and /health to ${API_URL.origin}`);
});
