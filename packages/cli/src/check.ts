import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { inScope, loadVault, validate, type Issue } from '@kb/core';
import { NodeVault } from './node-vault.ts';
import type { Output } from './output.ts';

export async function check(args: string[], out: Output, err: Output): Promise<number> {
  const cwd = process.cwd();
  const root = findRoot(cwd);
  if (root === undefined) {
    err.write(`No notes/ folder in ${cwd} or its parents. Run kb inside the knowledge base.\n`);
    return 2;
  }
  const vault = new NodeVault(root);
  const scopes: string[] = [];
  for (const arg of args) {
    const full = path.resolve(cwd, arg);
    const vaultPath = vault.toVaultPath(full);
    if (vaultPath === undefined) {
      err.write(`${arg} is outside the knowledge base at ${root}.\n`);
      return 2;
    }
    if (!existsSync(full)) {
      err.write(`Path not found: ${arg}\n`);
      return 2;
    }
    scopes.push(vaultPath);
  }

  const model = await loadVault(vault);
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

function format(issue: Issue): string {
  const lines = [`${issue.path}:${issue.line}:${issue.col} ${issue.severity} ${issue.rule}`, `  ${issue.message}`];
  if (issue.hint) lines.push(`  ${issue.hint}`);
  return lines.join('\n');
}

/** The nearest folder, from start upwards, that holds notes/. */
function findRoot(start: string): string | undefined {
  for (let dir = start; ; dir = path.dirname(dir)) {
    const notes = path.join(dir, 'notes');
    if (existsSync(notes) && statSync(notes).isDirectory()) return dir;
    if (path.dirname(dir) === dir) return undefined;
  }
}
