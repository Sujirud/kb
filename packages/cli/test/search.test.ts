import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadRegistry, NodeVault } from '@kb/app/node';
import { listUncheckedNotes } from '@kb/core';
import { buildIndex, search } from '@kb/core/search';
import { describe, expect, test } from 'vitest';

const bin = fileURLToPath(new URL('../bin/kb.ts', import.meta.url));
const valid = fileURLToPath(new URL('../../../fixtures/check/valid/', import.meta.url));
const fixture = fileURLToPath(new URL('../../../fixtures/search/', import.meta.url));

function kb(...args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(process.execPath, [bin, ...args], { cwd: valid }, (error, stdout, stderr) => {
      resolve({ code: error ? Number(error.code) : 0, stdout, stderr });
    });
  });
}

describe('kb search', () => {
  test('prints the path and title of each note it finds, then its summary', async () => {
    expect(await kb('search', 'three-way', 'handshake')).toEqual({
      code: 0,
      stdout: 'notes/networking/tcp-handshake/index.md  TCP handshake\n  ทำไม TCP ต้องยืนยันการเชื่อมต่อ 3 ขั้นก่อนส่งข้อมูล\n',
      stderr: '',
    });
  });

  test('says when nothing matches, and asks for a query when there is none', async () => {
    expect(await kb('search', 'zzz')).toEqual({ code: 0, stdout: 'No notes match "zzz".\n', stderr: '' });
    expect(await kb('search')).toEqual({ code: 2, stdout: '', stderr: 'Give a query, as in: npx --no kb search "tcp handshake"\n' });
  });
});

interface Query {
  query: string;
  expect: string;
  tests: string;
}

// The ranking on the sample vault in fixtures/search/, whose README says what each list of queries is for.
describe('search ranking on fixtures/search', async () => {
  const notes = await listUncheckedNotes(new NodeVault(fixture));
  const index = buildIndex(notes, await loadRegistry(fileURLToPath(new URL('../../../', import.meta.url))));
  const misses = (file: string) => {
    const queries: Query[] = JSON.parse(readFileSync(`${fixture}${file}`, 'utf8'));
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
