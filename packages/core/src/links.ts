import { headingId } from './headings.ts';
import { error, seeGuide, type Issue } from './issue.ts';
import { INLINE, type KbNode } from './markdoc.ts';
import { byTitle, titleOf, type NoteSummary, type UncheckedNote } from './note.ts';
import { codeSpans, escapeRegExp, locate, type Position } from './position.ts';

/** A [[...]] link: Markdoc has no syntax for one, so core turns it into a `wikilink` node of its own. */
export interface WikiLink {
  /** The slug of the note it links to, or, until kb fmt writes the slug, the note's title or one of its aliases. */
  target: string;
  /** The heading as written after "#", which matches the heading whose id it makes by the rule for heading ids. */
  heading?: string;
  /** The text after "|", which readers see in place of the note's name. */
  text?: string;
}

/** A link in a note, and where it is written. */
export interface LinkReference extends WikiLink, Position {}

/** A link with what kb fmt needs to write it again: the text as written, which a table writes with "\|". */
interface WrittenLink extends LinkReference {
  written?: string;
  inTable: boolean;
}

const LINK = /\[\[([^[\]]+?)\]\]/g;

/** Reads the text between [[ and ]], after Markdown has taken out its escapes such as "\|". */
function readLink(inner: string): WikiLink {
  const bar = inner.indexOf('|');
  const name = bar === -1 ? inner : inner.slice(0, bar);
  const hash = name.indexOf('#');
  const link: WikiLink = { target: (hash === -1 ? name : name.slice(0, hash)).trim() };
  const heading = hash === -1 ? '' : name.slice(hash + 1).trim();
  const text = bar === -1 ? '' : inner.slice(bar + 1).trim();
  if (heading !== '') link.heading = heading;
  if (text !== '') link.text = text;
  return link;
}

/**
 * Turns each [[...]] in the text of a body into a `wikilink` node. A link and its text arrive in one text node
 * unless other syntax splits them; inline code and code fences have no text nodes, so their [[...]] stay as written.
 * A Markdown link cannot hold another link, so the text of one keeps its [[...]], which linkSyntaxIssues reports.
 */
export function splitWikiLinks(node: KbNode): void {
  if (node.type === 'link') return;
  node.children = node.children.flatMap((child) => {
    if (child.type !== 'text') {
      splitWikiLinks(child);
      return [child];
    }
    const content = String(child.attributes.content ?? '');
    const out: KbNode[] = [];
    let last = 0;
    for (const match of content.matchAll(LINK)) {
      if (match.index > last) out.push(textNode(content.slice(last, match.index), child));
      out.push({ type: 'wikilink', attributes: { ...readLink(match[1]) }, children: [], loc: child.loc });
      last = match.index + match[0].length;
    }
    if (last === 0) return [child];
    if (last < content.length) out.push(textNode(content.slice(last), child));
    return out;
  });
}

function textNode(content: string, like: KbNode): KbNode {
  return { type: 'text', attributes: { content }, children: [], loc: like.loc };
}

/**
 * Reports each [[ outside code that did not become a link, with the reason, since a link Markdown took for its own
 * syntax is neither checked nor counted in backlinks:
 * - emphasis or code in its text splits it over several nodes;
 * - ]] right before "(" or "[" makes a Markdown link of it, whose text is [x];
 * - a line "[x]: url" makes a Markdown link of the [x] inside [[x]];
 * - it is in the text of a Markdown link, which cannot hold another link.
 */
