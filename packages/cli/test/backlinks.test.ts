import { describe, expect, test } from 'vitest';
import { fixture, kb } from './run.ts';

const vault = fixture('valid');

describe('kb backlinks', () => {
  test('lists the path and title of each note that links to the note', async () => {
    expect(await kb(vault, 'backlinks', 'tcp-handshake')).toEqual({ code: 0, stdout: 'notes/networking/sequence-number/index.md  เลขลำดับ\n', stderr: '' });
    expect(await kb(vault, 'backlinks', 'inbox-note')).toEqual({ code: 0, stdout: 'No notes link to inbox-note.\n', stderr: '' });
  });

  test('takes one slug, and names the slug of a note given by its title', async () => {
    expect(await kb(vault, 'backlinks', 'three-way handshake')).toEqual({ code: 2, stdout: '', stderr: 'No note has the slug "three-way handshake". Did you mean "tcp-handshake"?\n' });
    expect(await kb(vault, 'backlinks')).toEqual({ code: 2, stdout: '', stderr: 'Give one slug, as in: npx --no kb backlinks tcp-handshake\n' });
  });
});
