import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { loadRegistry } from '@kb/app/node';
import type { Registry } from '@kb/core';
import type { Output } from './output.ts';

/** An example of a component: a piece of a note body that passes kb check, named by its file in examples/. */
export interface Example {
  name: string;
  text: string;
}

/** The registry, or undefined after reporting on err why a component could not be loaded. */
export async function openRegistry(root: string, err: Output): Promise<Registry | undefined> {
  try {
    return await loadRegistry(root);
  } catch (error) {
    err.write(`${(error as Error).message}\n`);
    return undefined;
  }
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

/** The files in the component's examples/, sorted by name. */
export async function readExamples(root: string, name: string): Promise<Example[]> {
  const dir = path.join(root, 'components', name, 'examples');
  let files: string[];
  try {
    files = (await readdir(dir)).filter((file) => file.endsWith('.md')).sort();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
  return Promise.all(files.map(async (file) => ({ name: file.slice(0, -'.md'.length), text: await readFile(path.join(dir, file), 'utf8') })));
}
