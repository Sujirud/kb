import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadRegistry, NodeVault } from '@kb/app/node';
import { listUncheckedNotes, type Vault } from '@kb/core';
import { buildIndex, excerpt, search } from '@kb/core/search';
import { describe, expect, test } from 'vitest';
import { fixture, kb } from './run.ts';

const valid = fixture('valid');
const sample = fileURLToPath(new URL('../../../fixtures/search/', import.meta.url));

describe('kb search', () => {
  test('prints the path and title of each note it finds, then its summary', async () => {
    expect(await kb(valid, 'search', 'three-way', 'handshake')).toEqual({
      code: 0,
      stdout: 'notes/networking/tcp-handshake/index.md  TCP handshake\n  ทำไม TCP ต้องยืนยันการเชื่อมต่อ 3 ขั้นก่อนส่งข้อมูล\n',
      stderr: '',
    });
  });

  test('says when nothing matches, and asks for a query when there is none', async () => {
    expect(await kb(valid, 'search', 'zzz')).toEqual({ code: 0, stdout: 'No notes match "zzz".\n', stderr: '' });
    expect(await kb(valid, 'search')).toEqual({ code: 2, stdout: '', stderr: 'Give a query, as in: npx --no kb search "tcp handshake"\n' });
  });
});

describe('search with the components of this repository', async () => {
  const registry = await loadRegistry(fileURLToPath(new URL('../../../', import.meta.url)));
  const path = 'notes/protocols/index.md';
  const indexOf = async (body: string) => {
    const text = `---\ntitle: โปรโตคอล\nsummary: s\n---\n\n${body}`;
    const vault: Vault = { list: async () => [path], read: async () => text };
    return buildIndex(await listUncheckedNotes(vault), registry);
  };

  test('finds a quiz by its questions and options, shows none of the marks of the right ones, and finds nothing by its explanations', async () => {
    const index = await indexOf(`{% quiz %}
{% question id="proto1" %}
โปรโตคอลใดส่งข้อมูลโดยไม่ต้องเชื่อมต่อก่อน?

- [ ] TCP
- [x] UDP

{% explain %}
ส่ง datagram ได้ทันที
{% /explain %}
{% /question %}
{% /quiz %}
`);
    expect(search(index, 'udp').map((hit) => hit.path)).toEqual([path]);
    expect(excerpt(index, path, 'udp').map((piece) => piece.text).join('')).toMatch(/ต่อก่อน\? TCP UDP$/);
    expect(search(index, 'datagram')).toEqual([]);
  });

  test('finds flashcards by the front of each card and never by a back, which answers it', async () => {
    const index = await indexOf(`{% flashcards %}
{% card id="proto2" %}
SYN ย่อมาจากอะไร
{% back %}
Synchronize
{% /back %}
{% /card %}
{% /flashcards %}
`);
    expect(search(index, 'syn').map((hit) => hit.path)).toEqual([path]);
    expect(search(index, 'synchronize')).toEqual([]);
  });

  test('finds a callout by its title, shown before its text, and never by the name of a type that has no title', async () => {
    const index = await indexOf(`{% callout type="warning" title="ถ้าเห็น RST" %}
การเชื่อมต่อถูกตัดทันที
{% /callout %}

{% callout type="warning" %}
Close the socket first.
{% /callout %}
`);
    expect(search(index, 'rst').map((hit) => hit.path)).toEqual([path]);
    expect(excerpt(index, path, 'rst').map((piece) => piece.text).join('')).toMatch(/^ถ้าเห็น RST การเชื่อมต่อถูกตัดทันที Close/);
    expect(search(index, 'คำเตือน')).toEqual([]);
  });
});

interface Query {
  query: string;
  expect: string;
  tests: string;
}

// The ranking on the sample vault in fixtures/search/, whose README says what each list of queries is for.
describe('search ranking on fixtures/search', async () => {
  const notes = await listUncheckedNotes(new NodeVault(sample));
  const index = buildIndex(notes, await loadRegistry(fileURLToPath(new URL('../../../', import.meta.url))));
  const misses = (file: string) => {
    const queries: Query[] = JSON.parse(readFileSync(`${sample}${file}`, 'utf8'));
    const missed = queries.flatMap((q) => {
      const top = search(index, q.query).slice(0, 5).map((hit) => hit.slug);
      return top.includes(q.expect) ? [] : [`${q.query} → ${q.expect} (${q.tests}); top 5: ${top.join(', ')}`];
    });
    return { missed, allowed: Math.floor(queries.length / 10) };
  };

  test.each(['owner-queries.json', 'queries.json'])('at least 90% of %s find their note in the top 5', (file) => {
    const { missed, allowed } = misses(file);
    expect(missed.length, missed.join('\n')).toBeLessThanOrEqual(allowed);
  });

  test('every query in punctuated.json finds its note in the top 5', () => {
    expect(misses('punctuated.json').missed).toEqual([]);
  });

  // A tag in a note's header links to the search for it, which must list every note with that tag. Core keeps such a
  // note however low it scores; this checks that real tags, Thai and English, find their notes at all.
  test('the search for a tag finds every note with that tag', () => {
    const tags = new Set(notes.flatMap((note) => note.frontmatter.tags));
    const lost = [...tags].flatMap((tag) => {
      const found = new Set(search(index, tag).map((hit) => hit.path));
      return notes.filter((note) => note.frontmatter.tags.includes(tag) && !found.has(note.path)).map((note) => `${tag}: ${note.slug}`);
    });
    expect(lost).toEqual([]);
  });
});
