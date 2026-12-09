import { execFile } from 'node:child_process';
import { cp, mkdtemp, readdir, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

const bin = fileURLToPath(new URL('../bin/kb.ts', import.meta.url));
const fixture = fileURLToPath(new URL('../../../fixtures/check/valid', import.meta.url));
let vault: string;

function kb(cwd: string, ...args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(process.execPath, [bin, ...args], { cwd }, (error, stdout, stderr) => {
      resolve({ code: error ? Number(error.code) : 0, stdout, stderr });
    });
  });
}

beforeAll(async () => {
  // The real path, because the command reports folders as the process sees them.
  vault = await realpath(await mkdtemp(path.join(tmpdir(), 'kb-site-')));
  await cp(fixture, vault, { recursive: true });
});

afterAll(() => rm(vault, { recursive: true, force: true }));

describe('kb site', () => {
  test('writes into _site at the top of the vault from any folder inside it, and replaces its own earlier site', async () => {
    const expected = { code: 0, stdout: `Wrote 3 notes to ${vault}/_site, for pages under /kb/\n`, stderr: '' };
    expect(await kb(path.join(vault, 'notes/networking'), 'site', '--base', 'kb')).toEqual(expected);
    expect(await kb(vault, 'site', '--base', '/kb')).toEqual(expected);
    expect(await readdir(path.join(vault, '_site'))).toContain('tcp-handshake');
  });

  test('refuses a folder that holds anything but a site it wrote, and leaves it alone', async () => {
    const result = await kb(vault, 'site', '--out', '.');
    expect(result).toEqual({
      code: 1,
      stdout: '',
      stderr: `${vault} holds files that are not a site kb wrote, and kb site empties its folder first. Pick another folder with --out.\n`,
    });
    expect(await readdir(vault)).toContain('notes');
    expect((await kb(vault, 'site', '--out', 'notes/site')).code).toBe(1);
  });

  test('rejects a base that is not a URL path, and unknown options', async () => {
    expect(await kb(vault, 'site', '--base', '../kb')).toEqual({ code: 2, stdout: '', stderr: '--base must be a URL path such as /kb/, not "../kb".\n' });
    expect(await kb(vault, 'site', '--bsae', 'kb')).toEqual({ code: 2, stdout: '', stderr: 'Usage: npx --no kb site [--base <path>] [--out <folder>]\n' });
  });
});
