import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';

const TYPES: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
};

/**
 * Serves a folder the way GitHub Pages serves a project site: only under its base path, a folder as its
 * index.html once the URL ends in "/", 404.html with status 404 for every path that has no file, and every
 * response to any origin, which a widget document's fonts need.
 */
export async function servePages(dir: string, base: string): Promise<{ url: string; close(): Promise<void> }> {
  const server = createServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    const pathname = decodedPath(req.url ?? '/');
    let file = pathname?.startsWith(base) ? path.join(dir, pathname.slice(base.length)) : undefined;
    const info = file === undefined ? undefined : await stat(file).catch(() => undefined);
    if (info?.isDirectory() && !pathname!.endsWith('/')) {
      res.writeHead(301, { Location: `${pathname}/` }).end();
      return;
    }
    if (info?.isDirectory()) file = path.join(file!, 'index.html');
    const data = file === undefined ? undefined : await readFile(file).catch(() => undefined);
    if (data === undefined) {
      res.writeHead(404, { 'Content-Type': TYPES['.html'] }).end(await readFile(path.join(dir, '404.html')));
      return;
    }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file!)] ?? 'application/octet-stream' }).end(data);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}${base}`,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

/** The decoded path of a request URL, or undefined when it holds a broken escape such as %E0. */
function decodedPath(url: string): string | undefined {
  try {
    return decodeURIComponent(new URL(url, 'http://localhost').pathname);
  } catch {
    return undefined;
  }
}
