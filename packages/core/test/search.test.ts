import { describe, expect, test } from 'vitest';
import { createRegistry, defineComponent, defineFence, z, type KbNode } from '../src/index.ts';
import { readUnchecked } from '../src/note.ts';
import { buildIndex, excerpt, highlight, loadIndex, search, type TextPiece } from '../src/search.ts';

const chart = defineFence({ name: 'chart', category: 'diagram', summary: 'A chart.', toDocument: () => [], render: async () => ({ default: null }) });
// Shows its first block, and the rest only once the reader asks, so search reads only the first.
const reveal = defineComponent({
  name: 'reveal',
  category: 'review',
  summary: 'A question and its answer.',
  attributes: z.object({ level: z.int().optional() }),
  children: { extract: (node) => node.children, schema: z.array(z.custom<KbNode>()).min(2, 'it needs a question and an answer') },
  searchText: (content) => [content.slice(0, 1)],
  toDocument: () => [],
  render: async () => ({ default: null }),
});
// Headed with its title, which readers see, and set apart by a tone, which they do not see as text.
const aside = defineComponent({
  name: 'aside',
  category: 'text',
  summary: 'A box with a heading.',
  attributes: z.object({ tone: z.string().optional(), title: z.string().optional() }),
  searchAttributes: ['title'],
  toDocument: () => [],
  render: async () => ({ default: null }),
});
const registry = createRegistry({ aside, chart, reveal });

/** The note at notes/<path>/index.md, read as the server, kb site and kb search read notes for the index. */
function note(path: string, title: string, body = '', { summary = 'S', aliases = [] as string[], tags = [] as string[] } = {}) {
  const frontmatter = `title: ${title}\nsummary: ${summary}\naliases: [${aliases.join(', ')}]\ntags: [${tags.join(', ')}]`;
  return readUnchecked(`notes/${path}/index.md`, `---\n${frontmatter}\n---\n${body}\n`);
}

/** The slugs of the notes search finds, in the order it ranks them. */
function find(notes: ReturnType<typeof note>[], query: string): string[] {
  return search(buildIndex(notes, registry), query).map((hit) => hit.slug);
}

