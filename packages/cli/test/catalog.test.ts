import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { fixture, kb } from './run.ts';

const vault = fixture('components');

// The catalog is what AI agents read before they write, so its exact text is the interface.
describe('kb catalog', () => {
  test.each([
    ['expected-catalog.txt', []],
    ['expected-catalog-infobox.txt', ['infobox']],
    ['expected-catalog-mermaid.txt', ['mermaid']],
    ['expected-catalog-steps.txt', ['steps']],
  ])('prints %s', async (file, args) => {
    const result = await kb(vault, 'catalog', ...args);
    expect(result).toEqual({ code: 0, stdout: readFileSync(`${vault}${file}`, 'utf8'), stderr: '' });
  });

  test('sends a child tag to the page of its component', async () => {
    expect(await kb(vault, 'catalog', 'step')).toEqual({ code: 2, stdout: '', stderr: '"step" is a child tag of steps.\n  See: npx --no kb catalog steps\n' });
  });

  test('suggests the component a mistyped name means', async () => {
    expect(await kb(vault, 'catalog', 'infbox')).toEqual({
      code: 2,
      stdout: '',
      stderr: 'Unknown component "infbox". Did you mean "infobox"?\n  See: npx --no kb catalog\n',
    });
  });

  test('says so when the knowledge base has no components', async () => {
    const result = await kb(fixture('valid'), 'catalog');
    expect(result).toEqual({ code: 0, stdout: 'No components are defined in components/.\n', stderr: '' });
  });
});
