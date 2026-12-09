import { parse } from '@kb/core';
import { describe, expect, test } from 'vitest';
import { sections, topicTree, type Folder } from '../src/topics.ts';

const note = (path: string, title: string) => parse(path, `---\ntitle: ${title}\nsummary: s\n---\n`);
const names = (folder: Folder): unknown => ({
  name: folder.name,
  count: folder.count,
  notes: folder.notes.map((n) => n.title),
  folders: folder.folders.map(names),
});

describe('topic tree', () => {
  const tree = topicTree([
    note('notes/networking/transport/reliability/retransmission/index.md', 'การส่งซ้ำ'),
    note('notes/networking/transport/tcp/index.md', 'TCP'),
    note('notes/networking/dns/index.md', 'DNS'),
    note('notes/math/logarithm/index.md', 'ลอการิทึม'),
    note('notes/math/bayes/index.md', 'ความน่าจะเป็นแบบเบย์'),
    note('notes/inbox/index.md', 'ยังไม่ได้จัด'),
  ]);

  test('nests folders, counts the notes inside at every depth and sorts folders by name and notes in Thai order', () => {
    expect(names(tree)).toEqual({
      name: '', count: 6, notes: ['ยังไม่ได้จัด'], folders: [
        { name: 'math', count: 2, notes: ['ความน่าจะเป็นแบบเบย์', 'ลอการิทึม'], folders: [] },
        { name: 'networking', count: 3, notes: ['DNS'], folders: [
          { name: 'transport', count: 2, notes: ['TCP'], folders: [
            { name: 'reliability', count: 1, notes: ['การส่งซ้ำ'], folders: [] },
          ] },
        ] },
      ],
    });
  });

  test('lists the folders of a topic that hold notes, the topic itself first, then depth first', () => {
    const networking = tree.folders[1];
    expect(sections(networking).map((s) => [s.path.join('/'), s.notes.map((n) => n.title)])).toEqual([
      ['', ['DNS']],
      ['transport', ['TCP']],
      ['transport/reliability', ['การส่งซ้ำ']],
    ]);
  });
});
