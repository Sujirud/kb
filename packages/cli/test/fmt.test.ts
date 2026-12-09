import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const bin = fileURLToPath(new URL('../bin/kb.ts', import.meta.url));

function kb(cwd: string, ...args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(process.execPath, [bin, ...args], { cwd }, (error, stdout, stderr) => {
      resolve({ code: error ? Number(error.code) : 0, stdout, stderr });
    });
  });
}

const front = '---\ntitle: T\nsummary: S\n---\n';
const indented = `${front}ข้อความ\n{% box %}\n  ข้างใน\n{% /box %}\n`;
const formatted = `${front}ข้อความ\n\n{% box %}\nข้างใน\n{% /box %}\n`;

describe('kb fmt', () => {
  test('rewrites the notes in scope that change, names them, and finds nothing to change the second time', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'kb-fmt-'));
    const note = (slug: string) => path.join(root, 'notes', slug, 'index.md');
    try {
      for (const slug of ['a/messy', 'a/clean', 'b/other']) await mkdir(path.dirname(note(slug)), { recursive: true });
      await writeFile(note('a/messy'), `﻿${indented.replaceAll('\n', '\r\n')}`);
      await writeFile(note('a/clean'), formatted);
      await writeFile(note('b/other'), indented);

      expect(await kb(root, 'fmt', 'notes/a')).toEqual({ code: 0, stdout: 'notes/a/messy/index.md\n\nFormatted 1 of 2 notes.\n', stderr: '' });
      expect(await readFile(note('a/messy'), 'utf8')).toBe(formatted);
      expect(await readFile(note('b/other'), 'utf8')).toBe(indented);

      expect(await kb(root, 'fmt')).toEqual({ code: 0, stdout: 'notes/b/other/index.md\n\nFormatted 1 of 3 notes.\n', stderr: '' });
      expect(await kb(root, 'fmt')).toEqual({ code: 0, stdout: 'No changes in 3 notes.\n', stderr: '' });
      expect(await readdir(path.dirname(note('b/other')))).toEqual(['index.md']);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
