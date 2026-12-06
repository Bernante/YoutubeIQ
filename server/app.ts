import { readFile } from 'node:fs/promises';
import http from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { loadConfig } from './config.ts';
import { createQuotaLedger } from './quota.ts';
import { openStore } from './store.ts';

export type AppDeps = {
  env: Record<string, string | undefined>;
  dbPath: string;
  now: () => Date;
  fetch: typeof globalThis.fetch;
  /** Folder with the built page (Vite output). Omitted: only the API is served. */
  webRoot?: string;
};

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
};

async function sendStatic(res: http.ServerResponse, webRoot: string, urlPath: string) {
  let file: string;
  try {
    file = resolve(webRoot, '.' + decodeURIComponent(urlPath === '/' ? '/index.html' : urlPath));
  } catch {
    return sendJson(res, 404, { error: 'not found' }); // malformed %-escape
  }
  const root = resolve(webRoot);
  if (!file.startsWith(root + sep)) return sendJson(res, 404, { error: 'not found' });
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': CONTENT_TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    sendJson(res, 404, { error: 'not found' });
  }
}

function sendJson(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

export function createApp(deps: AppDeps) {
  loadConfig(deps.env);
  const db = openStore(deps.dbPath);
  const quota = createQuotaLedger(db, deps.now);

  const server = http.createServer((req, res) => {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    if (req.method === 'GET' && path === '/api/quota') return sendJson(res, 200, quota.status());
    if (req.method === 'GET' && deps.webRoot && !path.startsWith('/api/')) return void sendStatic(res, deps.webRoot, path);
    sendJson(res, 404, { error: 'not found' });
  });

  return {
    server,
    quota,
    close: () => new Promise<void>((resolve) => server.close(() => { db.close(); resolve(); })),
  };
}
