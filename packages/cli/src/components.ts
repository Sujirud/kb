import { loadRegistry } from '@kb/app/node';
import { closest, type Registry } from '@kb/core';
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

/**
 * Why a name that a command takes is no component: a child tag is sent to the component it goes inside, with the same
 * command, and any other name to the catalog, with the closest component's name when one is near.
 */
export function notAComponent(name: string, registry: Registry, command: string): string {
  const parents = registry.parents.get(name);
  if (parents) return `"${name}" is a child tag of ${parents.join(' and ')}.\n  See: npx --no kb ${command} ${parents[0]}\n`;
  const suggestion = closest(name, registry.components.keys());
  return `Unknown component "${name}".${suggestion ? ` Did you mean "${suggestion}"?` : ''}\n  See: npx --no kb catalog\n`;
}
