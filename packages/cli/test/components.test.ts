import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadRegistry, NodeVault, readExamples, readGuide, type Example } from '@kb/app/node';
import { linkIndex, loadVault, toDocBlocks, validate, type Issue, type Vault } from '@kb/core';
import { buildIndex } from '@kb/core/search';
import { describe, expect, test } from 'vitest';

const repo = fileURLToPath(new URL('../../../', import.meta.url));

// The components of the knowledge base, and the fixture ones, which use forms the real ones lack, such as a rule over
// several attributes and child tags with attributes an author writes.
describe.each([
  ['this repository', repo],
  ['fixtures/check/components', path.join(repo, 'fixtures/check/components')],
])('the components of %s', (_label, root) => {
  test('each has a guide and two examples or more, and each example passes kb check and gives document blocks and search text', async () => {
    const registry = await loadRegistry(root);
    for (const name of registry.components.keys()) {
      expect(await readGuide(root, name), `components/${name}/guide.md`).toBeDefined();
      const examples = await readExamples(root, name);
      expect(examples.length, `examples of ${name}`).toBeGreaterThanOrEqual(2);
      for (const example of examples) {
        const where = `components/${name}/examples/${example.file}`;
        const model = await loadVault(exampleVault(root, name, example), registry);
        expect(validate(model).map((issue) => reported(issue, name, example)), where).toEqual([]);
        const [note] = model.notes;
        expect(() => toDocBlocks(note.body.children, registry, linkIndex([note]), note.footnotes), where).not.toThrow();
        // A component's search hooks run for every note in the index, so one that throws would break search everywhere.
        expect(() => buildIndex(model.notes, registry), where).not.toThrow();
      }
    }
  });
});

const HEADER = '---\ntitle: Example\nsummary: An example.\n---\n\n';

/** A vault whose one note is the example pasted into a body, with its files in the note's folder and the libraries of root. */
function exampleVault(root: string, name: string, example: Example): Vault {
  const folder = `notes/${name}/${example.name}`;
  const files = new Map([[`${folder}/index.md`, HEADER + example.text], ...example.files.map((file) => [`${folder}/${file.path}`, file.text] as const)]);
  const libraries = new NodeVault(root);
  return {
    list: async (prefix) => (prefix === 'notes' ? [...files.keys()].sort() : libraries.list(prefix)),
    read: async (file) => files.get(file) ?? libraries.read(file),
  };
}

/** An issue as kb check reports it, at its place in the example's own files. */
function reported(issue: Issue, name: string, example: Example): string {
  const folder = `notes/${name}/${example.name}/`;
  const inBody = issue.path === `${folder}index.md`;
  const file = inBody ? example.file : `${example.name}/${issue.path.slice(folder.length)}`;
  const line = inBody ? issue.line - HEADER.split('\n').length + 1 : issue.line;
  return `components/${name}/examples/${file}:${line}:${issue.col} ${issue.rule}: ${issue.message}`;
}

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
