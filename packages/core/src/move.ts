import { resolveHeadings } from './headings.ts';
import { findLinks, linkAnchor, nameKey, rewriteLink, type WikiLink } from './links.ts';
import { parseBody } from './markdoc.ts';
import { RESERVED_LIST, RESERVED_SLUGS } from './routes.ts';
import { normalizeText } from './text.ts';
import { FOLDER_NAME, suggestName, type Vault, type VaultModel } from './vault.ts';

export interface MovePlan {
  /** Folders to move, each from its vault path to one where nothing is yet. */
  moves: [string, string][];
  /** The new text of each note whose links change, at its path after the moves, sorted by path. */
  edits: { path: string; text: string }[];
}

/** Why a move cannot be made, said so that the reader can fix it. */
export class MoveError extends Error {}

/**
 * Plans the move of the note in folder `from` to folder `to`, both vault paths such as notes/net/tcp-handshake. A
 * new folder name is a new slug, so every link that names the note by its slug gets the new one, and reads as
 * before; a link by title or alias still finds the note. A heading that holds such a link gets the id its new text
 * makes, and every link to it gets that id. Before anything changes, a MoveError refuses any move
 * after which kb check would report the new folder: a name it rejects, a place inside a note or where something
 * already is, or a slug that is reserved, another note's slug or another note's alias.
 */
export async function planMove(model: VaultModel, vault: Vault, from: string, to: string): Promise<MovePlan> {
  const note = model.notes.find((n) => n.path === `${from}/index.md`);
  if (note === undefined) {
    if (model.notes.some((n) => n.path.startsWith(`${from}/`))) {
      throw new MoveError(`${from} is a topic folder, which no link or URL names: move it as a plain folder, or move each note in it.`);
    }
    throw new MoveError(`There is no note at ${from}: a note is a folder that holds index.md.`);
  }
  if (to === from) throw new MoveError(`The note is already at ${from}.`);
  for (const name of to.split('/').slice(1)) {
    if (FOLDER_NAME.test(name)) continue;
    const suggestion = suggestName(name, false);
    const hint = suggestion === undefined ? "Use an English name; the Thai name belongs in the note's title." : `Use "${suggestion}".`;
    throw new MoveError(`Folder name "${name}" may only use a-z, 0-9 and "-". ${hint}`);
  }
  const slug = to.slice(to.lastIndexOf('/') + 1);
  if (RESERVED_SLUGS.includes(slug)) throw new MoveError(`Slug "${slug}" is reserved for a path of the app; reserved slugs are ${RESERVED_LIST}.`);
  const outer = model.notes.map((n) => n.path.slice(0, -'/index.md'.length)).find((folder) => to.startsWith(`${folder}/`));
  if (outer !== undefined) throw new MoveError(`${outer} is a note, and a note cannot hold another note.`);
  if (model.files.some((file) => file === to || file.startsWith(`${to}/`))) {
    const topic = !model.files.includes(`${to}/index.md`);
    throw new MoveError(`${to} already exists.${topic ? ` Give the note's own folder in it, as in ${to}/${note.slug}.` : ''}`);
  }

  const moves: [string, string][] = [[from, to]];
  if (slug === note.slug) return { moves, edits: [] };
  for (const other of model.notes) {
    if (other === note) continue;
    if (other.slug === slug) throw new MoveError(`Slug "${slug}" is already used by ${other.path}; note folder names must be unique.`);
    if (other.frontmatter.aliases.some((alias) => nameKey(alias) === slug)) {
      throw new MoveError(`Slug "${slug}" is an alias of ${other.path}, so links to that note by it would lead to this one instead.`);
    }
  }
  // Where notes share the slug, which kb check reports, links by it reach the first, and only that one's are rewritten.
  const reached = model.notes.find((n) => n.slug === note.slug) === note;
  const newSlug = (link: WikiLink) => (reached && link.target === note.slug ? slug : undefined);

  // A link with no text of its own reads as its slug in a heading's id, so the new slug changes the id of each heading
  // that holds one, and of any later heading whose -1, -2 follows that id. Headings keep their order, so each id pairs
  // with the one at its place. By the slug, before the move, of the note that holds the headings.
  const renamed = new Map<string, Map<string, string>>();
  for (const other of model.notes.filter((n) => n.links.some((link) => newSlug(link) !== undefined))) {
    const text = normalizeText(withNewLinks(await vault.read(other.path), other.path, (link) => ({ slug: newSlug(link) })));
    const ids = resolveHeadings(parseBody(other.path, text).body).map((heading) => heading.id);
    const changed = other.headings.flatMap((heading, i): [string, string][] => (heading.id === ids[i] ? [] : [[heading.id, ids[i]]]));
    if (changed.length > 0) renamed.set(other.slug, new Map(changed));
  }
  const newHeading = (link: WikiLink) => renamed.get(link.target)?.get(linkAnchor(link) ?? '');

  const edited = model.notes.filter((n) => n.links.some((link) => newSlug(link) !== undefined || newHeading(link) !== undefined));
  const edits = await Promise.all(edited.map(async (other) => ({
    path: other === note ? `${to}/index.md` : other.path,
    text: withNewLinks(await vault.read(other.path), other.path, (link) => ({ slug: newSlug(link), heading: newHeading(link) })),
  })));
  return { moves, edits: edits.sort((a, b) => (a.path < b.path ? -1 : 1)) };
}

/** A note's text as stored, with each link written with the slug or heading `change` gives it, and its byte order mark and line endings kept. */
function withNewLinks(stored: string, path: string, change: (link: WikiLink) => { slug?: string; heading?: string }): string {
  const text = normalizeText(stored);
  const lines = text.split('\n');
  // From the end of each line, so the columns of the links before stay right.
  for (const link of findLinks(parseBody(path, text).body, lines).reverse()) {
    const { slug, heading } = change(link);
    if ((slug === undefined && heading === undefined) || link.written === undefined) continue;
    const line = lines[link.line - 1];
    const at = link.col - 1;
    lines[link.line - 1] = line.slice(0, at) + rewriteLink(link.written, { slug, heading }) + line.slice(at + link.written.length);
  }
  const bom = stored.startsWith('\uFEFF') ? '\uFEFF' : '';
  return bom + lines.join(stored.includes('\r\n') ? '\r\n' : '\n');
}

/** Carries out a plan, the moves first: a move the file system refuses then leaves every note as it was. */
export async function applyMove(vault: Required<Vault>, plan: MovePlan): Promise<void> {
  for (const [from, to] of plan.moves) await vault.move(from, to);
  for (const { path, text } of plan.edits) await vault.write(path, text);
}
