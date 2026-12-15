import { listUncheckedNotes } from '@kb/core';
import { buildIndex, search as find } from '@kb/core/search';
import { openRegistry } from './components.ts';
import type { Output } from './output.ts';
import { openVault } from './vault.ts';

/** Prints the notes that match the query, best first: each one's path and title, then its summary. */
export async function search(args: string[], out: Output, err: Output): Promise<number> {
  // The words may come quoted or not, so an agent can pass a question as it is.
  const query = args.join(' ').trim();
  if (query === '') {
    err.write('Give a query, as in: npx --no kb search "tcp handshake"\n');
    return 2;
  }
  const vault = openVault(process.cwd(), err);
  if (vault === undefined) return 2;
  // The index is the one the app searches: the components say what of their content counts, such as a quiz's
  // questions without its answers, so that a note matches here as it does there.
  const registry = await openRegistry(vault.root, err);
  if (registry === undefined) return 2;

  const hits = find(buildIndex(await listUncheckedNotes(vault), registry), query);
  if (hits.length === 0) {
    out.write(`No notes match "${query}".\n`);
    return 0;
  }
  out.write(hits.map((hit) => `${hit.path}  ${hit.title}\n${hit.summary === '' ? '' : `  ${hit.summary}\n`}`).join(''));
  return 0;
}
