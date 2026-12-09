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

/** The vault paths of the files and folders given on the command line, or undefined after reporting one that is not in the vault. */
export function scopesOf(vault: NodeVault, cwd: string, args: string[], err: Output): string[] | undefined {
  const scopes: string[] = [];
  for (const arg of args) {
    const full = realPath(path.resolve(cwd, arg));
    if (full === undefined) {
      err.write(`Path not found: ${arg}\n`);
      return undefined;
    }
    const vaultPath = vault.toVaultPath(full);
    if (vaultPath === undefined) {
      err.write(`${arg} is outside the knowledge base at ${vault.root}.\n`);
      return undefined;
    }
    scopes.push(vaultPath);
  }
  return scopes;
}

/** The path as the file system stores it, since macOS and Windows also find a file by a path in another case. */
function realPath(osPath: string): string | undefined {
  try {
    return realpathSync.native(osPath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}
