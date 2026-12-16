import { componentData, componentUses, inNoteFolder, type Registry } from './component.ts';
import { DataError, parseData } from './data.ts';
import { noteFolder } from './files.ts';
import { headingId } from './headings.ts';
import { error, fixWithFmt, seeCatalog, seeGuide, warning, type Issue } from './issue.ts';
import { linkAnchor, linkIndex, nameKey, resolveLink } from './links.ts';
import { parse, readUnchecked, summarize, type Note, type NoteSummary, type UncheckedNote } from './note.ts';
import { escapeRegExp, locate, tagAt } from './position.ts';
import { libraryName, RESERVED_LIST, RESERVED_SLUGS, VENDOR } from './routes.ts';
import { closest } from './suggest.ts';
import { normalizeText } from './text.ts';

/**
 * Reads files by vault-relative path with "/"; text comes back as stored, and parse and summarize normalize it.
 * A vault that only reads, such as one in memory for a test, leaves out write and move.
 */
export interface Vault {
  /** Every file under the prefix, recursively, as vault-relative paths. */
  list(prefix: string): Promise<string[]>;
  read(path: string): Promise<string>;
  /** Replaces a file's text, as UTF-8. */
  write?(path: string, text: string): Promise<void>;
  /** Moves a file or folder to a path where nothing is, making the folders above it, and throws a MoveError when something is there. */
  move?(from: string, to: string): Promise<void>;
}

export interface VaultModel {
  /** Every file under notes/ except hidden ones. */
  files: string[];
  /** The names of the libraries in vendor/, each the file vendor/<name>.js. */
  libraries: string[];
  notes: Note[];
  /** The components the notes were checked against, which kb fmt also orders attributes by. */
  registry: Registry;
}

const NOTE = /^notes\/(?:.+\/)?[^/]+\/index\.md$/;
export const FOLDER_NAME = /^[a-z0-9-]+$/;
const FILE_NAME = /^[a-z0-9-]+(\.[a-z0-9]+)*$/;

/** Names starting with a dot belong to tools such as Finder (.DS_Store) and editors, not to the knowledge base. */
export function isHidden(path: string): boolean {
  return path.split('/').some((s) => s.startsWith('.'));
}

export async function loadVault(vault: Vault, registry: Registry): Promise<VaultModel> {
  const files = (await vault.list('notes')).filter((path) => !isHidden(path)).sort();
  const existing = new Set(files);
  const texts = new Map<string, string>();
  const notes = await Promise.all(files.filter((path) => NOTE.test(path)).map(async (path) => {
    const text = await vault.read(path);
    const note = parse(path, text, registry);
    texts.set(path, normalizeText(text));
    note.issues.push(...(await fileTextIssues(note, normalizeText(text), registry, existing, vault)));
    note.issues.push(...(await dataIssues(note, existing, vault)));
    return note;
  }));
  for (const note of notes) note.issues.push(...aliasIssues(note, notes, texts.get(note.path)!));
  const libraries = (await vault.list(VENDOR)).flatMap((path) => libraryName(path) ?? []).sort();
  return { files, libraries, notes, registry };
}

/**
 * What each component that checks the text of its files, such as a widget's script, finds in them, for each use
 * whose attributes and content its schemas accept and whose files all exist; anything else is reported already.
 */
async function fileTextIssues(note: Note, text: string, registry: Registry, existing: Set<string>, vault: Vault): Promise<Issue[]> {
  const issues: Issue[] = [];
  const lines = text.split('\n');
  for (const { node, component } of componentUses(note.body, registry)) {
    if (component.fence || component.checkFiles === undefined) continue;
    let data;
    try {
      data = componentData(component, node);
    } catch {
      continue;
    }
    const written = Object.entries(component.files ?? {}).filter(([attribute, kind]) => inNoteFolder(kind) && node.attributes[attribute] !== undefined);
    const paths = written.map(([attribute]) => node.files?.[attribute]);
    if (!paths.every((path) => path !== undefined && existing.has(path))) continue;
    const texts = Object.fromEntries(await Promise.all(written.map(async ([attribute], i) => [attribute, await vault.read(paths[i]!)] as const)));
    const at = tagAt(lines, node);
    for (const problem of component.checkFiles(data, texts)) {
      issues.push(error(note.path, at.line, at.col, `${component.name}/${problem.rule}`, problem.message, seeCatalog(component.name)));
    }
  }
  return issues;
}

/**
 * Each data file the note's tags name that parseData cannot read, at the place of the problem in the file, once
 * however many tags name it; a file that does not exist is reported already.
 */
