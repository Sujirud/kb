import { describe, expect, test } from 'vitest';
import { createRegistry, defineComponent, defineFence, linkIndex, parse, toDocBlocks, z, type DocBlock } from '../src/index.ts';

const text = (value: string) => ({ type: 'text', text: value }) as const;
const paragraph = (...values: string[]): DocBlock => ({ type: 'paragraph', text: values.map(text) });
const view = async () => ({ default: null });

const box = defineComponent({
  name: 'box',
  category: 'text',
  summary: 'A box.',
  attributes: z.object({ title: z.string().optional() }),
  toDocument: ({ attributes, children }, context) => [
    { type: 'box', tone: 'note', ...(attributes.title && { title: [text(attributes.title)] }), blocks: context.blocks(children) },
  ],
  render: view,
});
const broken = defineComponent({
  name: 'broken',
  category: 'text',
  summary: 'Gives a block no exporter knows.',
  attributes: z.object({}),
  toDocument: () => [{ type: 'video' } as unknown as DocBlock],
  render: view,
});
const chart = defineFence({
  name: 'chart',
  category: 'diagram',
  summary: 'A chart.',
  toDocument: ({ children }, context) => [context.drawing(), paragraph(children)],
  render: view,
});
const registry = createRegistry({ box, broken, chart });

const blocks = (body: string) => {
  const note = parse('notes/net/tcp/index.md', `---\ntitle: T\nsummary: S\n---\n${body}`, registry);
  return toDocBlocks(note.body.children, registry, linkIndex([]), note.footnotes);
};

describe('toDocBlocks', () => {
  test('turns Markdown into blocks, with each picture as a block of its own', () => {
    const body = [
      '## หัวข้อ',
      'ข้อความ **หนา** *เอียง* ~~ขีด~~ `code` [ลิงก์](https://example.org)\nบรรทัดต่อ',
      'ก่อน ![กลาง](b.svg) หลัง ![นอก](https://example.org/x.png)',
      '- ข้อหนึ่ง\n- ข้อสอง\n  1. ย่อย',
      '> คำพูด',
      '---',
      '```js\nx\n```',
      '| ก | ข |\n| :-- | --: |\n| 1 | 2 |',
      '{% unknown %}\nเนื้อหาของ tag ที่ไม่รู้จัก\n{% /unknown %}',
    ].join('\n\n');
    expect(blocks(body)).toEqual([
      { type: 'heading', level: 2, id: 'หัวข้อ', text: [text('หัวข้อ')] },
      {
        type: 'paragraph',
        text: [
          text('ข้อความ '),
          { type: 'strong', children: [text('หนา')] },
          text(' '),
          { type: 'em', children: [text('เอียง')] },
          text(' '),
          { type: 'strike', children: [text('ขีด')] },
          text(' '),
          { type: 'code', text: 'code' },
          text(' '),
          { type: 'link', href: 'https://example.org', children: [text('ลิงก์')] },
          text(' '),
          text('บรรทัดต่อ'),
        ],
      },
      paragraph('ก่อน '),
      { type: 'image', file: 'notes/net/tcp/b.svg', alt: 'กลาง' },
      paragraph(' หลัง '),
      paragraph('นอก'),
      { type: 'list', ordered: false, items: [[paragraph('ข้อหนึ่ง')], [paragraph('ข้อสอง'), { type: 'list', ordered: true, items: [[paragraph('ย่อย')]] }]] },
      { type: 'quote', blocks: [paragraph('คำพูด')] },
      { type: 'rule' },
      { type: 'code', language: 'js', text: 'x' },
      { type: 'table', align: ['left', 'right'], head: [[text('ก')], [text('ข')]], rows: [[[text('1')], [text('2')]]] },
      paragraph('เนื้อหาของ tag ที่ไม่รู้จัก'),
    ]);
  });

  test('links to a note by slug and heading id with the text readers see, and leaves a link to a note not given as text', () => {
    const udp = parse('notes/net/udp/index.md', '---\ntitle: UDP\nsummary: S\n---\n', registry);
    const note = parse('notes/net/tcp/index.md', '---\ntitle: T\nsummary: S\n---\n[[UDP#หัวข้อ ไทย]] [[udp|ดู]] [[draft]]\n', registry);
    expect(toDocBlocks(note.body.children, registry, linkIndex([udp]), note.footnotes)).toEqual([{
      type: 'paragraph',
      text: [
        { type: 'note-link', slug: 'udp', id: 'หัวข้อ-ไทย', children: [text('UDP › หัวข้อ ไทย')] },
        text(' '),
        { type: 'note-link', slug: 'udp', children: [text('ดู')] },
        text(' '),
        text('draft'),
      ],
    }]);
  });

  test('puts the text of a footnote at each reference to it, and the definitions nowhere else', () => {
    const b = { type: 'footnote', label: 'b', children: [text('บี'), text('[^a]')] } as const;
    const a = { type: 'footnote', label: 'a', children: [{ type: 'strong', children: [text('เอ')] }, text(' ดู'), b] } as const;
    expect(blocks('ก[^a] ข[^a] ค[^x]\n\n[^a]: **เอ** ดู[^b]\n[^b]: บี[^a]\n')).toEqual([{
      type: 'paragraph',
      text: [text('ก'), a, text(' ข'), a, text(' ค'), text('[^x]')],
    }]);
  });

  test("gives a component's tag the blocks of its toDocument, and stops at blocks that are not DocBlocks", () => {
    expect(blocks('{% box title="หัว" %}\nข้างใน\n\n{% box %}\nซ้อน\n{% /box %}\n{% /box %}\n')).toEqual([
      { type: 'box', tone: 'note', title: [text('หัว')], blocks: [paragraph('ข้างใน'), { type: 'box', tone: 'note', blocks: [paragraph('ซ้อน')] }] },
    ]);
    expect(() => blocks('{% broken /%}\n')).toThrow(/^toDocument of broken returned blocks that are not DocBlocks:/);
  });

  test("gives a component's code fence the blocks of its toDocument, and leaves other fences as code", () => {
    expect(blocks('```chart\n1 2\n```\n\n```js\nlet a;\n```\n')).toEqual([
      { type: 'drawing', node: expect.objectContaining({ type: 'fence' }) },
      paragraph('1 2'),
      { type: 'code', language: 'js', text: 'let a;' },
    ]);
  });

  test('gives each drawing the node of the component that asked for it, inside another component too', () => {
    const drawn = (list: DocBlock[]): string[] =>
      list.flatMap((b) => (b.type === 'drawing' ? [String(b.node.attributes.content)] : b.type === 'box' ? drawn(b.blocks) : []));
    expect(drawn(blocks('```chart\n1\n```\n\n{% box %}\n```chart\n2\n```\n{% /box %}\n'))).toEqual(['1\n', '2\n']);
  });
});
