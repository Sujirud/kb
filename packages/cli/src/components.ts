import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRegistry, type Registry } from '@kb/core';
import type { Output } from './output.ts';

/** An example of a component: a piece of a note body that passes kb check, named by its file in examples/. */
export interface Example {
  name: string;
  text: string;
}

/**
 * The components in components/ of the vault root: one folder each, found without a central list. Node runs each
 * component.ts from source, as it runs the CLI; the view it names is never loaded here.
 */
export async function loadRegistry(root: string): Promise<Registry> {
  const definitions: Record<string, unknown> = {};
  for (const folder of await folders(path.join(root, 'components'))) {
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

async function folders(dir: string): Promise<string[]> {
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    return entries.filter((entry) => entry.isDirectory() && !entry.name.startsWith('.')).map((entry) => entry.name).sort();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}
