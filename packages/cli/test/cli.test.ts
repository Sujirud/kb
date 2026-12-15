import { describe, expect, test } from 'vitest';
import { kb } from './run.ts';

describe('kb', () => {
  test('prints usage without a command', async () => {
    const result = await kb(process.cwd());
    expect(result.code).toBe(0);
    expect(result.stdout).toMatch(/^Usage: npx --no kb <command>\n/);
    expect(result.stderr).toBe('');
  });

  test('rejects an unknown command', async () => {
    const result = await kb(process.cwd(), 'chek');
    expect(result.code).toBe(2);
    expect(result.stdout).toBe('');
    expect(result.stderr).toBe('Unknown command "chek".\n  See: npx --no kb help\n');
  });
});