async function dataIssues(note: Note, existing: Set<string>, vault: Vault): Promise<Issue[]> {
  const paths = new Set(note.files.filter((file) => file.kind === 'data' && existing.has(file.path)).map((file) => file.path));
  const issues: Issue[] = [];
  for (const path of paths) {
    try {
      parseData(path, await vault.read(path));
    } catch (problem) {
      if (!(problem instanceof DataError)) throw problem;
      issues.push(error(path, problem.line, problem.col, 'file/unreadable-data', problem.message, seeGuide('components')));
    }
  }
  return issues;
}

/**
 * Each alias that is also another note's slug, title or alias: a link to it would go to the note with that slug,
 * or be ambiguous. Two notes with one title are reported only where a link names it, which kb fmt cannot fix.
 */
function aliasIssues(note: Note, notes: Note[], text: string): Issue[] {
  const issues: Issue[] = [];
  const lines = text.split('\n');
  const close = lines.indexOf('---', 1);
  const key = lines.findIndex((line, i) => i < close && /^aliases\s*:/.test(line)) + 1;
  for (const alias of new Set(note.frontmatter.aliases)) {
    const name = nameKey(alias);
    const other = notes.find((n) => n !== note && (n.slug === name || [n.frontmatter.title, ...n.frontmatter.aliases].some((a) => nameKey(a) === name)));
    if (other === undefined) continue;
    const what = other.slug === name ? 'slug' : nameKey(other.frontmatter.title) === name ? 'title' : 'alias';
    const effect = what === 'slug' ? 'so a link to it goes to that note' : 'so a link to it could mean either note';
    const at = locate(lines, key, close, new RegExp(escapeRegExp(alias))) ?? { line: Math.max(1, key), col: 1 };
    issues.push(error(note.path, at.line, at.col, 'frontmatter/alias-collision',
      `Alias "${alias}" is also the ${what} of ${other.path}, ${effect}. Remove the alias, or change it.`, seeGuide('links')));
  }
  return issues;
}

/** Every note's path, slug and frontmatter, sorted by path; bodies are not parsed. */
export async function listNotes(vault: Vault): Promise<NoteSummary[]> {
  return Promise.all((await noteFiles(vault)).map(async (path) => summarize(path, await vault.read(path))));
}

/** Each note read by listUncheckedNotes, by path, with the text it was read from. */
export type NoteCache = Map<string, { text: string; note: UncheckedNote }>;

/**
 * Every note as UncheckedNote, sorted by path, for backlinks and the search index. A cache that lives between calls
 * keeps each note whose text has not changed, so it is not read again.
 */
export async function listUncheckedNotes(vault: Vault, cache?: NoteCache): Promise<UncheckedNote[]> {
  return Promise.all((await noteFiles(vault)).map(async (path) => {
    const text = await vault.read(path);
    const cached = cache?.get(path);
    if (cached?.text === text) return cached.note;
    const note = readUnchecked(path, text);
    cache?.set(path, { text, note });
    return note;
  }));
}

async function noteFiles(vault: Vault): Promise<string[]> {
  return (await vault.list('notes')).filter((path) => !isHidden(path) && NOTE.test(path)).sort();
}

/** All issues in the vault, or only those inside the given vault-relative files and folders. */
export function validate(model: VaultModel, paths?: string[]): Issue[] {
  const issues = [
    ...model.notes.flatMap((note) => note.issues),
    ...nameIssues(model.files),
    ...structureIssues(model),
    ...missingFileIssues(model),
    ...linkIssues(model),
    ...idIssues(model),
  ];
  return issues
    .filter((issue) => inScope(issue.path, paths))
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : a.line - b.line || a.col - b.col));
}

/** True when the path is inside a scope, or is a folder that holds one, since a bad folder name concerns every file under it. */
export function inScope(path: string, scopes?: string[]): boolean {
  if (scopes === undefined) return true;
  return scopes.some((s) => {
    const folder = s === '' || s.endsWith('/') ? s : `${s}/`;
    return path === s || path.startsWith(folder) || (path.endsWith('/') && folder.startsWith(path));
  });
}