describe('search', () => {
  test('gives the path, slug, title and summary of each note it finds', () => {
    const hits = search(buildIndex([note('net/tcp', 'TCP handshake'), note('net/udp', 'UDP')], registry), 'handshake');
    expect(hits).toEqual([{ path: 'notes/net/tcp/index.md', slug: 'tcp', title: 'TCP handshake', summary: 'S' }]);
  });

  test('names a note without a title by its slug, as readers see it', () => {
    const untitled = readUnchecked('notes/net/udp/index.md', '---\nsummary: about datagrams\n---\n');
    expect(search(buildIndex([untitled], registry), 'datagrams')).toEqual([{ path: 'notes/net/udp/index.md', slug: 'udp', title: 'udp', summary: 'about datagrams' }]);
  });

  test('normalizes notes and queries alike: NFC, sara am typed as nikhahit and sara aa, zero-width characters and case', () => {
    const notes = [
      note('food/cafe', 'Café'),
      note('work/resume', 'Re\u0301sume\u0301'),
      note('farm/rice', 'ท\u0E4D\u0E32นา'),
      note('thai/words', 'คำศัพท์'),
      note('net/tcp', 'Hand\u200Bshake'),
      note('net/udp', 'Datagram'),
      note('net/dns', 'DNS'),
    ];
    expect(find(notes, 'cafe\u0301')).toEqual(['cafe']);
    expect(find(notes, 'résumé')).toEqual(['resume']);
    expect(find(notes, 'ทำ')).toEqual(['rice']);
    expect(find(notes, 'ค\u0E4D\u0E32')).toEqual(['words']);
    expect(find(notes, 'handshake')).toEqual(['tcp']);
    expect(find(notes, 'data\uFEFFgram')).toEqual(['udp']);
    expect(find(notes, 'dns')).toEqual(['dns']);
    expect(find(notes, 'DATAGRAM')).toEqual(['udp']);
  });

  test('splits text outside Thai into runs of letters and digits, so dots and dashes split words in every browser', () => {
    const notes = [
      note('js/loop', 'Event loop', 'Node.js runs console.log after the stack is empty.'),
      note('net/caching', 'HTTP caching', 'The Cache-Control header sets max-age.'),
      note('history/ayutthaya', 'อยุธยา', 'กรุงแตกเมื่อ พ.ศ. 2310'),
    ];
    expect(find(notes, 'js')).toEqual(['loop']);
    expect(find(notes, 'log')).toEqual(['loop']);
    expect(find(notes, 'control')).toEqual(['caching']);
    expect(find(notes, 'ศ')).toEqual(['ayutthaya']);
    expect(find(notes, 'พ.ศ. 2310')).toEqual(['ayutthaya']);
  });

  test('ranks a title and an alias above a tag and a summary, and those above the body', () => {
    const body = note('a/body', 'One', 'about the kernel');
    const summary = note('a/summary', 'Two', '', { summary: 'the kernel' });
    const title = note('a/title', 'The kernel');
    const alias = note('a/alias', 'Four', '', { aliases: ['the kernel'] });
    const tag = note('a/tag', 'Five', '', { tags: ['kernel'] });
    expect(find([body, summary], 'kernel')[0]).toBe('summary');
    expect(find([body, tag], 'kernel')[0]).toBe('tag');
    expect(find([summary, title], 'kernel')[0]).toBe('title');
    expect(find([tag, alias], 'kernel')[0]).toBe('alias');
  });

  test('finds a word still being typed, at the end of the query only and from two letters', () => {
    const notes = [note('net/tcp', 'Handshake'), note('net/udp', 'Datagram')];
    expect(find(notes, 'handsh')).toEqual(['tcp']);
    expect(find(notes, 'handsh datagram')).toEqual(['udp']);
    expect(find(notes, 'h')).toEqual([]);
  });

  test('reads the text in a body: emphasis, code, links, the alt text of pictures, footnotes and the content of tags', () => {
    const body = [
      'ก่อน**ส่ง**ข้อมูล **hand**shake `SYN` ดู [[udp|ดาตาแกรม]][^isn]',
      '',
      '![แผนภาพสามขั้น](assets/steps.svg)',
      '',
      '```text',
      'ESTABLISHED',
      '```',
      '',
      '{% box %}',
      'คำถามท้ายบท',
      '{% /box %}',
      '',
      '[^isn]: เลขลำดับเริ่มต้น',
    ].join('\n');
    const notes = [note('net/tcp', 'TCP', body), note('net/udp', 'UDP')];
    for (const query of ['ส่งข้อมูล', 'handshake', 'syn', 'ดาตาแกรม', 'แผนภาพ', 'established', 'คำถามท้ายบท', 'เลขลำดับเริ่มต้น']) {
      expect(find(notes, query), query).toEqual(['tcp']);
    }
  });

  test('leaves out the notes that score under a fifth of the best one', () => {
    const network = note('net/network', 'เครือข่าย', 'เครือข่ายส่งข้อมูลเป็นแพ็กเก็ต');
    const news = note('media/news', 'Media', 'ข่าวรอบวัน');
    expect(find([news], 'เครือข่าย')).toEqual(['news']);
    expect(find([network, news], 'เครือข่าย')).toEqual(['network']);
  });

  test('keeps every note tagged with the query, however far below the best one it scores', () => {
    // A tag that every note has weighs next to nothing, so a note with the word in its names would leave the rest behind.
    const basics = note('net/basics', 'Networking basics', 'Networking in one page.', { summary: 'What networking is', tags: ['Networking'] });
    const tagged = ['tcp', 'udp', 'dns', 'ip'].map((slug) => note(`net/${slug}`, slug.toUpperCase(), '', { tags: ['networking', 'protocols'] }));
    expect(find([basics, ...tagged], 'networking')).toEqual(['basics', 'tcp', 'udp', 'dns', 'ip']);
    expect(find([basics, ...tagged], 'protocols')).toEqual(['tcp', 'udp', 'dns', 'ip']);
  });

  test('indexes notes by path, so two notes with one slug, which kb check reports, are both found', () => {
    expect(find([note('a/tcp', 'TCP one'), note('b/tcp', 'TCP two')], 'tcp')).toEqual(['tcp', 'tcp']);
  });

  test('finds nothing for a query without letters or digits', () => {
    expect(find([note('net/tcp', 'TCP')], ' .-/ ')).toEqual([]);
  });
});

/** The pieces as text, each marked piece in brackets. */
function marked(pieces: TextPiece[]): string {
  return pieces.map((piece) => (piece.match ? `[${piece.text}]` : piece.text)).join('');
}

describe('loadIndex', () => {
  test('reads the JSON of an index into one that finds the same notes', () => {
    const notes = [note('net/tcp', 'TCP', 'การจับมือสามทาง'), note('net/udp', 'UDP', 'ส่งแพ็กเก็ตโดยไม่จับมือ')];
    const loaded = loadIndex(JSON.stringify(buildIndex(notes, registry)));
    for (const query of ['tcp', 'จับมือ', 'แพ็กเก็ต']) expect(search(loaded, query), query).toEqual(search(buildIndex(notes, registry), query));
  });
});

