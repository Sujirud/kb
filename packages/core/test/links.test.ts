import { describe, expect, test } from 'vitest';
import { backlinks, createRegistry, format, linkIndex, linkText, parse, resolveLink, validate, type KbNode, type Note, type VaultModel } from '../src/index.ts';

const registry = createRegistry({});
const note = (path: string, front: string[], ...body: string[]): Note => parse(path, ['---', ...front, '---', ...body, ''].join('\n'), registry);
const tcp = note('notes/net/tcp-handshake/index.md', ['title: TCP handshake', 'summary: s', 'aliases: [three-way handshake]'], '## สามขั้นตอน');
const seq = note('notes/net/sequence-number/index.md', ['title: เลขลำดับ', 'summary: s']);
const model: VaultModel = { files: [], libraries: [], notes: [tcp, seq], registry };
const body = (...lines: string[]) => ['---', 'title: T', 'summary: S', '---', ...lines, ''].join('\n');

function linksIn(node: KbNode): unknown[] {
  return node.type === 'wikilink' ? [node.attributes] : node.children.flatMap(linksIn);
}

describe('parse', () => {
  test('reads [[slug#heading|text]] in prose and table cells, but not in code', () => {
    const parsed = parse('notes/a/index.md', body('ดู [[tcp-handshake#สามขั้นตอน|การจับมือ]] และ `[[code]]`', '', '| a |', '| - |', '| [[b\\|c]] |', '', '```', '[[fence]]', '```'), registry);
    expect(linksIn(parsed.body)).toEqual([{ target: 'tcp-handshake', heading: 'สามขั้นตอน', text: 'การจับมือ' }, { target: 'b', text: 'c' }]);
    expect(parsed.links.map(({ line, col }) => [line, col])).toEqual([[5, 4], [9, 3]]);
    expect(parsed.issues).toEqual([]);
  });

  test('puts a link that is not one at its own place, past a link with the same text before it', () => {
    const parsed = parse('notes/a/index.md', body('See [[x|the note]] and later [[x|the note]](y).', '', '[[x|g]] then [[x|*g*]]'), registry);
    expect(parsed.issues.map(({ rule, line, col }) => [rule, line, col])).toEqual([['link/not-a-link', 5, 30], ['link/not-a-link', 7, 14]]);
  });

  test('finds where a link is written past code spans that hold the same text', () => {
    const parsed = parse('notes/a/index.md', body('`[[x]]` แล้ว [[x]]'), registry);
    expect(parsed.links).toEqual([{ target: 'x', line: 5, col: 14 }]);
  });
});

describe('resolveLink', () => {
  const index = linkIndex([tcp, seq]);

  test('finds a note by slug, then by title or alias in any case and spacing', () => {
    expect(resolveLink('tcp-handshake', index)).toEqual({ note: tcp, by: 'slug' });
    expect(resolveLink('tcp  Handshake', index)).toEqual({ note: tcp, by: 'title' });
    expect(resolveLink('Three-Way Handshake', index)).toEqual({ note: tcp, by: 'alias' });
    expect(resolveLink('udp', index)).toBeUndefined();
  });

  test('gives every note a name fits when there is more than one', () => {
    const other = note('notes/b/tcp/index.md', ['title: Three-way handshake', 'summary: s']);
    expect(resolveLink('three-way handshake', linkIndex([tcp, seq, other]))).toEqual({ ambiguous: [tcp, other] });
  });

  test('shows the text after "|", or the title of a note named by slug and the name as written for any other', () => {
    expect(linkText({ target: 'tcp-handshake', text: 'การจับมือ' }, tcp)).toBe('การจับมือ');
    expect(linkText({ target: 'tcp-handshake', heading: 'สามขั้นตอน' }, tcp)).toBe('TCP handshake › สามขั้นตอน');
    expect(linkText({ target: 'three-way handshake' }, tcp)).toBe('three-way handshake');
    expect(linkText({ target: 'udp' })).toBe('udp');
  });
});

describe('format', () => {
  test('writes a link by title or alias with the slug, keeping what readers see', () => {
    const text = body(
      'ดู [[TCP handshake]], [[three-way handshake|การจับมือ]] และ [[เลขลำดับ#ที่มา]]',
      '',
      '| a |',
      '| - |',
      '| [[TCP handshake]] [[tcp handshake\\|จับมือ]] |',
    );
    expect(format(text, model)).toBe(body(
      'ดู [[tcp-handshake|TCP handshake]], [[tcp-handshake|การจับมือ]] และ [[sequence-number#ที่มา|เลขลำดับ › ที่มา]]',
      '',
      '| a |',
      '| - |',
      '| [[tcp-handshake\\|TCP handshake]] [[tcp-handshake\\|จับมือ]] |',
    ));
  });

  test('keeps the escapes of the name as written', () => {
    const text = body('[[TCP \\*handshake\\*]]');
    const stars = note('notes/x/stars/index.md', ['title: TCP *handshake*', 'summary: s']);
    expect(format(text, { ...model, notes: [stars] })).toBe(body('[[stars|TCP \\*handshake\\*]]'));
  });

  test('leaves links by slug, to no note or to several, and text in code as they are', () => {
    const other = note('notes/b/other/index.md', ['title: เลขลำดับ', 'summary: s']);
    const text = body('[[tcp-handshake]] [[udp]] [[เลขลำดับ]] `[[TCP handshake]]`');
    expect(format(text, { ...model, notes: [tcp, seq, other] })).toBe(text);
  });
});

describe('backlinks', () => {
  test('lists each note that links to the note once, by slug, title or alias, in Thai title order', () => {
    const a = note('notes/a/a/index.md', ['title: Zebra', 'summary: s'], '[[tcp-handshake]] [[TCP handshake#สามขั้นตอน]]');
    const b = note('notes/a/b/index.md', ['title: กระบวนการ', 'summary: s'], '[[three-way handshake]]');
    const self = note('notes/net/tcp-handshake/index.md', ['title: TCP handshake', 'summary: s', 'aliases: [three-way handshake]'], '[[tcp-handshake]]');
    const none = note('notes/a/c/index.md', ['title: Alpha', 'summary: s'], '[[sequence-number]] `[[tcp-handshake]]`');
    expect(backlinks(self, [a, b, self, none, seq]).map((n) => n.slug)).toEqual(['b', 'a']);
  });
});

describe('link checks', () => {
  test('a link to a heading with an id of its own names the id, and the error for its text says so', () => {
    const target = note('notes/net/timer/index.md', ['title: Timer', 'summary: s'], '## Retry timer {% #rto %}');
    const from = note('notes/net/from/index.md', ['title: From', 'summary: s'], '[[timer#rto]] [[timer#Retry timer]]');
    const issues = validate({ files: [target.path, from.path], libraries: [], notes: [target, from], registry });
    expect(issues.map(({ rule, col, message }) => [rule, col, message])).toEqual([
      ['link/missing-heading', 15, 'The heading "Retry timer" of note "timer" has the id "rto", so a link names it as [[timer#rto]].'],
    ]);
  });
});

