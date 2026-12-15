import type { Registry } from './component.ts';
import { resolveFiles, type FileReference } from './files.ts';
import { footnotesOf, type Footnote } from './footnotes.ts';
import { readFrontmatter, type Frontmatter } from './frontmatter.ts';
import { resolveHeadings, type Heading } from './headings.ts';
import type { IdReference } from './ids.ts';
import type { Issue } from './issue.ts';
import { indentIssues } from './layout.ts';
import { findLinks, type LinkReference, type WikiLink } from './links.ts';
import { parseBody, type KbNode } from './markdoc.ts';
import { tagIds, tagIssues } from './tags.ts';
import { normalizeText } from './text.ts';

/** Enough to list, sort and find notes without parsing their bodies. */
export interface NoteSummary {
  /** Vault-relative path of the note's index.md. */
  path: string;
  /** The note's folder name, unique across notes/ and used in links and URLs. */
  slug: string;
  /** The topic folders the note sits in, from the top-level topic down; empty for a note directly in notes/. */
  topics: string[];
  frontmatter: Frontmatter;
}

export interface Note extends NoteSummary {
  body: KbNode;
  headings: Heading[];
  /** The files the note uses: those in its folder that its pictures and tags name, and libraries in vendor/. */
  files: FileReference[];
  /** Its [[...]] links, in the order they are written. */
  links: LinkReference[];
  /** The footnotes readers see, in the order of their numbers. */
  footnotes: Footnote[];
  /** The ids its tags carry, such as each question's, which kb check compares across the vault. */
  ids: IdReference[];
  /** The problems kb check reports in the note, and those loadVault finds in the files it uses, at their own paths. */
  issues: Issue[];
}

/**
 * A note read without checking its tags against the components, so without a registry: its body and the links in
 * it, which backlinks and the search index need.
 */
export interface UncheckedNote extends NoteSummary {
  body: KbNode;
  links: WikiLink[];
}

/** Parses one note from its text as stored in the file, and checks its tags against the components of the registry. */
export function parse(path: string, stored: string, registry: Registry): Note {
  const text = normalizeText(stored);
  const { frontmatter, issues: frontmatterIssues } = readFrontmatter(path, text);
  const { body, issues: bodyIssues } = parseBody(path, text);
  const headings = resolveHeadings(body);
  const { files, issues: fileIssues } = resolveFiles(path, body, text, registry);
  const links = findLinks(body, text.split('\n')).map(({ written, inTable, ...link }) => link);
  const issues = [...frontmatterIssues, ...bodyIssues, ...tagIssues(path, text, body, registry), ...indentIssues(path, text, body), ...fileIssues];
  return { ...placeOf(path), frontmatter, body, headings, files, links, footnotes: footnotesOf(body), ids: tagIds(text, body, registry), issues };
}

/** Reads a note as UncheckedNote, which is faster than parse and needs no registry. */
export function readUnchecked(path: string, stored: string): UncheckedNote {
  const text = normalizeText(stored);
  const { body } = parseBody(path, text);
  const links = findLinks(body, text.split('\n')).map(({ line, col, written, inTable, ...link }) => link);
  return { ...placeOf(path), frontmatter: readFrontmatter(path, text).frontmatter, body, links };
}

/** Reads only the frontmatter, which is far faster than parse when listing every note. */
export function summarize(path: string, stored: string): NoteSummary {
  return { ...placeOf(path), frontmatter: readFrontmatter(path, normalizeText(stored)).frontmatter };
}

/** The note's name as readers see it: its title, or its slug while the title is missing, which kb check reports. */
export function titleOf(note: NoteSummary): string {
  return note.frontmatter.title || note.slug;
}

const collator = new Intl.Collator('th');

/** The order of notes in every list readers see: by title, in Thai order, which puts Thai titles before Latin ones. */
export function byTitle(a: NoteSummary, b: NoteSummary): number {
  return collator.compare(titleOf(a), titleOf(b)) || (a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
}

/** Where a note sits: notes/<topic>/.../<slug>/index.md. */
function placeOf(path: string): Pick<NoteSummary, 'path' | 'slug' | 'topics'> {
  const segments = path.split('/');
  return { path, slug: segments[segments.length - 2], topics: segments.slice(1, -2) };
}
