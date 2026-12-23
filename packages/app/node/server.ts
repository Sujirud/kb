import { watch } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  API,
  ASSETS,
  backlinks,
  CHANGES,
  FONTS,
  isHidden,
  libraryName,
  listNotes,
  listUncheckedNotes,
  NOTE_LIST,
  readBacklinksPath,
  readFilePath,
  readWidgetPath,
  SEARCH_INDEX,
  VENDOR,
  WIDGETS,
  type NoteCache,
} from '@kb/core';
import { buildIndex } from '@kb/core/search';
import { REPO_ROOT } from './build.ts';
import { loadRegistry } from './components.ts';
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

/**
 * Scripts come only from the app's own files, which may compile WebAssembly, as making a PDF does. Mermaid writes
 * <style> elements and style attributes into its SVG, so styles may be inline.
 */
export const APP_CSP = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'";

/** Note files are served as they are, so an HTML or SVG file opened on its own must not run with the app's origin. */
const NOTE_FILE_CSP = 'sandbox';

/** A widget document opened on its own, outside the app's frame, is sandboxed all the same. */
const WIDGET_DOCUMENT_CSP = `${WIDGET_CSP}; sandbox allow-scripts`;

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
  '.mjs': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

/**
 * Serves the built app, read-only access to notes/ and vendor/, and change events, on 127.0.0.1 only, at the paths
 * core spells: the note list, the search index, each note's backlinks, note files as they are on disk, the stream of
 * changes, the document of a widget made from its HTML file, and the libraries for widgets; every other path is the
 * app.
 */
export async function startServer({ vault, port, appDir = fileURLToPath(new URL('../dist/', import.meta.url)) }: ServerOptions): Promise<RunningServer> {
  const clients = new Set<ServerResponse>();
  let origins: string[] = [];
  // Backlinks and the search index read every note, so a note whose text has not changed is kept as read.
  const notes: NoteCache = new Map();
  // The components of the app the server serves, which the search index needs to tell a diagram's source from text.
  const registry = await loadRegistry(REPO_ROOT);
  // Kept until the next change, as building it takes far longer than sending it.
  let searchIndex: Promise<string> | undefined;

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    // A site can point its own name at 127.0.0.1 (DNS rebinding); its requests then still carry that name.
    if (!origins.includes(`http://${req.headers.host}`)) return send(res, 403, 'This server only answers requests for 127.0.0.1 or localhost.');
    const url = new URL(req.url ?? '/', 'http://localhost');
    const route = url.pathname.slice(1);
    // Fonts answer every origin, because widget documents have an opaque origin and the same files are public on the
    // website anyway.
    const font = route.startsWith(FONTS);
    const origin = req.headers.origin;
    if (!font && origin !== undefined && !origins.includes(origin)) return send(res, 403, 'Requests from other sites are refused.');
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return send(res, 405, 'This server only reads files.');
    }

    if (route === CHANGES) return subscribe(req, res);
    if (route === NOTE_LIST) return noteList(res);
    if (route === SEARCH_INDEX) return sendSearchIndex(res);
    const slug = readBacklinksPath(route);
    if (slug !== undefined) return backlinkList(slug, res);
    const file = readFilePath(route);
    if (file !== undefined) return noteFile(file, res);
    if (route.startsWith(`${API}/`)) return send(res, 404, 'Not found.');
    if (route.startsWith(`${WIDGETS}/`)) return widget(route, res);
    if (route.startsWith(`${VENDOR}/`)) return library(route, res);
    if (font) res.setHeader('Access-Control-Allow-Origin', '*');
    return appFile(route, res);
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

  async function backlinkList(slug: string, res: ServerResponse): Promise<void> {
    const all = await listUncheckedNotes(vault, notes);
    const note = all.find((n) => n.slug === slug);
    if (note === undefined) return send(res, 404, 'Not found.');
    res.writeHead(200, { 'Content-Type': TYPES['.json'] });
    res.end(JSON.stringify(backlinks(note, all).map((n) => n.path)));
  }

  /** Drafts included, as the local app shows them. */
  async function sendSearchIndex(res: ServerResponse): Promise<void> {
    const building = (searchIndex ??= listUncheckedNotes(vault, notes).then((all) => JSON.stringify(buildIndex(all, registry))));
    // A build that failed is not kept, so the next request tries again.
    building.catch(() => {
      if (searchIndex === building) searchIndex = undefined;
    });
    const json = await building;
    res.writeHead(200, { 'Content-Type': TYPES['.json'] });
    res.end(json);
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
    const file = urlSegments(urlPath)?.join('/');
    if (file === undefined || libraryName(file) === undefined) return send(res, 404, 'Not found.');
    const data = await readIfFile(vault.toOsPath(file));
    if (data === undefined) return send(res, 404, 'Not found.');
    sendFile(res, file, data);
  }

  async function appFile(urlPath: string, res: ServerResponse): Promise<void> {
    const segments = urlSegments(urlPath.replace(/\/$/, ''));
    if (segments === undefined) return send(res, 400, 'Invalid path.');
    let name = segments[segments.length - 1] ?? '';
    let data = await readIfFile(path.join(appDir, ...segments));
    // Other paths without an extension are pages of the app, which routes in the browser; assets/ holds only files.
    if (data === undefined && segments[0] !== ASSETS && !name.includes('.')) {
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
    searchIndex = undefined;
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
