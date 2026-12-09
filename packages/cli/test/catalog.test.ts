import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const bin = fileURLToPath(new URL('../bin/kb.ts', import.meta.url));
const vault = fileURLToPath(new URL('../../../fixtures/check/components/', import.meta.url));

function kb(cwd: string, ...args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(process.execPath, [bin, 'catalog', ...args], { cwd }, (error, stdout, stderr) => {
      resolve({ code: error ? Number(error.code) : 0, stdout, stderr });
    });
  });
}

// The catalog is what AI agents read before they write, so its exact text is the interface.
describe('kb catalog', () => {
  test.each([
    ['expected-catalog.txt', []],
    ['expected-catalog-callout.txt', ['callout']],
    ['expected-catalog-mermaid.txt', ['mermaid']],
    ['expected-catalog-steps.txt', ['steps']],
  ])('prints %s', async (file, args) => {
    const result = await kb(vault, ...args);
    expect(result).toEqual({ code: 0, stdout: readFileSync(`${vault}${file}`, 'utf8'), stderr: '' });
  });

  test('sends a child tag to the page of its component', async () => {
    expect(await kb(vault, 'step')).toEqual({ code: 2, stdout: '', stderr: '"step" is a child tag of steps.\n  See: npx --no kb catalog steps\n' });
  });

  test('suggests the component a mistyped name means', async () => {
    expect(await kb(vault, 'calout')).toEqual({
      code: 2,
      stdout: '',
      stderr: 'Unknown component "calout". Did you mean "callout"?\n  See: npx --no kb catalog\n',
    });
  });

  test('says so when the knowledge base has no components', async () => {
    const result = await kb(fileURLToPath(new URL('../../../fixtures/check/valid/', import.meta.url)));
    expect(result).toEqual({ code: 0, stdout: 'No components are defined in components/.\n', stderr: '' });
  });
});
