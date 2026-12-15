import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from 'vitest';
import { kb } from './run.ts';

/** Every file under notes/, by its path from there, with its text. */
async function notesIn(root: string): Promise<Record<string, string>> {
  const notes = path.join(root, 'notes');
  const entries = await readdir(notes, { recursive: true, withFileTypes: true });
  const files = entries.filter((entry) => entry.isFile()).map((entry) => path.relative(notes, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'));
  return Object.fromEntries(await Promise.all(files.sort().map(async (file) => [file, await readFile(path.join(notes, file), 'utf8')])));
}

const note = (title: string, ...body: string[]) => ['---', `title: ${title}`, 'summary: s', '---', ...body, ''].join('\n');

test('kb mv moves and renames notes, keeps every link working, and changes nothing when it refuses', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'kb-mv-'));
  try {
    const files = {
      'networking/tcp-handshake/index.md': note('TCP handshake', '## สามขั้นตอน', '', '![การจับมือ](assets/handshake.svg)', '', 'ย้อนไป [[tcp-handshake#สามขั้นตอน]]'),
      'networking/tcp-handshake/assets/handshake.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>',
      'networking/udp/index.md': note('UDP', 'ต่างจาก [[tcp-handshake|การจับมือ]] และใช้กับ [[DNS]]'),
      // A name kb check rejects, which kb mv fixes even where the file system ignores case.
      'networking/DNS/index.md': note('DNS', 'ส่งด้วย [[udp]]'),
    };
    for (const [file, text] of Object.entries(files)) {
      await mkdir(path.dirname(path.join(root, 'notes', file)), { recursive: true });
      await writeFile(path.join(root, 'notes', file), text);
    }

    expect(await kb(root, 'mv', 'networking/tcp-handshake', 'protocols/tcp-handshake')).toEqual({
      code: 0,
      stdout: 'Moved notes/networking/tcp-handshake to notes/protocols/tcp-handshake.\nThe slug stays tcp-handshake, so no link or URL changed.\n',
      stderr: '',
    });
    expect(await kb(path.join(root, 'notes', 'networking'), 'mv', 'protocols/tcp-handshake/', 'protocols/tcp-3way')).toEqual({
      code: 0,
      stdout: 'Moved notes/protocols/tcp-handshake to notes/protocols/tcp-3way.\n'
        + 'The slug and the URL changed from tcp-handshake to tcp-3way, and so did the links in:\n'
        + 'notes/networking/udp/index.md\nnotes/protocols/tcp-3way/index.md\n',
      stderr: '',
    });
    expect(await kb(root, 'mv', 'networking/DNS', 'networking/dns')).toEqual({
      code: 0,
      stdout: 'Moved notes/networking/DNS to notes/networking/dns.\n'
        + 'The slug and the URL changed from DNS to dns, and so did the links in:\nnotes/networking/udp/index.md\n',
      stderr: '',
    });
    const moved = {
      'networking/dns/index.md': files['networking/DNS/index.md'],
      'networking/udp/index.md': note('UDP', 'ต่างจาก [[tcp-3way|การจับมือ]] และใช้กับ [[dns]]'),
      'protocols/tcp-3way/assets/handshake.svg': files['networking/tcp-handshake/assets/handshake.svg'],
      'protocols/tcp-3way/index.md': note('TCP handshake', '## สามขั้นตอน', '', '![การจับมือ](assets/handshake.svg)', '', 'ย้อนไป [[tcp-3way#สามขั้นตอน]]'),
    };
    expect(await notesIn(root)).toEqual(moved);
    expect(await kb(root, 'check')).toEqual({ code: 0, stdout: 'No errors in 3 notes.\n', stderr: '' });

    expect(await kb(root, 'mv', 'protocols/tcp-3way', 'networking/udp')).toEqual({
      code: 1,
      stdout: '',
      stderr: 'notes/networking/udp already exists.\nNothing was changed.\n',
    });
    expect(await kb(root, 'mv', 'protocols/tcp-3way', 'protocols/udp')).toEqual({
      code: 1,
      stdout: '',
      stderr: 'Slug "udp" is already used by notes/networking/udp/index.md; note folder names must be unique.\nNothing was changed.\n',
    });
    // A folder that holds only hidden files, which notes and kb check leave out, as Finder leaves .DS_Store.
    await mkdir(path.join(root, 'notes', 'archive'));
    await writeFile(path.join(root, 'notes', 'archive', '.DS_Store'), '');
    expect(await kb(root, 'mv', 'protocols/tcp-3way', 'archive')).toEqual({
      code: 1,
      stdout: '',
      stderr: 'notes/archive already exists.\nNothing was changed.\n',
    });
    expect(await notesIn(root)).toEqual({ ...moved, 'archive/.DS_Store': '' });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
