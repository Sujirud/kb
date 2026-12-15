import { mkdir, mkdtemp, rm, unlink, writeFile } from 'node:fs/promises';
import { request, type IncomingHttpHeaders, type IncomingMessage } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { loadIndex, search } from '@kb/core/search';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { NodeVault, startServer, type RunningServer } from '../node/index.ts';

let dir: string;
let server: RunningServer;
let host: string;

const tcp = '---\ntitle: TCP\nsummary: How TCP connects.\n---\n\n# TCP\n';

async function write(file: string, text: string): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, text);
}

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'kb-server-'));
  await write(path.join(dir, 'kb/private/secret.txt'), 'SECRET');
  await write(path.join(dir, 'kb/private/secret.html'), 'SECRET');
  await write(path.join(dir, 'kb/notes/net/tcp/widgets/loss.html'), '<p>loss</p>');
  await write(path.join(dir, 'kb/vendor/plot.js'), 'window.plot = 1;');
  await write(path.join(dir, 'kb/notes/net/tcp/index.md'), tcp);
  await write(path.join(dir, 'kb/notes/net/ip/index.md'), '---\ntitle: IP\nsummary: s\n---\n\nUnder [[TCP]].\n');
  await write(path.join(dir, 'kb/notes/net/.DS_Store'), '');
  await write(path.join(dir, 'kb/notes/live/a/index.md'), '');
  await write(path.join(dir, 'app/index.html'), '<!doctype html><title>kb</title>');
  await write(path.join(dir, 'app/assets/app.js'), 'export {};');
  await write(path.join(dir, 'app/assets/fonts/body.ttf'), 'font');
  server = await startServer({ vault: new NodeVault(path.join(dir, 'kb')), appDir: path.join(dir, 'app'), port: 0 });
  host = new URL(server.url).host;
});

afterAll(async () => {
  await server?.close();
  await rm(dir, { recursive: true, force: true });
});

function open(urlPath: string, headers: Record<string, string> = {}, method = 'GET'): Promise<IncomingMessage> {
  const port = new URL(server.url).port;
  return new Promise((resolve, reject) => {
    request({ host: '127.0.0.1', port, path: urlPath, method, headers: { host, ...headers } }, resolve).on('error', reject).end();
  });
}

async function get(urlPath: string, headers: Record<string, string> = {}, method = 'GET'): Promise<{ status: number; headers: IncomingHttpHeaders; body: string }> {
  const res = await open(urlPath, headers, method);
  let body = '';
  for await (const chunk of res.setEncoding('utf8')) body += chunk;
  return { status: res.statusCode!, headers: res.headers, body };
}

function corsHeaders(headers: IncomingHttpHeaders): string[] {
  return Object.keys(headers).filter((name) => name.startsWith('access-control-'));
}

/** The sources a CSP allows for scripts: script-src, or default-src when there is none. */
function scriptSources(csp: string): string[] {
  const directives = new Map(csp.split(';').map((d) => d.trim().split(/\s+/)).map(([name, ...values]) => [name, values]));
  return directives.get('script-src') ?? directives.get('default-src') ?? [];
}

