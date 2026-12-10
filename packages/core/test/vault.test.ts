import { describe, expect, test } from 'vitest';
import { listLinkedNotes, listNotes, type LinkCache, type Vault } from '../src/index.ts';

function memoryVault(files: Record<string, string>): Vault {
  return {
    async list(prefix) {
      return Object.keys(files).filter((path) => path.startsWith(`${prefix}/`));
    },
    async read(path) {
      return files[path];
    },
  };
}

describe('listNotes', () => {
  test('lists every note with its frontmatter, sorted by path, and skips hidden folders and other files', async () => {
    const vault = memoryVault({
      // Stored with a byte order mark and CRLF, as an editor on Windows may save it.
      'notes/net/udp/index.md': '\uFEFF---\r\ntitle: UDP\r\nsummary: s\r\ndraft: true\r\n---\r\n',
      'notes/net/tcp/index.md': '---\ntitle: TCP\nsummary: s\ntags: [net]\n---\n# TCP\n',
      'notes/net/tcp/data/table.csv': 'a,b',
      'notes/.trash/old/index.md': '---\ntitle: Old\nsummary: s\n---\n',
    });
    expect(await listNotes(vault)).toEqual([
      { path: 'notes/net/tcp/index.md', slug: 'tcp', topics: ['net'], frontmatter: { title: 'TCP', summary: 's', tags: ['net'], aliases: [], draft: false } },
      { path: 'notes/net/udp/index.md', slug: 'udp', topics: ['net'], frontmatter: { title: 'UDP', summary: 's', tags: [], aliases: [], draft: true } },
    ]);
  });
});

describe('listLinkedNotes', () => {
  test('reads the links of a note again only when its text changed', async () => {
    const files: Record<string, string> = {
      'notes/a/index.md': '---\ntitle: A\nsummary: s\n---\n[[b]]\n',
      'notes/b/index.md': '---\ntitle: B\nsummary: s\n---\n',
    };
    const cache: LinkCache = new Map();
    const [a, b] = await listLinkedNotes(memoryVault(files), cache);
    expect(a.links).toEqual([{ target: 'b' }]);
    files['notes/a/index.md'] = '---\ntitle: A\nsummary: s\n---\n[[c]]\n';
    const [changed, same] = await listLinkedNotes(memoryVault(files), cache);
    expect(changed.links).toEqual([{ target: 'c' }]);
    expect(same).toBe(b);
  });
});
