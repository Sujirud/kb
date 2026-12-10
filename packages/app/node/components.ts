import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRegistry, type Registry } from '@kb/core';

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