export function linkSyntaxIssues(path: string, lines: string[], body: KbNode): Issue[] {
  const issues: Issue[] = [];
  // A link that works can read the same as one that does not, and is never the one reported.
  const found = new Set(findLinks(body, lines).map(({ line, col }) => `${line}:${col - 1}`));
  const report = (node: KbNode, written: string, cause: string, fix: string) => {
    const at = locateWritten(lines, node, written, found) ?? { line: node.loc.start, col: 1 };
    issues.push(error(path, at.line, at.col, 'link/not-a-link', `${cause} ${fix}`, seeGuide('links')));
  };

  const visit = (node: KbNode): void => {
    // A tight list item holds its text and the lists inside it side by side.
    node.children.filter((child) => !INLINE.has(child.type)).forEach(visit);
    // The inline content of one block, in the order it is written.
    const run: { node: KbNode; parent: KbNode; inLink: boolean }[] = [];
    const flatten = (parent: KbNode, children: KbNode[], inLink: boolean) => {
      for (const child of children) {
        run.push({ node: child, parent, inLink });
        flatten(child, child.children, inLink || child.type === 'link');
      }
    };
    flatten(node, node.children.filter((child) => INLINE.has(child.type)), false);

    run.forEach(({ node: child, parent, inLink }, i) => {
      const content = child.type === 'text' ? String(child.attributes.content ?? '') : '';
      if (child.type === 'text' && inLink) {
        for (const match of content.matchAll(LINK)) {
          report(child, match[0], `${match[0]} is inside the text of a Markdown link, and a link cannot hold another link.`,
            'Move it out of the brackets of the Markdown link.');
        }
        return;
      }
      if (child.type === 'text') {
        const open = content.lastIndexOf('[[');
        if (open === -1 || content.indexOf(']]', open) !== -1) return;
        const closed = run.slice(i + 1).some((later) => later.node.type === 'text' && !later.inLink && String(later.node.attributes.content).includes(']]'));
        if (closed) {
          report(child, content.slice(open), 'The text of this link has emphasis or code, so Markdown splits it and it is not a link.',
            'Write the text after "|" as plain text.');
        } else {
          report(child, '[[', '[[ has no closing ]], so it is not a link.', 'Close the link with ]], or put code such as a[[0]] in backticks.');
        }
        return;
      }
      if (child.type !== 'link') return;
      const text = inlineText(child);
      if (text.startsWith('[') && text.endsWith(']')) {
        report(child, `[${text}]`, `Markdown reads [${text}] with the "(" or "[" right after it as a Markdown link, so it is not a link to a note.`,
          'Leave a space between ]] and the "(" or "[" after it.');
        return;
      }
      const siblings = parent.children;
      const at = siblings.indexOf(child);
      const before = siblings[at - 1];
      const after = siblings[at + 1];
      if (before?.type !== 'text' || after?.type !== 'text') return;
      if (!String(before.attributes.content).endsWith('[') || !String(after.attributes.content).startsWith(']')) return;
      const definition = definitionLine(lines, text);
      if (definition === undefined) return;
      report(child, `[[${text}]]`, `Line ${definition} defines the Markdown link [${text}], so Markdown reads [[${text}]] as that link.`,
        'Remove that line, or rename it and the Markdown links that use it.');
    });
  };
  visit(body);
  return issues;
}

function inlineText(node: KbNode): string {
  if (node.type === 'text' || node.type === 'code') return String(node.attributes.content ?? '');
  return node.children.map(inlineText).join('');
}

/** The line of a link reference definition such as "[x]: https://…", whose label Markdown compares in any case. */
function definitionLine(lines: string[], label: string): number | undefined {
  const name = label.trim().replace(/\s+/g, ' ').toLowerCase();
  const at = lines.findIndex((line) => {
    const match = /^ {0,3}\[([^\]]+)\]:/.exec(line);
    return match !== null && match[1].trim().replace(/\s+/g, ' ').toLowerCase() === name;
  });
  return at === -1 ? undefined : at + 1;
}

