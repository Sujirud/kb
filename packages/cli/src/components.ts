import { loadRegistry } from '@kb/app/node';
import type { Registry } from '@kb/core';
import type { Output } from './output.ts';

/** The registry, or undefined after reporting on err why a component could not be loaded. */
export async function openRegistry(root: string, err: Output): Promise<Registry | undefined> {
  try {
    return await loadRegistry(root);
  } catch (error) {
    err.write(`${(error as Error).message}\n`);
    return undefined;
  }
}
