import { existsSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { NodeVault } from '@kb/app/node';
import type { Output } from './output.ts';

/** The vault in the nearest folder, from cwd upwards, that holds notes/; reports on err when there is none. */
export function openVault(cwd: string, err: Output): NodeVault | undefined {
  for (let dir = cwd; ; dir = path.dirname(dir)) {
    const notes = path.join(dir, 'notes');
    // The stored case, so paths found under it compare equal to the paths the vault lists.
    if (existsSync(notes) && statSync(notes).isDirectory()) return new NodeVault(realpathSync.native(dir));
    if (path.dirname(dir) === dir) break;
  }
  err.write(`No notes/ folder in ${cwd} or its parents. Run kb inside the knowledge base.\n`);
  return undefined;
}
