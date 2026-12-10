import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const bin = fileURLToPath(new URL('../bin/kb.ts', import.meta.url));
const vault = fileURLToPath(new URL('../../../fixtures/check/valid/', import.meta.url));

function kb(...args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(process.execPath, [bin, ...args], { cwd: vault }, (error, stdout, stderr) => {
      resolve({ code: error ? Number(error.code) : 0, stdout, stderr });
    });
  });
}

describe('kb backlinks', () => {
  test('lists the path and title of each note that links to the note', async () => {
    expect(await kb('backlinks', 'tcp-handshake')).toEqual({ code: 0, stdout: 'notes/networking/sequence-number/index.md  เลขลำดับ\n', stderr: '' });
    expect(await kb('backlinks', 'inbox-note')).toEqual({ code: 0, stdout: 'No notes link to inbox-note.\n', stderr: '' });
  });

  test('takes one slug, and names the slug of a note given by its title', async () => {
    expect(await kb('backlinks', 'three-way handshake')).toEqual({ code: 2, stdout: '', stderr: 'No note has the slug "three-way handshake". Did you mean "tcp-handshake"?\n' });
    expect(await kb('backlinks')).toEqual({ code: 2, stdout: '', stderr: 'Give one slug, as in: npx --no kb backlinks tcp-handshake\n' });
  });
});
