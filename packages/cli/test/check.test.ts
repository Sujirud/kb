import { execFile } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const bin = fileURLToPath(new URL('../bin/kb.ts', import.meta.url));
const fixtures = fileURLToPath(new URL('../../../fixtures/check/', import.meta.url));

function kb(cwd: string, ...args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(process.execPath, [bin, ...args], { cwd }, (error, stdout, stderr) => {
      resolve({ code: error ? Number(error.code) : 0, stdout, stderr });
    });
  });
}

// Each fixture folder is a small vault; expected.txt is what kb check must print for it.
describe.each(readdirSync(fixtures))('kb check on fixtures/check/%s', (name) => {
  test('prints the expected report', async () => {
    const expected = readFileSync(`${fixtures}${name}/expected.txt`, 'utf8');
    const result = await kb(`${fixtures}${name}`, 'check');
    expect(result.stdout).toBe(expected);
    expect(result.stderr).toBe('');
    expect(result.code).toBe(expected.trimEnd().split('\n').at(-1)!.startsWith('No errors') ? 0 : 1);
  });
});

describe('kb check with paths', () => {
  test('reports only inside the given folder but compares slugs across the vault', async () => {
    const result = await kb(`${fixtures}slugs`, 'check', 'notes/a');
    expect(result.code).toBe(1);
    expect(result.stdout).toContain('notes/a/tcp/index.md:1:1 error note/duplicate-slug');
    expect(result.stdout).not.toContain('notes/b/tcp/index.md:1:1');
    expect(result.stdout).toMatch(/\n2 errors, 2 notes checked\.\n$/);
  });

  test('resolves paths from the current folder inside the vault', async () => {
    const result = await kb(`${fixtures}slugs/notes/b`, 'check', 'tcp/index.md');
    expect(result.stdout).toMatch(/^notes\/b\/tcp\/index\.md:1:1 error note\/duplicate-slug\n/);
    expect(result.stdout).toMatch(/\n1 error, 1 note checked\.\n$/);
  });

  test('reports a bad name of a folder that holds the given path', async () => {
    const result = await kb(`${fixtures}names`, 'check', 'notes/Networking/tcp');
    expect(result.code).toBe(1);
    expect(result.stdout).toMatch(/^notes\/Networking\/:1:1 error path\/invalid-name\n/);
    expect(result.stdout).toMatch(/\n1 error, 1 note checked\.\n$/);
  });

  // macOS and Windows find a file whatever the case of its path, so the check must report on the file they found.
  test.skipIf(!existsSync(`${fixtures}VALID`))('takes a path in any case as the file it names', async () => {
    const result = await kb(`${fixtures}names`, 'check', 'NOTES/networking/TCP');
    expect(result.code).toBe(1);
    expect(result.stdout).toMatch(/\n1 error, 1 note checked\.\n$/);
  });

  test('passes when it finds only warnings, which it counts apart from errors', async () => {
    const result = await kb(`${fixtures}drafts`, 'check', 'notes/net');
    expect(result.code).toBe(0);
    expect(result.stdout).toMatch(/^notes\/net\/handshake\/index\.md:6:34 warning link\/to-draft\n/);
    expect(result.stdout).toMatch(/\nNo errors and 2 warnings, 2 notes checked\.\n$/);
  });

  test('rejects a path that does not exist', async () => {
    const result = await kb(`${fixtures}valid`, 'check', 'notes/nope');
    expect(result).toEqual({ code: 2, stdout: '', stderr: 'Path not found: notes/nope\n' });
  });
});
