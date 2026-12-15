import { backlinks as linksTo, linkIndex, listUncheckedNotes, resolveLink, titleOf } from '@kb/core';
import type { Output } from './output.ts';
import { openVault } from './vault.ts';

/** Lists the notes that link to a note, as its page in the app does: path and title, by title in Thai order. */
export async function backlinks(args: string[], out: Output, err: Output): Promise<number> {
  if (args.length !== 1) {
    err.write('Give one slug, as in: npx --no kb backlinks tcp-handshake\n');
    return 2;
  }
  const vault = openVault(process.cwd(), err);
  if (vault === undefined) return 2;

  const [slug] = args;
  const notes = await listUncheckedNotes(vault);
  const note = notes.find((n) => n.slug === slug);
  if (note === undefined) {
    // A title or an alias names the note a link to it would reach, which is the slug to give instead.
    const resolved = resolveLink(slug, linkIndex(notes));
    const mean = resolved !== undefined && 'note' in resolved ? ` Did you mean "${resolved.note.slug}"?` : '';
    err.write(`No note has the slug "${slug}".${mean}\n`);
    return 2;
  }
  const list = linksTo(note, notes);
  out.write(list.length === 0 ? `No notes link to ${slug}.\n` : `${list.map((n) => `${n.path}  ${titleOf(n)}`).join('\n')}\n`);
  return 0;
}