describe('local server', () => {
  test('answers only requests addressed to 127.0.0.1 or localhost at its port', async () => {
    const port = new URL(server.url).port;
    expect((await get('/', { host: `localhost:${port}` })).status).toBe(200);
    // A rebinding attack sends the attacker's own name with the right port.
    for (const name of [`evil.example:${port}`, 'evil.example', `127.0.0.1:${Number(port) + 1}`]) {
      expect((await get('/', { host: name })).status).toBe(403);
      expect((await get('/assets/fonts/body.ttf', { host: name })).status).toBe(403);
    }
  });

  test('refuses requests from other sites and from opaque origins', async () => {
    expect((await get('/api/notes.json', { origin: `http://${host}` })).status).toBe(200);
    for (const origin of ['https://evil.example', 'null', `http://127.0.0.1:${Number(new URL(server.url).port) + 1}`]) {
      for (const urlPath of ['/', '/assets/app.js', '/api/notes.json', '/api/files/notes/net/tcp/index.md', '/api/events', '/widgets/notes/net/tcp/widgets/loss.html', '/vendor/plot.js']) {
        const res = await get(urlPath, { origin });
        expect(res.status, `${urlPath} from ${origin}`).toBe(403);
        expect(corsHeaders(res.headers)).toEqual([]);
      }
    }
  });

  test('serves fonts to every origin and sends CORS headers with nothing else', async () => {
    for (const origin of ['null', 'https://evil.example']) {
      const font = await get('/assets/fonts/body.ttf', { origin });
      expect(font.status).toBe(200);
      expect(font.headers['access-control-allow-origin']).toBe('*');
    }
    for (const urlPath of ['/', '/tcp/', '/assets/app.js', '/api/notes.json', '/api/files/notes/net/tcp/index.md', '/widgets/notes/net/tcp/widgets/loss+plot.html', '/vendor/plot.js']) {
      const res = await get(urlPath, { origin: `http://${host}` });
      expect(res.status, urlPath).toBe(200);
      expect(corsHeaders(res.headers), urlPath).toEqual([]);
    }
  });

  test('serves every page of the app with a CSP that allows no inline script', async () => {
    for (const urlPath of ['/', '/tcp/', '/tcp', '/index.html']) {
      const res = await get(urlPath);
      expect(res.status, urlPath).toBe(200);
      expect(res.body).toBe('<!doctype html><title>kb</title>');
      const scripts = scriptSources(String(res.headers['content-security-policy']));
      expect(scripts, urlPath).toContain("'self'");
      expect(scripts, urlPath).not.toContain("'unsafe-inline'");
    }
    expect((await get('/assets/missing.js')).status).toBe(404);
    expect((await get('/assets/fonts/missing')).status).toBe(404);
  });

  test('lists the notes with their frontmatter and reads files under notes/, but not hidden ones', async () => {
    const list = await get('/api/notes.json');
    expect(JSON.parse(list.body)).toContainEqual(expect.objectContaining({ path: 'notes/net/tcp/index.md', frontmatter: expect.objectContaining({ title: 'TCP' }) }));
    const note = await get('/api/files/notes/net/tcp/index.md');
    expect(note.status).toBe(200);
    expect(note.body).toBe(tcp);
    // A note's HTML or SVG opened on its own must not run with the app's origin.
    expect(String(note.headers['content-security-policy'])).toMatch(/\bsandbox\b/);
    expect((await get('/api/files/notes/net/udp/index.md')).status).toBe(404);
    expect((await get('/api/files/notes/net/.DS_Store')).status).toBe(400);
  });

  test('lists the paths of the notes that link to a note', async () => {
    expect(JSON.parse((await get('/api/backlinks/tcp.json')).body)).toEqual(['notes/net/ip/index.md']);
    expect(JSON.parse((await get('/api/backlinks/ip.json')).body)).toEqual([]);
    expect((await get('/api/backlinks/udp.json')).status).toBe(404);
  });

  test('serves the search index of every note, drafts included, and builds it again after a change', async () => {
    const find = async (query: string) => search(loadIndex((await get('/api/search.json')).body), query).map((hit) => hit.slug);
    expect(await find('tcp')).toContain('tcp');
    await write(path.join(dir, 'kb/notes/drafts/quokka/index.md'), '---\ntitle: Q\nsummary: s\ndraft: true\n---\n\nquokka\n');
    await vi.waitFor(async () => expect(await find('quokka')).toEqual(['quokka']), { timeout: 3000, interval: 100 });
  });

  test('reads nothing outside notes/ and vendor/', async () => {
    const secret = path.join(dir, 'kb', 'private', 'secret.txt');
    const attempts = [
      '/api/files/private/secret.txt',
      '/api/files/notes/../private/secret.txt',
      '/api/files/notes/%2e%2e/private/secret.txt',
      '/api/files/notes%2F..%2Fprivate%2Fsecret.txt',
      '/api/files/notes/..%5Cprivate%5Csecret.txt',
      '/api/files/notes/..\\private\\secret.txt',
      `/api/files/${encodeURIComponent(secret)}`,
      `/api/files/notes/${encodeURIComponent(secret)}`,
      '/..%2Fkb%2Fprivate%2Fsecret.txt',
      '/assets/..%2F..%2Fkb%2Fprivate%2Fsecret.txt',
      '/widgets/private/secret.html',
      '/widgets/notes/../private/secret.html',
      '/widgets/notes/%2e%2e/private/secret.html',
      '/widgets/notes%2F..%2Fprivate%2Fsecret.html',
      '/vendor/../private/secret.txt',
      '/vendor/%2e%2e/private/secret.txt',
      '/vendor/..%2Fprivate%2Fsecret.txt',
    ];
    for (const urlPath of attempts) {
      const res = await get(urlPath);
      expect([400, 404], urlPath).toContain(res.status);
      expect(res.body, urlPath).not.toMatch(/SECRET|secret\.txt/);
    }
  });

  test('refuses every method that could change files', async () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      expect((await get('/api/files/notes/net/tcp/index.md', {}, method)).status).toBe(405);
    }
  });

  test('sends a burst of changes under notes/ as one event', async () => {
    const stream = await open('/api/events');
    expect(stream.headers['content-type']).toMatch(/^text\/event-stream/);
    const written = ['notes/live/b/index.md', 'notes/live/c/index.md', 'notes/live/a/index.md'];
    const batch = new Promise<string[]>((resolve) => {
      let buffer = '';
      stream.setEncoding('utf8').on('data', (chunk: string) => {
        buffer += chunk;
        for (let end = buffer.indexOf('\n\n'); end >= 0; end = buffer.indexOf('\n\n')) {
          const lines = buffer.slice(0, end).split('\n');
          buffer = buffer.slice(end + 2);
          const data = lines.find((line) => line.startsWith('data: '));
          if (!lines.includes('event: change') || data === undefined) continue;
          const paths = JSON.parse(data.slice('data: '.length)) as string[];
          if (paths.some((p) => written.includes(p))) resolve(paths);
        }
      });
    });

    // An agent editing files one after another, so the file system reports them apart.
    const live = path.join(dir, 'kb/notes/live');
    await write(path.join(live, 'b/index.md'), '');
    await setTimeout(80);
    await write(path.join(live, 'c/index.md'), '');
    await write(path.join(live, 'c/.index.md.swp'), '');
    await setTimeout(80);
    // Editors save by deleting the file and writing it again.
    await unlink(path.join(live, 'a/index.md'));
    await write(path.join(live, 'a/index.md'), '');

    const paths = await batch;
    stream.destroy();
    expect(paths).toEqual(expect.arrayContaining(written));
    expect(paths.filter((p) => p.includes('/.'))).toEqual([]);
  });
});
