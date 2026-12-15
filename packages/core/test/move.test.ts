import { describe, expect, test } from 'vitest';
import { applyMove, createRegistry, loadVault, MoveError, planMove, validate, type Vault } from '../src/index.ts';

function memoryVault(files: Record<string, string>): Vault {
  return {
    async list(prefix) {
      return Object.keys(files).filter((path) => path.startsWith(`${prefix}/`));
    },
    async read(path) {
      return files[path];
    },
  };
}

const registry = createRegistry({});
const note = (front: string[], ...body: string[]) => ['---', 'summary: s', ...front, '---', ...body, ''].join('\n');

async function plan(files: Record<string, string>, from: string, to: string) {
  const vault = memoryVault(files);
  return planMove(await loadVault(vault, registry), vault, from, to);
}

describe('planMove', () => {
  const tcp = note(['title: TCP handshake'], '## สามขั้นตอน', '', 'ย้อนไป [[tcp-handshake#สามขั้นตอน]]');
  const files = {
    'notes/net/tcp-handshake/index.md': tcp,
    'notes/net/tcp-handshake/assets/handshake.svg': '<svg/>',
    // Stored with a byte order mark and CRLF, as an editor on Windows may save it.
    'notes/net/udp/index.md': `\uFEFF${note(['title: UDP'],
      'ต่างจาก [[tcp-handshake]] และ [[ tcp-handshake | การจับมือ ]] ตรง [[tcp-handshake#สามขั้นตอน|สามขั้น]]',
      '',
      '| ลิงก์ | ชนิด |',
      '| --- | --- |',
      '| [[tcp-handshake\\|ตาราง]] | slug |',
      '',
      'ชื่อเรื่อง [[TCP handshake]] กับโค้ด `[[tcp-handshake]]`').replaceAll('\n', '\r\n')}`,
  };

  test('moves the folder and writes a new slug into every link that names the note by the old one, keeping what readers see', async () => {
    expect(await plan(files, 'notes/net/tcp-handshake', 'notes/protocols/tcp-3way')).toEqual({
      moves: [['notes/net/tcp-handshake', 'notes/protocols/tcp-3way']],
      edits: [
        {
          path: 'notes/net/udp/index.md',
          text: `\uFEFF${note(['title: UDP'],
            'ต่างจาก [[tcp-3way]] และ [[ tcp-3way | การจับมือ ]] ตรง [[tcp-3way#สามขั้นตอน|สามขั้น]]',
            '',
            '| ลิงก์ | ชนิด |',
            '| --- | --- |',
            '| [[tcp-3way\\|ตาราง]] | slug |',
            '',
            'ชื่อเรื่อง [[TCP handshake]] กับโค้ด `[[tcp-handshake]]`').replaceAll('\n', '\r\n')}`,
        },
        {
          path: 'notes/protocols/tcp-3way/index.md',
          text: note(['title: TCP handshake'], '## สามขั้นตอน', '', 'ย้อนไป [[tcp-3way#สามขั้นตอน]]'),
        },
      ],
    });
  });

  test('gives each link to a heading the id the new slug makes for it, so kb check passes after the move', async () => {
    const before = {
      'notes/net/udp/index.md': note(['title: UDP'], '## ส่วนหัว', '', 'ดู [[compare#เทียบกับ udp]]'),
      'notes/net/compare/index.md': note(['title: เทียบ'],
        '## เทียบกับ [[udp]]',
        '',
        '## เทียบกับ udp-protocol',
        '',
        '## ข้อดีของ [[udp]] {% #pros %}',
        '',
        '## ต่างจาก [[udp|UDP]]'),
      'notes/net/other/index.md': note(['title: อื่น'],
        'ดู [[compare#เทียบกับ udp]] และ [[ compare # เทียบกับ udp-protocol | อีกหัวข้อ ]] [[compare#pros]] [[compare#ต่างจาก UDP]]',
        '',
        '| ลิงก์ |',
        '| --- |',
        '| [[compare#เทียบกับ-udp\\|ตาราง]] |'),
    };
    expect(validate(await loadVault(memoryVault(before), registry))).toEqual([]);
    const result = await plan(before, 'notes/net/udp', 'notes/net/udp-protocol');
    expect(result.edits).toEqual([
      {
        path: 'notes/net/compare/index.md',
        text: note(['title: เทียบ'],
          '## เทียบกับ [[udp-protocol]]',
          '',
          '## เทียบกับ udp-protocol',
          '',
          '## ข้อดีของ [[udp-protocol]] {% #pros %}',
          '',
          '## ต่างจาก [[udp-protocol|UDP]]'),
      },
      {
        path: 'notes/net/other/index.md',
        text: note(['title: อื่น'],
          'ดู [[compare#เทียบกับ-udp-protocol]] และ [[ compare # เทียบกับ-udp-protocol-1 | อีกหัวข้อ ]] [[compare#pros]] [[compare#ต่างจาก UDP]]',
          '',
          '| ลิงก์ |',
          '| --- |',
          '| [[compare#เทียบกับ-udp-protocol\\|ตาราง]] |'),
      },
      {
        path: 'notes/net/udp-protocol/index.md',
        text: note(['title: UDP'], '## ส่วนหัว', '', 'ดู [[compare#เทียบกับ-udp-protocol]]'),
      },
    ]);

    const after = new Map(Object.entries(before));
    await applyMove({
      ...memoryVault(before),
      async write(path, text) {
        after.set(path, text);
      },
      async move(from, to) {
        after.set(`${to}/index.md`, after.get(`${from}/index.md`)!);
        after.delete(`${from}/index.md`);
      },
    }, result);
    expect(validate(await loadVault(memoryVault(Object.fromEntries(after)), registry))).toEqual([]);
  });

  test('changes no link when the note keeps its slug in another topic', async () => {
    expect(await plan(files, 'notes/net/tcp-handshake', 'notes/protocols/tcp-handshake')).toEqual({
      moves: [['notes/net/tcp-handshake', 'notes/protocols/tcp-handshake']],
      edits: [],
    });
  });

  test.each([
    ['notes/net/tcp', 'notes/net/tcp-3way', 'There is no note at notes/net/tcp: a note is a folder that holds index.md.'],
    ['notes/net', 'notes/protocols', 'notes/net is a topic folder, which no link or URL names: move it as a plain folder, or move each note in it.'],
    ['notes/net/tcp-handshake', 'notes/net/tcp-handshake', 'The note is already at notes/net/tcp-handshake.'],
    ['notes/net/tcp-handshake', 'notes/net/TCP', 'Folder name "TCP" may only use a-z, 0-9 and "-". Use "tcp".'],
    ['notes/net/tcp-handshake', 'notes/เครือข่าย/tcp-handshake', `Folder name "เครือข่าย" may only use a-z, 0-9 and "-". Use an English name; the Thai name belongs in the note's title.`],
    ['notes/net/tcp-handshake', 'notes/net/api', 'Slug "api" is reserved for a path of the app; reserved slugs are 404, api, assets, vendor and widgets.'],
    ['notes/net/tcp-handshake', 'notes/net/udp/tcp-handshake', 'notes/net/udp is a note, and a note cannot hold another note.'],
    ['notes/net/tcp-handshake', 'notes/net/udp', 'notes/net/udp already exists.'],
    ['notes/net/tcp-handshake', 'notes/web', `notes/web already exists. Give the note's own folder in it, as in notes/web/tcp-handshake.`],
    ['notes/net/tcp-handshake', 'notes/web/udp', 'Slug "udp" is already used by notes/net/udp/index.md; note folder names must be unique.'],
    ['notes/net/tcp-handshake', 'notes/net/datagram', 'Slug "datagram" is an alias of notes/net/udp/index.md, so links to that note by it would lead to this one instead.'],
  ])('refuses to move %s to %s', async (from, to, message) => {
    const vault = {
      ...files,
      'notes/net/udp/index.md': note(['title: UDP', 'aliases: [Datagram]']),
      'notes/web/http/index.md': note(['title: HTTP']),
    };
    await expect(plan(vault, from, to)).rejects.toThrow(new MoveError(message));
  });
});
