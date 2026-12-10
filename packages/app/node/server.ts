import { watch } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { backlinks, isHidden, listLinkedNotes, listNotes, type LinkCache } from '@kb/core';
import { readWidgetPath } from '../src/widgets.ts';
import type { NodeVault } from './node-vault.ts';
import { WIDGET_CSP, widgetDocument } from './widget.ts';

export interface ServerOptions {
  vault: NodeVault;
  /** 0 picks a free port. */
  port: number;
  /** The built app; by default this package's dist/ folder. */
  appDir?: string;
}

export interface RunningServer {
  url: string;
  close(): Promise<void>;
}

/** Scripts come only from the app's own files. Mermaid writes <style> elements and style attributes into its SVG, so styles may be inline. */
export const APP_CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'";

/** Note files are served as they are, so an HTML or SVG file opened on its own must not run with the app's origin. */
const NOTE_FILE_CSP = 'sandbox';

/** A widget document opened on its own, outside the app's frame, is sandboxed all the same. */
const WIDGET_DOCUMENT_CSP = `${WIDGET_CSP}; sandbox allow-scripts`;

/**
 * Fonts answer every origin, because widget documents have an opaque origin and the same files are public
 * on the website anyway.
 */
const FONTS = '/assets/fonts/';

/** A burst of changes, such as an agent writing several files or an editor deleting and recreating one, becomes one event and so one reload. */
const QUIET_MS = 200;

const TYPES: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.gif': 'image/gif',
  '.html': 'text/html; charset=utf-8',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

/**
 * Serves the built app, read-only access to notes/ and vendor/, and change events, on 127.0.0.1 only.
 *
 * Routes: /api/notes.json lists every note with its frontmatter, /api/backlinks/<slug>.json the paths of the notes
 * that link to a note, /api/files/notes/… returns one file as it is on disk, /api/events streams batches of
 * changed vault paths as server-sent events, /widgets/notes/… is the
 * document of a widget made from its HTML file, /vendor/<name>.js is a library for widgets, and every other path
 * is the app.
 */