/** Where text as Markdown gives it is written in the lines of its node, where a "|" may be written "\|" in a table. */
function locateWritten(lines: string[], node: KbNode, written: string, found: Set<string>): Position | undefined {
  const pattern = new RegExp(escapeRegExp(written).replace(/\\\|/g, '\\\\?\\|'));
  return locate(lines, node.loc.start, node.loc.end, pattern, found) ?? locate(lines, node.loc.start, node.loc.end, /\[\[/, found);
}

/**
 * Every link in a body, in the order it is written, with its place in the note's lines. Markdown gives the text
 * without its escapes, so each node is matched with the [[...]] written outside code spans in its lines that reads
 * the same once those are taken out.
 */
export function findLinks(body: KbNode, lines: string[]): WrittenLink[] {
  const links: WrittenLink[] = [];
  const used = new Set<string>();
  const visit = (node: KbNode, inTable: boolean): void => {
    if (node.type !== 'wikilink') {
      for (const child of node.children) visit(child, inTable || node.type === 'table');
      return;
    }
    const link = node.attributes as unknown as WikiLink;
    const same = (written: WikiLink) => written.target === link.target && written.heading === link.heading && written.text === link.text;
    let place: WrittenLink | undefined;
    for (let line = node.loc.start; line <= node.loc.end && place === undefined; line++) {
      for (const { col, written } of writtenLinks(lines[line - 1] ?? '')) {
        const key = `${line}:${col}`;
        if (used.has(key) || !same(readLink(unescape(written.slice(2, -2))))) continue;
        used.add(key);
        place = { ...link, line, col, written, inTable };
        break;
      }
    }
    links.push(place ?? { ...link, line: node.loc.start, col: 1, inTable });
  };
  visit(body, false);
  return links;
}

/** Each [[...]] on a line outside its code spans, with its 1-based column. */
function writtenLinks(line: string): { col: number; written: string }[] {
  const spans = codeSpans(line);
  return [...line.matchAll(LINK)]
    .filter((match) => !spans.some(([start, end]) => match.index >= start && match.index < end))
    .map((match) => ({ col: match.index + 1, written: match[0] }));
}

/** Text with Markdown's backslash escapes of ASCII punctuation taken out, as a text node holds it. */
function unescape(text: string): string {
  return text.replace(/\\([!-/:-@[-`{-~])/g, '$1');
}

/**
 * Writes a link found by a title or an alias with the slug instead, keeping what readers see: the text after "|",
 * or else the name as written and the heading. The pieces come from the text as written, so its escapes stay.
 */
export function writeWithSlug(written: string, slug: string, inTable: boolean): string {
  const inner = written.slice(2, -2);
  const bar = /\\?\|/.exec(inner);
  const name = bar ? inner.slice(0, bar.index) : inner;
  const text = bar ? inner.slice(bar.index + bar[0].length).trim() : '';
  const hash = /\\?#/.exec(name);
  const target = (hash ? name.slice(0, hash.index) : name).trim();
  const heading = hash ? name.slice(hash.index + hash[0].length).trim() : '';
  const shown = text !== '' ? text : heading !== '' ? `${target} › ${heading}` : target;
  return `[[${slug}${heading !== '' ? `#${heading}` : ''}${inTable ? '\\|' : '|'}${shown}]]`;
}

/** Writes a link with another slug, another heading or both, keeping the rest as written: spaces, text and escapes such as a table's "\\|". */
export function rewriteLink(written: string, change: { slug?: string; heading?: string }): string {
  const inner = written.slice(2, -2);
  const bar = /\\?\|/.exec(inner)?.index ?? inner.length;
  const name = inner.slice(0, bar);
  const hash = name.indexOf('#');
  const target = hash === -1 ? name : name.slice(0, hash);
  const heading = hash === -1 ? '' : `#${replaceTrimmed(name.slice(hash + 1), change.heading)}`;
  return `[[${replaceTrimmed(target, change.slug)}${heading}${inner.slice(bar)}]]`;
}

/** The part with its words replaced by the value, and the spaces around them kept. */
function replaceTrimmed(part: string, value: string | undefined): string {
  if (value === undefined) return part;
  return part.slice(0, part.length - part.trimStart().length) + value + part.slice(part.trimEnd().length);
}

/** Finds the note a link names: by slug first, then by title or alias in any case and spacing. */
export interface LinkIndex {
  bySlug: Map<string, NoteSummary>;
  byName: Map<string, NoteSummary[]>;
}

/** A title or alias as links compare it. */
export function nameKey(name: string): string {
  return name.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function linkIndex(notes: NoteSummary[]): LinkIndex {
  const bySlug = new Map<string, NoteSummary>();
  const byName = new Map<string, NoteSummary[]>();
  for (const note of notes) {
    if (!bySlug.has(note.slug)) bySlug.set(note.slug, note);
    for (const name of [note.frontmatter.title, ...note.frontmatter.aliases]) {
      const key = nameKey(name);
      if (key === '') continue;
      const named = byName.get(key) ?? [];
      if (!named.includes(note)) byName.set(key, [...named, note]);
    }
  }
  return { bySlug, byName };
}

type Resolved = { note: NoteSummary; by: 'slug' | 'title' | 'alias' } | { ambiguous: NoteSummary[] } | undefined;

export function resolveLink(target: string, index: LinkIndex): Resolved {
  const bySlug = index.bySlug.get(target);
  if (bySlug) return { note: bySlug, by: 'slug' };
  const named = index.byName.get(nameKey(target)) ?? [];
  if (named.length > 1) return { ambiguous: named };
  if (named.length === 0) return undefined;
  const note = named[0];
  return { note, by: nameKey(note.frontmatter.title) === nameKey(target) ? 'title' : 'alias' };
}

/**
 * What readers see of a link: its text after "|", or else the note's title for a link by slug and the name as
 * written for any other, followed by the heading after "›".
 */
export function linkText(link: WikiLink, note?: NoteSummary): string {
  if (link.text !== undefined) return link.text;
  const name = note !== undefined && link.target === note.slug ? titleOf(note) : link.target;
  return link.heading === undefined ? name : `${name} › ${link.heading}`;
}

/** The id of the heading a link names, which is also the #fragment of its URL. */
export function linkAnchor(link: WikiLink): string | undefined {
  return link.heading === undefined ? undefined : headingId(link.heading);
}

/** The notes with a link to the note, each once and without the note itself, in the order of byTitle. */
export function backlinks<T extends UncheckedNote>(note: NoteSummary, notes: T[]): T[] {
  const index = linkIndex(notes);
  const linksHere = (link: WikiLink) => {
    const resolved = resolveLink(link.target, index);
    return resolved !== undefined && 'note' in resolved && resolved.note.path === note.path;
  };
  return notes.filter((other) => other.path !== note.path && other.links.some(linksHere)).sort(byTitle);
}
