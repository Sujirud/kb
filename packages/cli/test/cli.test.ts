import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const bin = fileURLToPath(new URL('../bin/kb.ts', import.meta.url));

function kb(...args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(process.execPath, [bin, ...args], (error, stdout, stderr) => {
      resolve({ code: error ? Number(error.code) : 0, stdout, stderr });
    });
  });
}

describe('kb', () => {
  test('prints usage without a command', async () => {
    const result = await kb();
    expect(result.code).toBe(0);
    expect(result.stdout).toMatch(/^Usage: npx --no kb <command>\n/);
    expect(result.stderr).toBe('');
  });

  test('rejects an unknown command', async () => {
    const result = await kb('chek');
    expect(result.code).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toBe('Unknown command "chek".\n  See: npx --no kb help\n');
  });
});