export async function startServer({ vault, port, appDir = fileURLToPath(new URL('../dist/', import.meta.url)) }: ServerOptions): Promise<RunningServer> {
  const clients = new Set<ServerResponse>();
  let origins: string[] = [];
  // Backlinks need the links of every note, so those of a note whose text has not changed are kept.
  const links: LinkCache = new Map();

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    // A site can point its own name at 127.0.0.1 (DNS rebinding); its requests then still carry that name.
    if (!origins.includes(`http://${req.headers.host}`)) return send(res, 403, 'This server only answers requests for 127.0.0.1 or localhost.');
    const url = new URL(req.url ?? '/', 'http://localhost');
    const font = url.pathname.startsWith(FONTS);
    const origin = req.headers.origin;
    if (!font && origin !== undefined && !origins.includes(origin)) return send(res, 403, 'Requests from other sites are refused.');
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return send(res, 405, 'This server only reads files.');
    }

    if (url.pathname === '/api/events') return subscribe(req, res);
    if (url.pathname === '/api/notes.json') return noteList(res);
    if (url.pathname.startsWith('/api/backlinks/')) return backlinkList(url.pathname.slice('/api/backlinks/'.length), res);
    if (url.pathname.startsWith('/api/files/')) return noteFile(url.pathname.slice('/api/files/'.length), res);
    if (url.pathname.startsWith('/api/')) return send(res, 404, 'Not found.');
    if (url.pathname.startsWith('/widgets/')) return widget(url.pathname.slice(1), res);
    if (url.pathname.startsWith('/vendor/')) return library(url.pathname.slice(1), res);
    if (font) res.setHeader('Access-Control-Allow-Origin', '*');
    return appFile(url.pathname, res);
  }

  function subscribe(req: IncomingMessage, res: ServerResponse): void {
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
    // Browsers reconnect by themselves, so open pages pick up a restarted server within a second.
    res.write('retry: 1000\n\n');
    clients.add(res);
    req.on('close', () => clients.delete(res));
  }

  async function noteList(res: ServerResponse): Promise<void> {
    res.writeHead(200, { 'Content-Type': TYPES['.json'] });
    res.end(JSON.stringify(await listNotes(vault)));
  }

  async function backlinkList(name: string, res: ServerResponse): Promise<void> {
    const notes = await listLinkedNotes(vault, links);
    const note = name.endsWith('.json') ? notes.find((n) => n.slug === name.slice(0, -'.json'.length)) : undefined;
    if (note === undefined) return send(res, 404, 'Not found.');
    res.writeHead(200, { 'Content-Type': TYPES['.json'] });
    res.end(JSON.stringify(backlinks(note, notes).map((n) => n.path)));
  }

  async function noteFile(urlPath: string, res: ServerResponse): Promise<void> {
    const segments = urlSegments(urlPath);
    if (segments?.[0] !== 'notes') return send(res, 400, 'Only files under notes/ can be read.');
    const data = await readIfFile(vault.toOsPath(segments.join('/')));
    if (data === undefined) return send(res, 404, 'Not found.');
    res.setHeader('Content-Security-Policy', NOTE_FILE_CSP);
    sendFile(res, segments[segments.length - 1], data);
  }

  async function widget(urlPath: string, res: ServerResponse): Promise<void> {
    const segments = urlSegments(urlPath);
    const found = segments && readWidgetPath(segments.join('/'));
    if (found === undefined) return send(res, 404, 'Not found.');
    const data = await readIfFile(vault.toOsPath(found.file));
    const document = await widgetDocument('/', found.libraries, found.file, data?.toString('utf8'));
    res.writeHead(data === undefined ? 404 : 200, { 'Content-Type': TYPES['.html'], 'Content-Security-Policy': WIDGET_DOCUMENT_CSP });
    res.end(document);
  }

  async function library(urlPath: string, res: ServerResponse): Promise<void> {
    const segments = urlSegments(urlPath);
    const name = segments?.length === 2 ? segments[1] : '';
    const data = name.endsWith('.js') ? await readIfFile(vault.toOsPath(`vendor/${name}`)) : undefined;
    if (data === undefined) return send(res, 404, 'Not found.');
    sendFile(res, name, data);
  }

  async function appFile(urlPath: string, res: ServerResponse): Promise<void> {
    const segments = urlSegments(urlPath.slice(1).replace(/\/$/, ''));
    if (segments === undefined) return send(res, 400, 'Invalid path.');
    let name = segments[segments.length - 1] ?? '';
    let data = await readIfFile(path.join(appDir, ...segments));
    // Other paths without an extension are pages of the app, which routes in the browser; assets/ holds only files.
    if (data === undefined && segments[0] !== 'assets' && !name.includes('.')) {
      name = 'index.html';
      data = await readIfFile(path.join(appDir, name));
    }
    if (data === undefined) return send(res, 404, 'Not found.');
    if (name.endsWith('.html')) res.setHeader('Content-Security-Policy', APP_CSP);
    sendFile(res, name, data);
  }

  const server = createServer((req, res) => {
    handle(req, res).catch((error: unknown) => {
      console.error(error);
      if (res.headersSent) res.destroy();
      else send(res, 500, 'Internal error.');
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      server.off('error', reject);
      resolve();
    });
  });
  const actualPort = (server.address() as AddressInfo).port;
  origins = [`http://127.0.0.1:${actualPort}`, `http://localhost:${actualPort}`];

  const stopWatching = watchNotes(vault, (paths) => {
    const message = `event: change\ndata: ${JSON.stringify(paths)}\n\n`;
    for (const client of clients) client.write(message);
  });

  return {
    url: `${origins[0]}/`,
    close() {
      stopWatching();
      clients.clear();
      return new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeAllConnections();
      });
    },
  };
}

/** Calls onChange with the sorted vault paths that changed, once a burst of changes has been quiet for QUIET_MS. */
function watchNotes(vault: NodeVault, onChange: (paths: string[]) => void): () => void {
  const notes = vault.toOsPath('notes');
  let changed = new Set<string>();
  let timer: NodeJS.Timeout | undefined;
  const watcher = watch(notes, { recursive: true }, (_event, name) => {
    const vaultPath = name === null ? 'notes' : vault.toVaultPath(path.join(notes, name));
    if (vaultPath === undefined || isHidden(vaultPath)) return;
    changed.add(vaultPath);
    clearTimeout(timer);
    timer = setTimeout(() => {
      const paths = [...changed].sort();
      changed = new Set();
      onChange(paths);
    }, QUIET_MS);
  });
  return () => {
    clearTimeout(timer);
    watcher.close();
  };
}

/** Decodes each segment of a URL path; "" is the root. */
function urlSegments(urlPath: string): string[] | undefined {
  if (urlPath === '') return [];
  try {
    return safeSegments(urlPath.split('/').map(decodeURIComponent));
  } catch {
    return undefined;
  }
}

/** Undefined when a segment is empty, hidden (which covers ".."), or holds a separator, a drive colon or NUL. */
function safeSegments(segments: string[]): string[] | undefined {
  return segments.every((s) => s !== '' && !s.startsWith('.') && !/[/\\:\0]/.test(s)) ? segments : undefined;
}

async function readIfFile(osPath: string): Promise<Buffer | undefined> {
  try {
    return await readFile(osPath);
  } catch (error) {
    if (['ENOENT', 'EISDIR', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? '')) return undefined;
    throw error;
  }
}

function sendFile(res: ServerResponse, name: string, data: Buffer): void {
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(name).toLowerCase()] ?? 'application/octet-stream' });
  res.end(data);
}

function send(res: ServerResponse, status: number, message: string): void {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(`${message}\n`);
}
