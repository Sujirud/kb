import { describe, expect, test } from 'vitest';
import { buildDocument, createRegistry, defineComponent, defineFence, documentSections, fillPictures, isTag, linkIndex, parse, z, type Doc, type DocBlock, type DocumentOptions, type KbNode } from '../src/index.ts';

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
// Asks "a or b?" for each child tag, whose text is the right options, such as "ab" for both.
const ask = defineComponent({
  name: 'ask',
  category: 'review',
  summary: 'Questions.',
  attributes: z.object({}),
  childTags: { q: z.object({ right: z.string() }) },
  toDocument: ({ children }, context) => [
    context.choices(
      'ถาม',
      children.filter((node) => isTag(node, 'q')).map((q) => ({
        prompt: context.blocks(q.children),
        options: ['a', 'b'].map((name) => ({ correct: String(q.attributes.right).includes(name), blocks: [paragraph(name)] })),
        explain: [paragraph(`because ${q.attributes.right}`)],
      })),
    ),
  ],
  render: view,
});
const registry = createRegistry({ ask, box, broken, chart });

const document = (body: string, options?: DocumentOptions) =>
  buildDocument(parse('notes/net/tcp/index.md', `---\ntitle: T\nsummary: S\n---\n${body}`, registry), registry, linkIndex([]), options);
const blocks = (body: string) => document(body).blocks;

