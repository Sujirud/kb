import { realpathSync } from 'node:fs';
import path from 'node:path';
import { inScope, loadVault, validate, type Issue } from '@kb/core';
import { openRegistry } from './components.ts';
import type { Output } from './output.ts';
import { openVault } from './vault.ts';

export async function check(args: string[], out: Output, err: Output): Promise<number> {
  const cwd = process.cwd();
  const vault = openVault(cwd, err);
  if (vault === undefined) return 2;
  const scopes: string[] = [];
  for (const arg of args) {
    const full = realPath(path.resolve(cwd, arg));
    if (full === undefined) {
      err.write(`Path not found: ${arg}\n`);
      return 2;
    }
    const vaultPath = vault.toVaultPath(full);
    if (vaultPath === undefined) {
      err.write(`${arg} is outside the knowledge base at ${vault.root}.\n`);
      return 2;
    }
    scopes.push(vaultPath);
  }

  const registry = await openRegistry(vault.root, err);
  if (registry === undefined) return 2;
  const model = await loadVault(vault, registry);
  const filter = scopes.length > 0 ? scopes : undefined;
  const issues = validate(model, filter);
  const notes = model.notes.filter((note) => inScope(note.path, filter)).length;
  const checked = `${notes} ${notes === 1 ? 'note' : 'notes'}`;
  if (issues.length === 0) {
    out.write(`No errors in ${checked}.\n`);
    return 0;
  }
  out.write(`${issues.map(format).join('\n\n')}\n\n${issues.length} ${issues.length === 1 ? 'error' : 'errors'}, ${checked} checked.\n`);
  return 1;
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

function format(issue: Issue): string {
  const lines = [`${issue.path}:${issue.line}:${issue.col} ${issue.severity} ${issue.rule}`, `  ${issue.message}`];
  if (issue.hint) lines.push(`  ${issue.hint}`);
  return lines.join('\n');
}
