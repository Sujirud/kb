import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadRegistry } from '@kb/app/node';
import { linkIndex, parse, toDocBlocks } from '@kb/core';
import { describe, expect, test } from 'vitest';
import { readExamples, readGuide } from '../src/components.ts';

const repo = fileURLToPath(new URL('../../../', import.meta.url));

// The components of the knowledge base, and the fixture ones that show the test can fail.
describe.each([
  ['this repository', repo],
  ['fixtures/check/components', path.join(repo, 'fixtures/check/components')],
])('the components of %s', (_label, root) => {
  test('each has a guide and two examples or more, and each example passes kb check and gives document blocks', async () => {
    const registry = await loadRegistry(root);
    for (const name of registry.components.keys()) {
      expect(await readGuide(root, name), `components/${name}/guide.md`).toBeDefined();
      const examples = await readExamples(root, name);
      expect(examples.length, `examples of ${name}`).toBeGreaterThanOrEqual(2);
      for (const example of examples) {
        // An example is what an author pastes into the body of a note.
        const note = parse(`notes/${name}/index.md`, `---\ntitle: Example\nsummary: An example.\n---\n\n${example.text}`, registry);
        const where = `components/${name}/examples/${example.name}.md`;
        expect(note.issues, where).toEqual([]);
        expect(() => toDocBlocks(note.body.children, registry, linkIndex([note]), note.footnotes), where).not.toThrow();
      }
    }
  });
});

describe('a component that cannot be loaded', () => {
  test('stops kb check with a message that names its file', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'kb-components-'));
    try {
      await mkdir(path.join(root, 'notes'));
      await mkdir(path.join(root, 'components/box'), { recursive: true });
      await writeFile(path.join(root, 'components/box/component.ts'), "export default { name: 'boxes' };\n");
      const result = await new Promise<{ code: number; stdout: string; stderr: string }>((resolve) => {
        execFile(process.execPath, [path.join(repo, 'packages/cli/bin/kb.ts'), 'check'], { cwd: root }, (error, stdout, stderr) => {
          resolve({ code: error ? Number(error.code) : 0, stdout, stderr });
        });
      });
      expect(result).toEqual({ code: 2, stdout: '', stderr: 'components/box/component.ts: name must be "box", the name of its folder.\n' });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
