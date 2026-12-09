import { format, inScope, loadVault } from '@kb/core';
import { openRegistry } from './components.ts';
import type { Output } from './output.ts';
import { openVault, scopesOf } from './vault.ts';

/** Formats every note, or those in the given files and folders, and names each file it changed. */
export async function fmt(args: string[], out: Output, err: Output): Promise<number> {
  const vault = openVault(process.cwd(), err);
  if (vault === undefined) return 2;
  const scopes = scopesOf(vault, process.cwd(), args, err);
  if (scopes === undefined) return 2;
  const registry = await openRegistry(vault.root, err);
  if (registry === undefined) return 2;

  const model = await loadVault(vault, registry);
  const notes = model.notes.filter((note) => inScope(note.path, scopes.length > 0 ? scopes : undefined));
  const changed: string[] = [];
  for (const note of notes) {
    // The text as stored: parsing takes out CRLF and a byte order mark, which are what fmt fixes first.
    const stored = await vault.read(note.path);
    const formatted = format(stored, model);
    if (formatted === stored) continue;
    await vault.write(note.path, formatted);
    changed.push(note.path);
  }
  const counted = `${notes.length} ${notes.length === 1 ? 'note' : 'notes'}`;
  out.write(changed.length === 0 ? `No changes in ${counted}.\n` : `${changed.join('\n')}\n\nFormatted ${changed.length} of ${counted}.\n`);
  return 0;
}
