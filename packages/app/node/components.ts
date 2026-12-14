import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRegistry, isHidden, type Registry } from '@kb/core';

/**
 * The components in components/ of a root: one folder each, found without a central list. Node runs each
 * component.ts from source, as it runs the CLI; the view it names is never loaded here.
 */
export async function loadRegistry(root: string): Promise<Registry> {
  const definitions: Record<string, unknown> = {};
  for (const folder of await componentFolders(root)) {
    const file = path.join(root, 'components', folder, 'component.ts');
    if (!existsSync(file)) throw new Error(`components/${folder}/ has no component.ts; each folder in components/ is one component.`);
    try {
      definitions[folder] = ((await import(pathToFileURL(file).href)) as { default?: unknown }).default;
    } catch (error) {
      throw new Error(`components/${folder}/component.ts could not be loaded: ${String(error)}`);
    }
  }
  return createRegistry(definitions);
}

async function componentFolders(root: string): Promise<string[]> {
  try {
    const entries = await readdir(path.join(root, 'components'), { withFileTypes: true });
    return entries.filter((entry) => entry.isDirectory() && !entry.name.startsWith('.')).map((entry) => entry.name).sort();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}

/**
 * An example of a component: a piece of a note body that passes kb check, named by its file in examples/, or by its
 * folder there when it uses files, which the folder holds beside the piece, index.md, as a note's folder would.
 */
export interface Example {
  name: string;
  /** The path of the piece from examples/, such as tip.md or slider/index.md. */
  file: string;
  text: string;
  /** The files the piece uses, by their path from its folder, sorted by path. */
  files: { path: string; text: string }[];
}

/** The component's guide.md: when to use it, when not to, and the mistakes to avoid. */
export async function readGuide(root: string, name: string): Promise<string | undefined> {
  try {
    return await readFile(path.join(root, 'components', name, 'guide.md'), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}

/** The examples in the component's examples/, sorted by name. */
export async function readExamples(root: string, name: string): Promise<Example[]> {
  const dir = path.join(root, 'components', name, 'examples');
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
  const examples = entries
    .filter((entry) => !isHidden(entry.name) && (entry.isDirectory() || (entry.isFile() && entry.name.endsWith('.md'))))
    .map(async (entry): Promise<Example> => {
      if (entry.isFile()) {
        return { name: entry.name.slice(0, -'.md'.length), file: entry.name, text: await readFile(path.join(dir, entry.name), 'utf8'), files: [] };
      }
      const folder = path.join(dir, entry.name);
      const paths = (await readdir(folder, { recursive: true, withFileTypes: true }))
        .filter((file) => file.isFile())
        .map((file) => path.relative(folder, path.join(file.parentPath, file.name)).split(path.sep).join('/'))
        .filter((file) => file !== 'index.md' && !isHidden(file))
        .sort();
      return {
        name: entry.name,
        file: `${entry.name}/index.md`,
        text: await readFile(path.join(folder, 'index.md'), 'utf8'),
        files: await Promise.all(paths.map(async (file) => ({ path: file, text: await readFile(path.join(folder, file), 'utf8') }))),
      };
    });
  return (await Promise.all(examples)).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}
