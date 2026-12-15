import MiniSearch from 'minisearch';
import { linkIndex, linkText, resolveLink, type LinkIndex, type WikiLink } from './links.ts';
import type { KbNode } from './markdoc.ts';
import { titleOf, type NoteSummary } from './note.ts';

/** A note as the index reads it: its frontmatter and the body readers see. */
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
  body: string;
}

export type SearchIndex = MiniSearch<SearchDoc>;

const WORD_FIELDS = ['title:w', 'aliases:w', 'tags:w', 'summary:w', 'body:w'];
const BIGRAM_FIELDS = ['title:b', 'aliases:b', 'tags:b', 'summary:b', 'body:b'];
/** A note's names outweigh its tags and summary, which outweigh its body, and a bigram weighs half a whole word. */
const BOOST = { 'title:w': 8, 'aliases:w': 8, 'tags:w': 4, 'summary:w': 4, 'body:w': 1, 'title:b': 4, 'aliases:b': 4, 'tags:b': 2, 'summary:b': 2, 'body:b': 0.5 };
/** Bigrams match a little of nearly every Thai note, so a hit far below the best is noise, not an answer. */
const TAIL = 0.2;

/** One form for text that looks the same: NFC, sara am typed as nikhahit and sara aa, no zero-width characters, lower case. */
function normalize(text: string): string {
  return text.normalize('NFC').replace(/\u0E4D\u0E32/g, '\u0E33').replace(/[\u200B\uFEFF]/g, '').toLowerCase();
}

/** Made on first use, so that the app, which loads core on every page, makes none until it searches. */
let segmenter: Intl.Segmenter | undefined;
/**
 * A run of Thai, or a run of other letters and digits. Only Thai goes through Intl.Segmenter, because ICU splits
 * other text differently in each browser: Chromium splits "node.js" and "พ.ศ." at the dot, Node and WebKit do not.
 * Thai letters are \p{L} too, so the second branch stops where Thai starts.
 */
const THAI_OR_OTHER = /([\u0E01-\u0E4E]+)|(?:(?![\u0E01-\u0E4E])[\p{L}\p{N}])+/gu;

function words(text: string): string[] {
  const out: string[] = [];
  for (const [match, thai] of text.matchAll(THAI_OR_OTHER)) {
    if (thai === undefined) {
      out.push(match);
      continue;
    }
    segmenter ??= new Intl.Segmenter('th', { granularity: 'word' });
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

/** Indexes the notes by path, which is unique even when a slug is not. */
export function buildIndex(notes: SearchableNote[]): SearchIndex {
  const links = linkIndex(notes);
  const index = new MiniSearch<SearchDoc>({
    idField: 'path',
    fields: [...WORD_FIELDS, ...BIGRAM_FIELDS],
    storeFields: ['slug', 'title', 'summary'],
    extractField: (doc, field) => doc[field.split(':')[0] as keyof SearchDoc],
    tokenize: (text, field) => (field?.endsWith(':b') ? bigrams(normalize(text)) : words(normalize(text))),
  });
  index.addAll(notes.map((note) => ({
    path: note.path,
    slug: note.slug,
    title: titleOf(note),
    aliases: note.frontmatter.aliases.join('\n'),
    tags: note.frontmatter.tags.join('\n'),
    summary: note.frontmatter.summary,
    body: plainText(note.body, links),
  })));
  return index;
}

/** The notes that match any word of the query, best first. */
export function search(index: SearchIndex, query: string): SearchHit[] {
  const text = normalize(query);
  const results = index.search({
    combineWith: 'OR',
    queries: [
      {
        queries: [text],
        fields: WORD_FIELDS,
        tokenize: words,
        boost: BOOST,
        // The last word may be one the reader is still typing.
        prefix: (term, i, terms) => i === terms.length - 1 && term.length >= 2,
      },
      { queries: [text], fields: BIGRAM_FIELDS, tokenize: bigrams, boost: BOOST },
    ],
  });
  const best = results[0]?.score ?? 0;
  return results
    .filter((result) => result.score >= best * TAIL)
    .map((result) => ({ path: result.id, slug: result.slug, title: result.title, summary: result.summary }));
}

const INLINE = new Set(['text', 'code', 'strong', 'em', 's', 'link', 'wikilink', 'image', 'softbreak', 'hardbreak', 'footnote-ref', 'variable']);

/**
 * The text readers see in a body, footnotes and the content of tags included; sentences never sit in a tag's
 * attributes. Inline pieces join without a space, so a Thai word split by emphasis stays one word, and blocks end with
 * a line break.
 */
function plainText(node: KbNode, links: LinkIndex): string {
  const a = node.attributes;
  switch (node.type) {
    case 'text':
    case 'code':
      return String(a.content ?? '');
    case 'fence':
      return `${a.content ?? ''}\n`;
    case 'image':
      return String(a.alt ?? '');
    case 'softbreak':
    case 'hardbreak':
      return ' ';
    case 'wikilink': {
      const link = a as unknown as WikiLink;
      const resolved = resolveLink(link.target, links);
      return linkText(link, resolved !== undefined && 'note' in resolved ? resolved.note : undefined);
    }
  }
  const inner = node.children.map((child) => plainText(child, links)).join('');
  return INLINE.has(node.type) ? inner : `${inner}\n`;
}
