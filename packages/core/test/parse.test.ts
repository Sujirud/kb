import { describe, expect, test } from 'vitest';
import { createRegistry, defineComponent, parse, titleOf, z, type KbNode } from '../src/index.ts';

const none = createRegistry({});
const note = (body: string) => parse('notes/net/tcp/index.md', `---\ntitle: T\nsummary: S\n---\n${body}`, none);
const find = (node: KbNode, type: string): KbNode | undefined =>
  node.type === type ? node : node.children.map((c) => find(c, type)).find(Boolean);

describe('parse', () => {
  test('takes the slug from the folder name and the topics from the folders above it', () => {
    expect(note('')).toMatchObject({ slug: 'tcp', topics: ['net'] });
    expect(parse('notes/net/transport/tcp/index.md', '', none)).toMatchObject({ slug: 'tcp', topics: ['net', 'transport'] });
    expect(parse('notes/tcp/index.md', '', none)).toMatchObject({ slug: 'tcp', topics: [] });
  });

  test('names a note by its title, or by its slug when it has none', () => {
    expect(titleOf(note(''))).toBe('T');
    expect(titleOf(parse('notes/net/tcp/index.md', '---\nsummary: S\n---\n', none))).toBe('tcp');
  });

  test('keeps code fences as raw text, even when they contain tags', () => {
    const fence = find(note('```jinja\n{% for x in xs %}[[x]]{% endfor %}\n```\n').body, 'fence');
    expect(fence?.attributes).toEqual({ content: '{% for x in xs %}[[x]]{% endfor %}\n', language: 'jinja' });
    expect(fence?.children).toEqual([]);
  });

  test('gives tags their name, attributes and the file lines from opening to closing tag', () => {
    const tag = find(note('\n{% callout\n  type="note" %}\nข้อความ\n{% /callout %}\n').body, 'tag');
    expect(tag).toMatchObject({ name: 'callout', attributes: { type: 'note' }, loc: { start: 6, end: 9 } });
  });

  test('leaves out a tag that has no closing or no opening, but keeps what it holds', () => {
    const { body, issues } = note('\n{% callout %}\nไม่ปิด\n\n{% /quiz %}\n');
    expect(find(body, 'tag')).toBeUndefined();
    expect(find(body, 'paragraph')?.children[0].attributes.content).toBe('ไม่ปิด');
    expect(issues.map((i) => i.rule)).toEqual(['syntax/missing-closing', 'syntax/missing-opening']);
  });

  test('puts inline content directly under its block', () => {
    const paragraph = find(note('ข้อความ **หนา**\n').body, 'paragraph');
    expect(paragraph?.children.map((c) => c.type)).toEqual(['text', 'strong']);
  });

  test('turns Markdoc variables into plain data', () => {
    const body = note('ค่า {% $user.name %}\n\n{% callout title=$t %}\nx\n{% /callout %}\n').body;
    expect(find(body, 'variable')?.attributes).toEqual({ value: { variable: 'user.name' } });
    expect(find(body, 'tag')?.attributes).toEqual({ title: { variable: 't' } });
  });

  test('gives every heading an id made from its text, numbered when the text repeats', () => {
    const { headings } = note('## ทำไมต้อง `SYN` ก่อน?\n\n### ทำไมต้อง SYN ก่อน\n\n## สรุป {% #summary %}\n\n## ทำไมต้อง SYN ก่อน!\n\n## ???\n');
    expect(headings).toEqual([
      { level: 2, id: 'ทำไมต้อง-syn-ก่อน', text: 'ทำไมต้อง SYN ก่อน?' },
      { level: 3, id: 'ทำไมต้อง-syn-ก่อน-1', text: 'ทำไมต้อง SYN ก่อน' },
      { level: 2, id: 'summary', text: 'สรุป' },
      { level: 2, id: 'ทำไมต้อง-syn-ก่อน-2', text: 'ทำไมต้อง SYN ก่อน!' },
      { level: 2, id: 'heading', text: '???' },
    ]);
    expect(find(note('## ทำไมต้อง SYN\n').body, 'heading')?.attributes.id).toBe('ทำไมต้อง-syn');
  });

  test('gives each picture in the note folder its vault path, and reports a picture anywhere else', () => {
    const { body, files, issues } = note(
      'ภาพ ![หนึ่ง](one.svg) และ ![สอง](./assets/two.svg)\nต่อด้วย ![สาม](assets/../three.svg)\n\n' +
      '![ขึ้นไป](../up.svg)\n\n![จากราก](/root.svg)\n\n![เว็บอื่น](https://example.org/web.png)\n',
    );
    expect(files).toEqual([
      { path: 'notes/net/tcp/one.svg', kind: 'image', line: 5, col: 14 },
      { path: 'notes/net/tcp/assets/two.svg', kind: 'image', line: 5, col: 34 },
      { path: 'notes/net/tcp/three.svg', kind: 'image', line: 6, col: 16 },
    ]);
    expect(find(body, 'image')?.files?.src).toBe('notes/net/tcp/one.svg');
    expect(issues.map((i) => [i.rule, i.line, i.col])).toEqual([
      ['file/outside-note', 8, 11],
      ['file/outside-note', 10, 11],
      ['file/outside-note', 12, 13],
    ]);
    expect(find(parse('notes/net/tcp/index.md', '![ขึ้นไป](../up.svg)\n', none).body, 'image')?.files).toBeUndefined();
  });

  test('gives each document a tag runs the libraries the same tag asks for, wherever the tag names them', () => {
    const frame = defineComponent({
      name: 'frame',
      category: 'interactive',
      summary: 'A frame.',
      attributes: z.object({ libs: z.array(z.string()).optional(), page: z.string(), rows: z.string().optional() }),
      files: { libs: 'libraries', page: 'document', rows: 'data' },
      toDocument: () => [],
      render: async () => ({ default: null }),
    });
    const { body, files } = parse('notes/net/tcp/index.md', '{% frame libs=["d3", "topojson"] page="widgets/map.html" rows="data/x.csv" /%}\n', createRegistry({ frame }));
    expect(files).toEqual([
      { path: 'vendor/d3.js', kind: 'library', name: 'd3', line: 1, col: 16 },
      { path: 'vendor/topojson.js', kind: 'library', name: 'topojson', line: 1, col: 22 },
      { path: 'notes/net/tcp/widgets/map.html', kind: 'document', libraries: ['d3', 'topojson'], line: 1, col: 34 },
      { path: 'notes/net/tcp/data/x.csv', kind: 'data', line: 1, col: 58 },
    ]);
    expect(find(body, 'tag')).toMatchObject({
      files: { page: 'notes/net/tcp/widgets/map.html', rows: 'notes/net/tcp/data/x.csv' },
      libraries: ['d3', 'topojson'],
    });
  });

  test('reads a file stored with a byte order mark and CRLF or CR line ends as the same file with LF', () => {
    const lf = '---\ntitle: T\nsummary: S\n---\n\n## หัวข้อ\n\nบรรทัดแรก\nบรรทัดสอง ![รูป](a.svg)\n\nตัว\uFEFFกลางคำยังอยู่\n';
    const stored = `\uFEFF${lf.replaceAll('\n', '\r\n').replace('บรรทัดแรก\r\n', 'บรรทัดแรก\r')}`;
    expect(parse('notes/net/tcp/index.md', stored, none)).toEqual(parse('notes/net/tcp/index.md', lf, none));
    // Only the mark that opens the file is taken out; one inside the text is part of it.
    expect(JSON.stringify(parse('notes/net/tcp/index.md', stored, none).body)).toContain('ตัว\uFEFFกลาง');
  });

  test('gives a # heading in the body the second level, since the title is the only first-level heading', () => {
    const { body, headings } = note('# ส่วนแรก\n\n## ย่อย\n\n### ลึก\n');
    expect(headings.map((h) => h.level)).toEqual([2, 2, 3]);
    expect(find(body, 'heading')?.attributes.level).toBe(2);
  });
});