describe('highlight', () => {
  test('marks a word only as a whole word, and the last word of the query also as the start of one', () => {
    expect(marked(highlight('cat, catalog and concat', 'cat x'))).toBe('[cat], catalog and concat');
    expect(marked(highlight('Node and nodes', 'nod'))).toBe('[Node] and [nodes]');
  });

  test('marks a Thai word inside a run of Thai, and leaves out one letter on its own', () => {
    expect(marked(highlight('การส่งข้อมูลผ่านเครือข่าย', 'ข้อมูล'))).toBe('การส่ง[ข้อมูล]ผ่านเครือข่าย');
    expect(marked(highlight('กขค', 'ก'))).toBe('กขค');
  });

  test('gives the text as it looks, whatever the case of the query and however sara am was typed', () => {
    expect(marked(highlight('TCP ทํางาน', 'tcp ทำ'))).toBe('[TCP] [ทำ]งาน');
  });

  test('marks the right letters after a letter whose lower case is longer', () => {
    expect(marked(highlight('İzmir tcp', 'tcp'))).toBe('İzmir [tcp]');
  });
});

describe('excerpt', () => {
  const filler = 'ข้อความ '.repeat(60);
  const index = buildIndex([note('net/tcp', 'TCP', `${filler}SYN เปิดการเชื่อมต่อ ${filler}`), note('net/udp', 'UDP', 'สั้น')], registry);

  test('shows the part of the body where the query first appears, with an ellipsis where it goes on', () => {
    const text = marked(excerpt(index, 'notes/net/tcp/index.md', 'syn'));
    expect(text).toMatch(/^…ข้อความ .*\[SYN\] เปิดการเชื่อมต่อ .*…$/);
  });

  test('shows the start of the body when only the names match', () => {
    expect(marked(excerpt(index, 'notes/net/udp/index.md', 'udp'))).toBe('สั้น');
  });

  test('leaves out what readers do not see as written, which search finds: a fenced component\'s source and a picture\'s alt text', () => {
    const body = 'เปิดการเชื่อมต่อสามขั้น\n\n```chart\nC->>S: SYN\n```\n\n![ลำดับของ ACK](assets/ack.svg)\n\nแล้วจึงส่งข้อมูล';
    const drawn = buildIndex([note('net/tcp', 'TCP', body)], registry);
    for (const query of ['syn', 'ack']) {
      expect(search(drawn, query).map((hit) => hit.slug), query).toEqual(['tcp']);
      expect(marked(excerpt(drawn, 'notes/net/tcp/index.md', query)), query).toBe('เปิดการเชื่อมต่อสามขั้น แล้วจึงส่งข้อมูล');
    }
  });

  test('reads only the parts of a component\'s content that its searchText gives, such as a question without its answer', () => {
    const asked = buildIndex([note('net/tcp', 'TCP', 'ก่อนคำถาม\n\n{% reveal %}\nทำไมต้องมี ACK\n\nเพื่อยืนยันเลขลำดับ\n{% /reveal %}')], registry);
    expect(marked(excerpt(asked, 'notes/net/tcp/index.md', 'ack'))).toBe('ก่อนคำถาม ทำไมต้องมี [ACK]');
    expect(search(asked, 'ยืนยัน')).toEqual([]);
  });

  test('reads a component whose content does not fit its schemas as written, judging by its content alone', () => {
    const unfinished = buildIndex([note('net/tcp', 'TCP', '{% reveal %}\nเพื่อยืนยันเลขลำดับ\n{% /reveal %}')], registry);
    expect(search(unfinished, 'ยืนยัน').map((hit) => hit.slug)).toEqual(['tcp']);
    // Only the content decides: a wrong attribute, which kb check reports, never lets the answer through.
    const misnamed = buildIndex([note('net/tcp', 'TCP', '{% reveal level="สอง" %}\nทำไมต้องมี ACK\n\nเพื่อยืนยันเลขลำดับ\n{% /reveal %}')], registry);
    expect(search(misnamed, 'ack').map((hit) => hit.slug)).toEqual(['tcp']);
    expect(search(misnamed, 'ยืนยัน')).toEqual([]);
  });

  test('reads the attributes whose text readers see before the content, and no other attribute', () => {
    const boxed = buildIndex([note('net/tcp', 'TCP', 'ก่อนกล่อง\n\n{% aside tone="ระวัง" title="ปิดด้วย FIN" %}\nส่งครบแล้วจึงปิด\n{% /aside %}')], registry);
    expect(marked(excerpt(boxed, 'notes/net/tcp/index.md', 'fin'))).toBe('ก่อนกล่อง ปิดด้วย [FIN] ส่งครบแล้วจึงปิด');
    expect(search(boxed, 'ระวัง')).toEqual([]);
  });

  test('shows code that readers see as code', () => {
    const code = buildIndex([note('git/rebase', 'Rebase', 'ย้าย commit\n\n```bash\ngit rebase main\n```')], registry);
    expect(marked(excerpt(code, 'notes/git/rebase/index.md', 'main'))).toBe('ย้าย commit git rebase [main]');
  });
});
