import { describe, expect, test } from 'vitest';
import { buildIndex, createRegistry, defineComponent, parse, search, z } from '../src/index.ts';

const box = defineComponent({
  name: 'box',
  category: 'text',
  summary: 'A box.',
  attributes: z.object({}),
  toDocument: () => [],
  render: async () => ({ default: null }),
});
const registry = createRegistry({ box });

/** The note at notes/<path>/index.md. */
function note(path: string, title: string, body = '', { summary = 'S', aliases = [] as string[], tags = [] as string[] } = {}) {
  const frontmatter = `title: ${title}\nsummary: ${summary}\naliases: [${aliases.join(', ')}]\ntags: [${tags.join(', ')}]`;
  return parse(`notes/${path}/index.md`, `---\n${frontmatter}\n---\n${body}\n`, registry);
}

/** The slugs of the notes search finds, in the order it ranks them. */
function find(notes: ReturnType<typeof note>[], query: string): string[] {
  return search(buildIndex(notes), query).map((hit) => hit.slug);
}

describe('search', () => {
  test('gives the path, slug, title and summary of each note it finds', () => {
    const hits = search(buildIndex([note('net/tcp', 'TCP handshake'), note('net/udp', 'UDP')]), 'handshake');
    expect(hits).toEqual([{ path: 'notes/net/tcp/index.md', slug: 'tcp', title: 'TCP handshake', summary: 'S' }]);
  });

  test('names a note without a title by its slug, as readers see it', () => {
    const untitled = parse('notes/net/udp/index.md', '---\nsummary: about datagrams\n---\n', registry);
    expect(search(buildIndex([untitled]), 'datagrams')).toEqual([{ path: 'notes/net/udp/index.md', slug: 'udp', title: 'udp', summary: 'about datagrams' }]);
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

  test('reads the text readers see: emphasis, code, links, pictures, footnotes and the content of tags', () => {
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

  test('indexes notes by path, so two notes with one slug, which kb check reports, are both found', () => {
    expect(find([note('a/tcp', 'TCP one'), note('b/tcp', 'TCP two')], 'tcp')).toEqual(['tcp', 'tcp']);
  });

  test('finds nothing for a query without letters or digits', () => {
    expect(find([note('net/tcp', 'TCP')], ' .-/ ')).toEqual([]);
  });
});
