import { describe, expect, test } from 'vitest';
import { createRegistry, format, parse, type Footnote, type KbNode, type VaultModel } from '../src/index.ts';

const registry = createRegistry({});
const body = (...lines: string[]) => ['---', 'title: T', 'summary: S', '---', ...lines, ''].join('\n');
const note = (...lines: string[]) => parse('notes/net/tcp/index.md', body(...lines), registry);

function textOf(nodes: KbNode[]): string {
  return nodes.map((node) => (node.type === 'text' ? String(node.attributes.content) : textOf(node.children))).join('');
}
const shown = (footnotes: Footnote[]) => footnotes.map((f) => ({ label: f.label, text: textOf(f.content), refs: f.refs.length }));
const types = (node: KbNode): string[] => [node.type, ...node.children.flatMap(types)];

describe('footnotes', () => {
  test('a one-word definition is a footnote, not a link from its reference to the word', () => {
    const parsed = note('สุ่มเลข[^isn]', '', '[^isn]: RFC9293');
    expect(shown(parsed.footnotes)).toEqual([{ label: 'isn', text: 'RFC9293', refs: 1 }]);
    expect(types(parsed.body)).not.toContain('link');
    expect(parsed.issues).toEqual([]);
  });

  test('a definition ends the paragraph above it and leaves a link definition below it to its links', () => {
    const parsed = note('ข้อความ[^a]', '[^a]: ประโยคที่ยาวกว่าหนึ่งคำ', '[rfc]: https://example.com/rfc', '', 'ดู [RFC][rfc]');
    expect(parsed.body.children.map((n) => [n.type, n.loc.start])).toEqual([['paragraph', 5], ['footnote', 6], ['paragraph', 9]]);
    expect(shown(parsed.footnotes)).toEqual([{ label: 'a', text: 'ประโยคที่ยาวกว่าหนึ่งคำ', refs: 1 }]);
    expect(parsed.body.children[2].children[1]).toMatchObject({ type: 'link', attributes: { href: 'https://example.com/rfc' } });
  });

  test('numbers footnotes by their first reference, wherever it is, and one footnote takes all its references', () => {
    const parsed = note('## หัวข้อ[^h]', '', 'ก[^b] ข[^a] ค[^b]', '', '| x |', '| - |', '| [^t] |', '', '[^a]: เอ', '[^b]: บี', '[^t]: ตาราง', '[^h]: หัว');
    expect(shown(parsed.footnotes)).toEqual([
      { label: 'h', text: 'หัว', refs: 1 },
      { label: 'b', text: 'บี', refs: 2 },
      { label: 'a', text: 'เอ', refs: 1 },
      { label: 't', text: 'ตาราง', refs: 1 },
    ]);
    expect(parsed.headings).toEqual([{ level: 2, id: 'หัวข้อ', text: 'หัวข้อ' }]);
  });

  test('code spans, code fences and escaped brackets hold no references', () => {
    const parsed = note('`[^a]` \\[^a]', '', '```', '[^a]', '```', '', '[^a]: เอ');
    expect(parsed.footnotes).toEqual([]);
    expect(parsed.issues.map((i) => i.rule)).toEqual(['footnote/unused']);
  });

  test('reports each mistake where it is written', () => {
    const parsed = note('`[^x]` แล้ว [^x] และ [^a]', '', '[^a]: หนึ่ง', '> [^a]: สอง', '[^b]: ไม่มีใครอ้าง');
    expect(parsed.issues.map((i) => `${i.line}:${i.col} ${i.rule}`).sort()).toEqual([
      '5:13 footnote/missing-definition',
      '8:3 footnote/duplicate-label',
      '9:1 footnote/unused',
    ]);
    expect(shown(parsed.footnotes)).toEqual([{ label: 'a', text: 'หนึ่ง', refs: 1 }]);
  });

  test('a link in a footnote is a link like one in the text, which kb fmt writes with its slug', () => {
    const udp = parse('notes/net/udp/index.md', body().replace('title: T', 'title: UDP'), registry);
    const text = body('ดู[^u]', '', '[^u]: เทียบกับ [[UDP]]');
    expect(parse('notes/net/tcp/index.md', text, registry).links).toEqual([{ target: 'UDP', line: 7, col: 16 }]);
    const model: VaultModel = { files: [], libraries: [], notes: [udp], registry };
    expect(format(text, model)).toBe(body('ดู[^u]', '', '[^u]: เทียบกับ [[udp|UDP]]'));
  });
});