function nameIssues(files: string[]): Issue[] {
  const issues: Issue[] = [];
  const seen = new Set<string>();
  for (const file of files) {
    const segments = file.split('/');
    for (let i = 1; i < segments.length; i++) {
      const name = segments[i];
      const isFile = i === segments.length - 1;
      const path = isFile ? file : `${segments.slice(0, i + 1).join('/')}/`;
      if (seen.has(path) || (isFile ? FILE_NAME : FOLDER_NAME).test(name)) continue;
      seen.add(path);
      const suggestion = suggestName(name, isFile);
      const rule = isFile
        ? `File name "${name}" may only use a-z, 0-9 and "-" before the extension.`
        : `Folder name "${name}" may only use a-z, 0-9 and "-".`;
      const fix = suggestion
        ? `Rename it to "${suggestion}".`
        : isFile
          ? 'Use an English name; Thai text belongs in the note itself.'
          : "Use an English name; the Thai name belongs in the note's title.";
      issues.push(error(path, 1, 1, 'path/invalid-name', `${rule} ${fix}`, seeGuide('where-a-note-lives')));
    }
  }
  return issues;
}

export function suggestName(name: string, isFile: boolean): string | undefined {
  const dot = isFile ? name.lastIndexOf('.') : -1;
  const base = (dot > 0 ? name.slice(0, dot) : name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const extension = dot > 0 ? name.slice(dot).toLowerCase().replace(/[^.a-z0-9]/g, '') : '';
  return base === '' ? undefined : base + extension;
}

/**
 * Each link to no note, to one of several, by title or alias where a slug belongs, or to a heading the note lacks,
 * and as a warning each link from a published note to a draft, which the website shows as plain text.
 */
function linkIssues(model: VaultModel): Issue[] {
  const index = linkIndex(model.notes);
  const names = new Map<string, string>();
  for (const note of model.notes) {
    for (const name of [note.slug, note.frontmatter.title, ...note.frontmatter.aliases]) names.set(nameKey(name), note.slug);
  }
  const issues: Issue[] = [];
  for (const note of model.notes) {
    for (const link of note.links) {
      const report = (rule: string, message: string, hint: string) => issues.push(error(note.path, link.line, link.col, `link/${rule}`, message, hint));
      if (link.target === '') {
        report('missing-note', 'A link names a note before any "#" or "|", by its slug.', seeGuide('links'));
        continue;
      }
      const resolved = resolveLink(link.target, index);
      if (resolved === undefined) {
        const suggestion = closest(nameKey(link.target), names.keys());
        const mean = suggestion === undefined ? '' : ` Did you mean [[${names.get(suggestion)}]]?`;
        report('missing-note', `No note has the slug, title or alias "${link.target}".${mean}`, seeGuide('links'));
        continue;
      }
      if ('ambiguous' in resolved) {
        const options = resolved.ambiguous.map((n) => `[[${n.slug}]] (${n.path})`).join(', ');
        report('ambiguous', `"${link.target}" is the title or an alias of more than one note. Link by the slug of the one you mean: ${options}.`, seeGuide('links'));
        continue;
      }
      if (resolved.by !== 'slug') {
        report('not-slug', `[[${link.target}]] names a note by its ${resolved.by}; a link names its slug, "${resolved.note.slug}", so it keeps working when the title changes.`,
          fixWithFmt(note.path));
      }
      if (resolved.note.frontmatter.draft && !note.frontmatter.draft) {
        issues.push(warning(note.path, link.line, link.col, 'link/to-draft',
          `Note "${resolved.note.slug}" is a draft, so the website shows this link as plain text until that note is published.`, seeGuide('links')));
      }
      const anchor = linkAnchor(link);
      const headings = model.notes.find((n) => n.path === resolved.note.path)!.headings;
      if (anchor === undefined || headings.some((h) => h.id === anchor)) continue;
      const own = headings.find((h) => headingId(h.text) === anchor);
      if (own !== undefined) {
        report('missing-heading', `The heading "${own.text}" of note "${resolved.note.slug}" has the id "${own.id}", so a link names it as [[${resolved.note.slug}#${own.id}]].`, seeGuide('links'));
        continue;
      }
      const suggestion = closest(anchor, headings.map((h) => h.id));
      const mean = suggestion === undefined ? '' : ` Did you mean "${headings.find((h) => h.id === suggestion)!.text}"?`;
      const known = headings.length === 0 ? 'It has no headings.' : `Its headings are ${headings.map((h) => `"${h.text}"`).join(', ')}.`;
      report('missing-heading', `Note "${resolved.note.slug}" has no heading "${link.heading}".${mean || ` ${known}`}`, seeGuide('links'));
    }
  }
  return issues;
}

/** Each id that more than one tag carries, in one note or in several, at each of its places. */
function idIssues(model: VaultModel): Issue[] {
  const places = new Map<string, { path: string; line: number; col: number }[]>();
  for (const note of model.notes) {
    for (const { id, line, col } of note.ids) places.set(id, [...(places.get(id) ?? []), { path: note.path, line, col }]);
  }
  const issues: Issue[] = [];
  for (const [id, all] of places) {
    if (all.length < 2) continue;
    for (const place of all) {
      const others = all.filter((other) => other !== place).map((other) => `${other.path}:${other.line}`).join(', ');
      issues.push(error(place.path, place.line, place.col, 'id/duplicate',
        `Id "${id}" is also used at ${others}. Keep it on the tag that had it first, and delete it from the others for kb fmt to write new ones.`,
        seeGuide('components')));
    }
  }
  return issues;
}

function missingFileIssues(model: VaultModel): Issue[] {
  const files = new Set(model.files);
  const issues: Issue[] = [];
  for (const note of model.notes) {
    const folder = `${noteFolder(note.path)}/`;
    const inFolder = model.files.filter((file) => file.startsWith(folder)).map((file) => file.slice(folder.length));
    for (const reference of note.files) {
      const report = (message: string, hint: string) => issues.push(error(note.path, reference.line, reference.col, 'file/missing', message, hint));
      if (reference.kind === 'library') {
        const name = reference.name;
        if (model.libraries.includes(name)) continue;
        const message = `Library "${name}" is not in vendor/: there is no ${reference.path}.`;
        const suggestion = closest(name, model.libraries);
        const known = model.libraries.length === 0 ? 'There are no libraries in vendor/' : `The libraries in vendor/ are ${model.libraries.join(', ')}`;
        const fix = suggestion ? `Did you mean "${suggestion}"?` : `${known}; adding one needs the owner's approval.`;
        report(`${message} ${fix}`, seeGuide('components'));
        continue;
      }
      if (files.has(reference.path)) continue;
      const written = reference.path.slice(folder.length);
      const name = written.slice(written.lastIndexOf('/') + 1);
      const sameName = inFolder.filter((file) => file.slice(file.lastIndexOf('/') + 1) === name);
      const message = `${reference.kind === 'image' ? 'Image file' : 'File'} "${written}" does not exist in this note's folder.`;
      const fix = sameName.length === 1 ? `Did you mean "${sameName[0]}"?` : "Paths start from the note's folder, as in assets/diagram.svg.";
      report(`${message} ${fix}`, seeGuide(reference.kind === 'image' ? 'the-body' : 'where-a-note-lives'));
    }
  }
  return issues;
}

function structureIssues(model: VaultModel): Issue[] {
  const issues: Issue[] = [];
  const folderOf = (path: string) => path.slice(0, path.lastIndexOf('/'));
  const noteFolders = model.notes.map((note) => folderOf(note.path));

  for (const file of model.files) {
    if (!file.endsWith('.md') || NOTE.test(file)) continue;
    const folder = folderOf(file);
    const owner = noteFolders.find((f) => folder === f || folder.startsWith(`${f}/`));
    const fix = owner
      ? `Merge it into ${owner}/index.md, or move it to a note folder of its own.`
      : `Move it to ${folder}/${file.slice(folder.length + 1, -'.md'.length)}/index.md.`;
    issues.push(error(file, 1, 1, 'note/stray-markdown', `Only index.md files are read as notes, so this file is ignored. ${fix}`, seeGuide('where-a-note-lives')));
  }

  const bySlug = new Map<string, Note[]>();
  for (const note of model.notes) {
    const folder = folderOf(note.path);
    const outer = noteFolders.find((f) => folder.startsWith(`${f}/`));
    if (outer) {
      issues.push(error(note.path, 1, 1, 'note/nested-note',
        `This note is inside the note ${outer}; a note cannot contain another note. Move the folder out, for example to ${folderOf(outer)}/${note.slug}.`,
        seeGuide('where-a-note-lives')));
    }
    if (RESERVED_SLUGS.includes(note.slug)) {
      issues.push(error(note.path, 1, 1, 'note/reserved-slug',
        `Slug "${note.slug}" is reserved for a path of the app. Rename the folder; reserved slugs are ${RESERVED_LIST}.`, seeGuide('where-a-note-lives')));
    }
    bySlug.set(note.slug, [...(bySlug.get(note.slug) ?? []), note]);
  }
  for (const [slug, notes] of bySlug) {
    if (notes.length < 2) continue;
    for (const note of notes) {
      const others = notes.filter((n) => n !== note).map((n) => n.path).join(', ');
      issues.push(error(note.path, 1, 1, 'note/duplicate-slug',
        `Slug "${slug}" is also used by ${others}; note folder names must be unique. Rename one of the folders.`, seeGuide('where-a-note-lives')));
    }
  }
  return issues;
}
