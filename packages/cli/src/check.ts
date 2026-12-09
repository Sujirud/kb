import { inScope, loadVault, validate, type Issue } from '@kb/core';
import { openRegistry } from './components.ts';
import type { Output } from './output.ts';
import { openVault, scopesOf } from './vault.ts';

export async function check(args: string[], out: Output, err: Output): Promise<number> {
  const vault = openVault(process.cwd(), err);
  if (vault === undefined) return 2;
  const scopes = scopesOf(vault, process.cwd(), args, err);
  if (scopes === undefined) return 2;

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

function format(issue: Issue): string {
  const lines = [`${issue.path}:${issue.line}:${issue.col} ${issue.severity} ${issue.rule}`, `  ${issue.message}`];
  if (issue.hint) lines.push(`  ${issue.hint}`);
  return lines.join('\n');
}
