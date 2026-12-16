/**
 * Search, which core's main module leaves out so that the app, which loads that module on every page, loads
 * MiniSearch only when the reader searches: the app imports this module on its own, as @kb/core/search.
 */
import MiniSearch, { type Options } from 'minisearch';
import { componentOf, type Registry, type SomeTag } from './component.ts';
import { linkIndex, linkText, resolveLink, type LinkIndex, type WikiLink } from './links.ts';
import { INLINE, type KbNode } from './markdoc.ts';
import { titleOf, type NoteSummary } from './note.ts';

/** A note as the index reads it: its frontmatter and its body. */
export type SearchableNote = NoteSummary & { body: KbNode };

/** A note that a search finds. */
export interface SearchHit {
  path: string;
  slug: string;
  /** The note's name as readers see it (titleOf). */
  title: string;
  summary: string;
}

/** What one note gives the index: each source of text, read into two fields, whole words (":w") and Thai bigrams (":b"). */
interface SearchDoc {
  path: string;
  slug: string;
  title: string;
  aliases: string;
  tags: string;
  summary: string;
  /** The text in the body that readers see, which excerpt shows (see bodyText). */
  seen: string;
  /** The text in the body that search finds but readers do not see as written, which excerpt never shows. */
  unseen: string;
}

export type SearchIndex = MiniSearch<SearchDoc>;

const WORD_FIELDS = ['title:w', 'aliases:w', 'tags:w', 'summary:w', 'seen:w', 'unseen:w'];
const BIGRAM_FIELDS = ['title:b', 'aliases:b', 'tags:b', 'summary:b', 'seen:b', 'unseen:b'];
/**
 * A note's names outweigh its tags and summary, which outweigh the text in its body, seen or unseen, and a bigram
 * weighs half a whole word.
 */
const BOOST = {
  'title:w': 8, 'aliases:w': 8, 'tags:w': 4, 'summary:w': 4, 'seen:w': 1, 'unseen:w': 1,
  'title:b': 4, 'aliases:b': 4, 'tags:b': 2, 'summary:b': 2, 'seen:b': 0.5, 'unseen:b': 0.5,
};
/**
 * Bigrams match a little of nearly every Thai note, so a hit far below the best is noise, not an answer, unless the
 * note is tagged with the query (see search).
 */
const TAIL = 0.2;

/** Text as it looks: NFC, sara am typed as nikhahit and sara aa made one sara am, and no zero-width characters. */
function canonical(text: string): string {
  return text.normalize('NFC').replace(/\u0E4D\u0E32/g, '\u0E33').replace(/[\u200B\uFEFF]/g, '');
}

/** One form for text that looks the same, in any case. */
function normalize(text: string): string {
  return canonical(text).toLowerCase();
}

const segmenter = new Intl.Segmenter('th', { granularity: 'word' });
/** The Thai block up to the digits: letters, vowels, tone marks and the signs ฯ, ๆ and ฿. */
const THAI = '\u0E01-\u0E4E';
const THAI_CHAR = new RegExp(`[${THAI}]`);
/** A letter or digit that words() puts in the same word as its neighbour: any but Thai, which it splits apart. */
const WORD_CHAR = new RegExp(`(?![${THAI}])[\\p{L}\\p{N}]`, 'u');
/**
 * A run of Thai, or a run of other letters and digits. Only Thai goes through Intl.Segmenter, because ICU splits
 * other text differently in each browser: Chromium splits "node.js" and "พ.ศ." at the dot, Node and WebKit do not.
 * Thai letters are \p{L} too, so the second branch stops where Thai starts.
 */
const THAI_OR_OTHER = new RegExp(`([${THAI}]+)|(?:${WORD_CHAR.source})+`, 'gu');

function words(text: string): string[] {
  const out: string[] = [];
  for (const [match, thai] of text.matchAll(THAI_OR_OTHER)) {
    if (thai === undefined) {
      out.push(match);
      continue;
    }
    for (const { segment, isWordLike } of segmenter.segment(thai)) if (isWordLike) out.push(segment);
  }
  return out;
}

/** Thai letters, vowels and tone marks; ฯ, ๆ and ฿ end a run as punctuation does. */
const THAI_RUN = /[\u0E01-\u0E2E\u0E30-\u0E3A\u0E40-\u0E45\u0E47-\u0E4E]+/g;

/**
 * Each pair of neighbouring characters in a run of Thai, which needs no word breaking, so a Thai query still finds
 * a note when a browser breaks its words differently from Node, where the index was built.
 */
function bigrams(text: string): string[] {
  const out: string[] = [];
  for (const [run] of text.matchAll(THAI_RUN)) {
    for (let i = 0; i + 1 < run.length; i++) out.push(run.slice(i, i + 2));
  }
  return out;
}

