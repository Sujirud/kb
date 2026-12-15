import { applyMove, loadVault, MoveError, planMove } from '@kb/core';
import { openRegistry } from './components.ts';
import type { Output } from './output.ts';
import { openVault } from './vault.ts';

/** Moves or renames one note, by paths from notes/, and names each note whose links it changed. */
export async function mv(args: string[], out: Output, err: Output): Promise<number> {
  if (args.length !== 2) {
    err.write('Give the note and its new folder, both from notes/, as in: npx --no kb mv networking/tcp-handshake protocols/tcp-handshake\n');
    return 2;
  }
  const vault = openVault(process.cwd(), err);
  if (vault === undefined) return 2;
  const registry = await openRegistry(vault.root, err);
  if (registry === undefined) return 2;

  const [from, to] = args.map(fromNotes);
  const model = await loadVault(vault, registry);
  let plan;
  try {
    plan = await planMove(model, vault, from, to);
    // The vault refuses a folder that holds only hidden files, which the plan cannot see; the move comes before any write.
    await applyMove(vault, plan);
  } catch (error) {
    if (!(error instanceof MoveError)) throw error;
    err.write(`${error.message}\nNothing was changed.\n`);
    return 1;
  }

  const [oldSlug, newSlug] = [from, to].map((folder) => folder.slice(folder.lastIndexOf('/') + 1));
  const result = oldSlug === newSlug
    ? `The slug stays ${newSlug}, so no link or URL changed.\n`
    : plan.edits.length === 0
      ? `The slug and the URL changed from ${oldSlug} to ${newSlug}. No link named the note by its slug.\n`
      : `The slug and the URL changed from ${oldSlug} to ${newSlug}, and so did the links in:\n${plan.edits.map((edit) => `${edit.path}\n`).join('')}`;
  out.write(`Moved ${from} to ${to}.\n${result}`);
  return 0;
}

/** The vault path of a folder given from notes/, with "/" or "\" between names, as Windows shells complete paths. */
function fromNotes(arg: string): string {
  return ['notes', ...arg.split(/[\\/]/).filter((name) => name !== '')].join('/');
}