describe('buildDocument', () => {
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
    expect(buildDocument(note, registry, linkIndex([udp])).blocks).toEqual([{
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

  test("gives a component's code fence the blocks of its toDocument, each drawing with the node that asked for it, and leaves other fences as code", () => {
    const drawing = (content: string) => ({ type: 'drawing', node: expect.objectContaining({ type: 'fence', attributes: expect.objectContaining({ content }) }) });
    expect(blocks('```chart\n1\n```\n\n{% box %}\n```chart\n2\n```\n{% /box %}\n\n```js\nlet a;\n```\n')).toEqual([
      drawing('1\n'),
      paragraph('1'),
      { type: 'box', tone: 'note', blocks: [drawing('2\n'), paragraph('2')] },
      { type: 'code', language: 'js', text: 'let a;' },
    ]);
  });

  const question = (right: string, prompt: string) => `{% q right="${right}" %}\n${prompt}\n{% /q %}`;
  const asked = (number: number, several: boolean, prompt: string) => ({ number, several, prompt: [paragraph(prompt)], options: [[paragraph('a')], [paragraph('b')]] });

  test('numbers questions through the whole document, and gives what answers them only in the answers', () => {
    const body = `{% ask %}\n${question('b', 'หนึ่ง')}\n\n${question('ab', 'สอง')}\n{% /ask %}\n\n{% box %}\n{% ask %}\n${question('a', 'สาม')}\n{% /ask %}\n{% /box %}\n`;
    const { blocks, answers } = document(body);
    expect(blocks).toEqual([
      { type: 'choices', label: 'ถาม', questions: [asked(1, false, 'หนึ่ง'), asked(2, true, 'สอง')] },
      { type: 'box', tone: 'note', blocks: [{ type: 'choices', label: 'ถาม', questions: [asked(3, false, 'สาม')] }] },
    ]);
    expect(answers).toEqual([
      { number: 1, right: [[paragraph('b')]], explain: [paragraph('because b')] },
      { number: 2, right: [[paragraph('a')], [paragraph('b')]], explain: [paragraph('because ab')] },
      { number: 3, right: [[paragraph('a')]], explain: [paragraph('because a')] },
    ]);
    expect(document(body, { omitAnswers: true })).toEqual({ ...document(body), answers: [] });
  });

  test('lists as sections the headings that omitSections takes, and no smaller or nested one', () => {
    const note = parse('notes/net/tcp/index.md', '---\ntitle: T\nsummary: S\n---\nนำ\n\n## ก\n\n### ย่อย\n\n{% box %}\n## ในกล่อง\n{% /box %}\n\n## ข\n', registry);
    const ids = documentSections(note).map(({ id }) => id);
    expect(ids).toEqual(['ก', 'ข']);
    expect(buildDocument(note, registry, linkIndex([]), { omitSections: ids }).blocks).toEqual([paragraph('นำ')]);
  });

  test('holds a component that its schema rejects as the place for what the app says of it, beside the rest of the note', () => {
    const place = expect.objectContaining({ type: 'drawing', node: expect.objectContaining({ name: 'box' }) });
    expect(blocks('ก่อน\n\n{% box title=5 %}\nในกล่อง\n{% /box %}\n\nหลัง\n')).toEqual([paragraph('ก่อน'), place, paragraph('หลัง')]);
  });

  test('leaves out sections with all they hold, footnotes and questions included, and numbers the rest from 1', () => {
    const body = [
      'นำ',
      `## ก\n\nเอ[^a]\n\n### ย่อย\n\n{% ask %}\n${question('a', 'ของ ก')}\n{% /ask %}`,
      `## ข\n\nบี[^b]\n\n{% ask %}\n${question('b', 'ของ ข')}\n{% /ask %}`,
      '[^a]: เชิงอรรถเอ\n[^b]: เชิงอรรถบี',
    ].join('\n\n');
    const { blocks, answers } = document(body, { omitSections: ['ก'] });
    expect(blocks).toEqual([
      paragraph('นำ'),
      { type: 'heading', level: 2, id: 'ข', text: [text('ข')] },
      { type: 'paragraph', text: [text('บี'), { type: 'footnote', label: 'b', children: [text('เชิงอรรถบี')] }] },
      { type: 'choices', label: 'ถาม', questions: [asked(1, false, 'ของ ข')] },
    ]);
    expect(answers.map(({ number, right }) => [number, right])).toEqual([[1, [[paragraph('b')]]]]);
  });

  test('leaves out components by name, tags and fences, wherever they are, with their answers', () => {
    const body = `ก่อน\n\n{% box %}\n\`\`\`chart\n1\n\`\`\`\n\nในกล่อง\n{% /box %}\n\n{% ask %}\n${question('a', 'ถาม')}\n{% /ask %}\n`;
    expect(document(body, { omitComponents: ['ask', 'chart'] })).toMatchObject({
      blocks: [paragraph('ก่อน'), { type: 'box', tone: 'note', blocks: [paragraph('ในกล่อง')] }],
      answers: [],
    });
  });

  test('leaves out the boxes, quotes and list items that an omitted component leaves empty, with headings and lines in them, and no other', () => {
    const chart = '```chart\n1\n```';
    const body = [
      `{% box title="หาย" %}\n### ในกล่อง\n\n${chart}\n{% /box %}`,
      `> ${chart.replaceAll('\n', '\n> ')}`,
      `- ${chart.replaceAll('\n', '\n  ')}`,
      `- เหลือ\n- ${chart.replaceAll('\n', '\n  ')}\n-\n`,
      `### หายพร้อมเส้น\n\n${chart}\n\n---\n\n### ต่อไป`,
      '{% box %}\n{% /box %}',
      '---',
    ].join('\n\ntext\n\n');
    expect(document(body, { omitComponents: ['chart'] }).blocks.filter((b) => b.type !== 'paragraph')).toEqual([
      { type: 'list', ordered: false, items: [[paragraph('เหลือ')], []] },
      { type: 'heading', level: 3, id: 'ต่อไป', text: [text('ต่อไป')] },
      { type: 'box', tone: 'note', blocks: [] },
      { type: 'rule' },
    ]);
  });

  test('leaves out a heading that an omitted component leaves empty, and the headings above it left empty too', () => {
    const quiz = `{% ask %}\n${question('a', 'ถาม')}\n{% /ask %}`;
    const headings = (body: string[], options?: DocumentOptions) =>
      document(body.join('\n\n'), options).blocks.flatMap((b) => (b.type === 'heading' ? [b.id] : []));
    const body = ['## เหลือ', 'เอ[^a]', '### หาย', quiz, '## ว่างตาม', '### ว่าง', quiz, '## ว่างแต่แรก', '## ท้าย', quiz, '[^a]: เชิงอรรถ'];
    expect(headings(body, { omitComponents: ['ask'] })).toEqual(['เหลือ', 'ว่างแต่แรก']);
    expect(headings(body)).toEqual(['เหลือ', 'หาย', 'ว่างตาม', 'ว่าง', 'ว่างแต่แรก', 'ท้าย']);
  });
});

test('fillPictures puts pictures in place of the drawings and images of the body and the answers, however deep, and leaves out those without one', async () => {
  const drawing = (name: string): DocBlock => ({ type: 'drawing', node: { attributes: { name } } as unknown as KbNode });
  const doc: Doc = {
    slug: 'a',
    title: 'A',
    summary: '',
    tags: [],
    blocks: [
      { type: 'list', ordered: false, items: [[paragraph('one'), drawing('list')]] },
      { type: 'quote', blocks: [{ type: 'box', tone: 'tip', blocks: [drawing('box'), drawing('none')] }] },
      { type: 'choices', label: 'ถาม', questions: [{ number: 1, several: false, prompt: [drawing('prompt')], options: [[drawing('option')], [paragraph('b')]] }] },
      { type: 'image', file: 'notes/a/cat.png', alt: 'cat' },
    ],
    answers: [{ number: 1, right: [[drawing('right')]], explain: [drawing('explain')] }],
  };
  const picture = (file: string) => ({ type: 'image', file, alt: '', width: 2, height: 1, drawn: true }) as const;

  const filled = await fillPictures(doc, async (place) => {
    if (place.type === 'image') return [picture('cat')];
    const name = String(place.node.attributes.name);
    return name === 'none' ? [] : [picture(name)];
  });

  expect(filled).toEqual({
    ...doc,
    blocks: [
      { type: 'list', ordered: false, items: [[paragraph('one'), picture('list')]] },
      { type: 'quote', blocks: [{ type: 'box', tone: 'tip', blocks: [picture('box')] }] },
      { type: 'choices', label: 'ถาม', questions: [{ number: 1, several: false, prompt: [picture('prompt')], options: [[picture('option')], [paragraph('b')]] }] },
      picture('cat'),
    ],
    answers: [{ number: 1, right: [[picture('right')]], explain: [picture('explain')] }],
  });
});