/** Notes are indexed by path, which is unique even when a slug is not. */
const OPTIONS: Options<SearchDoc> = {
  idField: 'path',
  fields: [...WORD_FIELDS, ...BIGRAM_FIELDS],
  // The text readers see goes with the index, so the app can show where a hit's words are without loading the note.
  storeFields: ['slug', 'title', 'tags', 'summary', 'seen'],
  extractField: (doc, field) => doc[field.split(':')[0] as keyof SearchDoc],
  tokenize: (text, field) => (field?.endsWith(':b') ? bigrams(normalize(text)) : words(normalize(text))),
};

/**
 * The index of the notes, which JSON.stringify writes as the text loadIndex reads. The registry says which code
 * fences are components, whose source the index keeps apart from the text readers see, which tags read only the
 * parts of their content that their component's searchText gives, and which of their attributes readers see as
 * text (see bodyText).
 */
export function buildIndex(notes: SearchableNote[], registry: Registry): SearchIndex {
  const links = linkIndex(notes);
  const index = new MiniSearch<SearchDoc>(OPTIONS);
  index.addAll(notes.map((note) => ({
    path: note.path,
    slug: note.slug,
    title: titleOf(note),
    aliases: note.frontmatter.aliases.join('\n'),
    tags: note.frontmatter.tags.join('\n'),
    summary: note.frontmatter.summary,
    ...bodyText(note.body, links, registry),
  })));
  return index;
}

/** An index that buildIndex made, from its JSON text. */
export function loadIndex(json: string): SearchIndex {
  return MiniSearch.loadJSON(json, OPTIONS);
}

/** The last word of a query from two characters on, which may be one the reader is still typing. */
function typing(term: string, i: number, terms: string[]): boolean {
  return i === terms.length - 1 && term.length >= 2;
}

/**
 * The notes that match any word of the query, best first. A tag links to the search for it, which lists every note
 * with that tag, so a note tagged with the whole query stays however low it scores: a tag that many notes share
 * weighs next to nothing, and one note with the word in its title would leave the rest under the tail.
 */
export function search(index: SearchIndex, query: string): SearchHit[] {
  const text = normalize(query);
  const tagged = (tags: string) => tags.split('\n').some((tag) => normalize(tag) === text.trim());
  const results = index.search({
    combineWith: 'OR',
    queries: [
      {
        queries: [text],
        fields: WORD_FIELDS,
        tokenize: words,
        boost: BOOST,
        prefix: typing,
      },
      { queries: [text], fields: BIGRAM_FIELDS, tokenize: bigrams, boost: BOOST },
    ],
  });
  const best = results[0]?.score ?? 0;
  return results
    .filter((result) => result.score >= best * TAIL || tagged(result.tags))
    .map((result) => ({ path: result.id, slug: result.slug, title: result.title, summary: result.summary }));
}

/** A piece of text that shows as it is, or marked as a word of the query. */
export interface TextPiece {
  text: string;
  match: boolean;
}

/** The text in pieces, with each word of the query marked where the text has it (see matches), as the text looks. */
export function highlight(text: string, query: string): TextPiece[] {
  const shown = canonical(text);
  return pieces(shown, matches(shown, query));
}

/** Characters of an excerpt before the first word of the query, so the reader sees what leads up to it. */
const LEAD = 30;
/** About a line of the result list on a wide screen, and a few on a phone. */
const EXCERPT = 140;

/**
 * The part of the text a hit's readers see where the query's words first appear, or its start when only its
 * names, its summary or its unseen text match, marked as highlight marks it, with "…" where the text goes on.
 */
export function excerpt(index: SearchIndex, path: string, query: string): TextPiece[] {
  const seen = canonical(String(index.getStoredFields(path)?.seen ?? '')).replace(/\s+/g, ' ').trim();
  // Cuts fall where a word starts, which in Thai only the segmenter knows, as Thai has no spaces between words.
  const segments = segmenter.segment(seen);
  const first = matches(seen, query)[0]?.[0] ?? 0;
  const start = first > LEAD ? segments.containing(first - LEAD)!.index : 0;
  const cut = start + EXCERPT < seen.length ? segments.containing(start + EXCERPT)!.index : seen.length;
  // One word longer than an excerpt, such as a long URL, is cut where it must be.
  const end = cut > start ? cut : start + EXCERPT;
  const part = seen.slice(start, end).trim();
  return [
    ...(start > 0 ? [{ text: '…', match: false }] : []),
    ...pieces(part, matches(part, query)),
    ...(end < seen.length ? [{ text: '…', match: false }] : []),
  ];
}

/**
 * Where the text has each word of the query, as sorted ranges that do not overlap. A Thai word matches anywhere,
 * since Thai has no spaces, but only from two characters, as one is in nearly every word; another word matches only
 * as a whole word, and the last one also as the start of one, since search finds it while it is being typed, and
 * then the whole word is marked, as that is the word search found.
 */
function matches(shown: string, query: string): [number, number][] {
  // Lower case can be longer than the text, as for İ, so each of its code units keeps where in the text it came from.
  let lower = '';
  const from: number[] = [];
  for (let i = 0; i < shown.length;) {
    const char = String.fromCodePoint(shown.codePointAt(i)!);
    const low = char.toLowerCase();
    lower += low;
    for (let k = 0; k < low.length; k++) from.push(i);
    i += char.length;
  }
  from.push(shown.length);

  const terms = words(normalize(query));
  const found: [number, number][] = [];
  terms.forEach((term, i) => {
    const thai = THAI_CHAR.test(term);
    if (thai && term.length < 2) return;
    const prefix = typing(term, i, terms);
    for (let at = lower.indexOf(term); at !== -1; at = lower.indexOf(term, at + 1)) {
      if (thai) {
        found.push([from[at], from[at + term.length]]);
        continue;
      }
      let end = at + term.length;
      if (WORD_CHAR.test(lower[at - 1] ?? '')) continue;
      if (prefix) while (WORD_CHAR.test(lower[end] ?? '')) end++;
      if (!WORD_CHAR.test(lower[end] ?? '')) found.push([from[at], from[end]]);
    }
  });
  found.sort((a, b) => a[0] - b[0]);
  const ranges: [number, number][] = [];
  for (const [start, end] of found) {
    const last = ranges.at(-1);
    if (last !== undefined && start <= last[1]) last[1] = Math.max(last[1], end);
    else ranges.push([start, end]);
  }
  return ranges;
}

/** The text cut at the ranges, each range a marked piece. */
function pieces(text: string, ranges: [number, number][]): TextPiece[] {
  const out: TextPiece[] = [];
  let at = 0;
  for (const [start, end] of ranges) {
    if (start > at) out.push({ text: text.slice(at, start), match: false });
    out.push({ text: text.slice(start, end), match: true });
    at = end;
  }
  if (at < text.length) out.push({ text: text.slice(at), match: false });
  return out;
}

/**
 * The text in a body, apart as readers see it or not. `seen` holds text, footnotes and the content of tags, headed
 * by the attributes whose text readers see, such as a callout's title, which a component's `searchAttributes` names.
 * A component's `searchText` gives the parts of its content that count, such as a quiz's questions and options
 * without the marks of the right ones. Inline pieces join without a space, so a Thai word split by emphasis stays
 * one word, and blocks end with a line break. Text that readers do not see as written goes apart, in `unseen`:
 * search finds its words, but an excerpt never shows it. That is the source of a component written as a code fence,
 * such as a diagram, as readers see its labels in what it draws, but not its syntax, and the alt text of a picture,
 * which shows only to a screen reader or in place of a picture that does not load.
 */
function bodyText(body: KbNode, links: LinkIndex, registry: Registry): { seen: string; unseen: string } {
  const unseen: string[] = [];
  // A tag whose content does not fit its schemas, which kb check reports, is read as written. Only the content
  // decides, so an attribute kb check reports never lets an answer through.
  const searchParts = (component: SomeTag | undefined, node: KbNode): KbNode[][] | undefined => {
    if (component?.searchText === undefined) return undefined;
    if (component.children === undefined) return component.searchText(node.children);
    const content = component.children.schema.safeParse(component.children.extract(node));
    return content.success ? component.searchText(content.data) : undefined;
  };
  const read = (node: KbNode): string => {
    const a = node.attributes;
    switch (node.type) {
      case 'text':
      case 'code':
        return String(a.content ?? '');
      case 'fence':
        if (componentOf(registry, node) === undefined) return `${a.content ?? ''}\n`;
        unseen.push(String(a.content ?? ''));
        return '';
      case 'image':
        unseen.push(String(a.alt ?? ''));
        return '';
      case 'tag': {
        const component = node.name === undefined ? undefined : registry.tags.get(node.name);
        // Read as written, as is the content of a tag kb check reports; a value that is not text, such as a
        // variable, gives none.
        const headings = (component?.searchAttributes ?? []).map((name) => a[name]).filter((value) => typeof value === 'string');
        // A part may be inline text, such as an option of a list, so each ends its own line.
        const blocks = searchParts(component, node)?.map((part) => part.map(read).join('')) ?? [node.children.map(read).join('')];
        return [...headings, ...blocks].map((block) => `${block}\n`).join('');
      }
      case 'softbreak':
      case 'hardbreak':
        return ' ';
      case 'wikilink': {
        const link = a as unknown as WikiLink;
        const resolved = resolveLink(link.target, links);
        return linkText(link, resolved !== undefined && 'note' in resolved ? resolved.note : undefined);
      }
    }
    const inner = node.children.map(read).join('');
    return INLINE.has(node.type) ? inner : `${inner}\n`;
  };
  return { seen: read(body), unseen: unseen.join('\n') };
}
