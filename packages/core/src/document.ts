import { z } from './zod.ts';
import { componentData, componentOf, type DocumentContext, type Registry, type SomeComponent } from './component.ts';
import { someNode } from './content.ts';
import type { Footnote } from './footnotes.ts';
import type { Heading } from './headings.ts';
import { linkAnchor, linkText, resolveLink, type LinkIndex, type WikiLink } from './links.ts';
import { INLINE, type KbNode } from './markdoc.ts';
import { titleOf, type Note } from './note.ts';

/** Text with its marks, as a document block holds it. */
export type Inline =
  | { type: 'text'; text: string }
  | { type: 'strong' | 'em' | 'strike'; children: Inline[] }
  | { type: 'code'; text: string }
  | { type: 'link'; href: string; children: Inline[] }
  /** A link to a note, and to one of its headings by id, which an exporter turns into a URL on the public website. */
  | { type: 'note-link'; slug: string; id?: string; children: Inline[] }
  /** A footnote at a reference to it, with its text; the references to one label share it, and an exporter numbers them. */
  | { type: 'footnote'; label: string; children: Inline[] }
  | { type: 'break' };

type Align = 'left' | 'center' | 'right' | null;

/** The place of a picture from the note's folder, by its vault path. */
export interface ImageFile {
  type: 'image';
  file: string;
  alt: string;
}

/**
 * The place of what only the app can make of a component's tag or fence: a picture that a browser draws, such as a
 * diagram, or what says why the component cannot be shown.
 */
export interface Drawing {
  type: 'drawing';
  node: KbNode;
}

/** A picture as an exporter gets it, whose bytes come beside the document under the name in `file`. */
export interface Image {
  type: 'image';
  file: string;
  alt: string;
  /** Its size on the page, counted in heights of the note's text, so that it stays as large beside text of any size. */
  width: number;
  height: number;
  /** Whether a component drew it, and it is not a picture from the note's folder. */
  drawn: boolean;
}

/**
 * A block of an exported document. Components give their content as these blocks through toDocument, and each
 * exporter turns the same blocks into its own file format, so neither side knows the other. P is the place of a picture
 * until fillPictures has put the pictures there, and Image after, which is all that an exporter gets.
 */
export type DocBlock<P = ImageFile | Drawing> =
  | P
  /** Level 2 to 6, the level readers see. */
  | { type: 'heading'; level: number; id: string; text: Inline[] }
  | { type: 'paragraph'; text: Inline[] }
  /** Each item is a list of blocks, since an item can hold paragraphs and lists of its own. */
  | { type: 'list'; ordered: boolean; items: DocBlock<P>[][] }
  | { type: 'table'; align: Align[]; head: Inline[][]; rows: Inline[][][] }
  | { type: 'code'; language?: string; text: string }
  | { type: 'quote'; blocks: DocBlock<P>[] }
  /** Content set apart from the text around it, such as a callout, in one of the tones a callout has. */
  | { type: 'box'; tone: 'note' | 'tip' | 'warning'; title?: Inline[]; blocks: DocBlock<P>[] }
  /** Questions to answer by choosing, under what readers call them, as a quiz. What answers them is in the document's `answers`, never here. */
  | { type: 'choices'; label: string; questions: Choice<P>[] }
  /** Cards to recall, under what readers call them, as flashcards, each with the text of its front and of its back. */
  | { type: 'cards'; label: string; cards: { front: Inline[]; back: Inline[] }[] }
  | { type: 'rule' };

/** One question of a `choices` block, with its number in the document. */
interface Choice<P> {
  number: number;
  /** Whether more than one option is right, and the reader is to choose every one that is. */
  several: boolean;
  prompt: DocBlock<P>[];
  options: DocBlock<P>[][];
}

/** A question as a component gives it to DocumentContext.choices, which takes what answers it apart. */
export interface AnsweredQuestion {
  prompt: DocBlock[];
  options: { correct: boolean; blocks: DocBlock[] }[];
  /** Why the right options are right; empty when the author says nothing. */
  explain: DocBlock[];
}

/** What answers the question of the same number. */
export interface Answer<P = ImageFile | Drawing> {
  number: number;
  /** Each right option, in the order the question lists them. */
  right: DocBlock<P>[][];
  explain: DocBlock<P>[];
}

/** A note as a document; an exporter reads a Doc<Image>, which has its pictures. */
export interface Doc<P = ImageFile | Drawing> {
  slug: string;
  title: string;
  summary: string;
  tags: string[];
  blocks: DocBlock<P>[];
  /** For the end of the document, in the order of their numbers; empty when there are none or they are left out. */
  answers: Answer<P>[];
}

/** What to leave out of a document; without any of these, it holds the whole note. */
export interface DocumentOptions {
  /** The ids of level 2 headings, each left out with everything under it. The text before the first one always stays. */
  omitSections?: string[];
  /**
   * The names of components, such as "quiz", left out wherever a note uses them, with their content and answers, and
   * with what that leaves empty: a heading with nothing under it, a list item, a quote or a box.
   */
  omitComponents?: string[];
  omitAnswers?: boolean;
}

const inline: z.ZodType<Inline> = z.lazy(() =>
  z.discriminatedUnion('type', [
    z.strictObject({ type: z.literal('text'), text: z.string() }),
    z.strictObject({ type: z.enum(['strong', 'em', 'strike']), children: z.array(inline) }),
    z.strictObject({ type: z.literal('code'), text: z.string() }),
    z.strictObject({ type: z.literal('link'), href: z.string(), children: z.array(inline) }),
    z.strictObject({ type: z.literal('note-link'), slug: z.string(), id: z.string().optional(), children: z.array(inline) }),
    z.strictObject({ type: z.literal('footnote'), label: z.string(), children: z.array(inline) }),
    z.strictObject({ type: z.literal('break') }),
  ]),
);

const docBlock: z.ZodType<DocBlock> = z.lazy(() =>
  z.discriminatedUnion('type', [
    z.strictObject({ type: z.literal('heading'), level: z.int().min(2).max(6), id: z.string(), text: z.array(inline) }),
    z.strictObject({ type: z.literal('paragraph'), text: z.array(inline) }),
    z.strictObject({ type: z.literal('list'), ordered: z.boolean(), items: z.array(z.array(docBlock)) }),
    z.strictObject({
      type: z.literal('table'),
      align: z.array(z.enum(['left', 'center', 'right']).nullable()),
      head: z.array(z.array(inline)),
      rows: z.array(z.array(z.array(inline))),
    }),
    z.strictObject({ type: z.literal('code'), language: z.string().optional(), text: z.string() }),
    z.strictObject({ type: z.literal('image'), file: z.string(), alt: z.string() }),
    z.strictObject({ type: z.literal('drawing'), node: z.custom<KbNode>((node) => typeof node === 'object' && node !== null) }),
    z.strictObject({ type: z.literal('quote'), blocks: z.array(docBlock) }),
    z.strictObject({ type: z.literal('box'), tone: z.enum(['note', 'tip', 'warning']), title: z.array(inline).optional(), blocks: z.array(docBlock) }),
    z.strictObject({
      type: z.literal('choices'),
      label: z.string(),
      questions: z.array(z.strictObject({
        number: z.int().positive(),
        several: z.boolean(),
        prompt: z.array(docBlock),
        options: z.array(z.array(docBlock)),
      })),
    }),
    z.strictObject({ type: z.literal('cards'), label: z.string(), cards: z.array(z.strictObject({ front: z.array(inline), back: z.array(inline) })) }),
    z.strictObject({ type: z.literal('rule') }),
  ]),
);

/**
 * Turns a note into the document exporters read. A component's tag or fence becomes what its toDocument returns,
 * checked against DocBlock so a mistake shows up at its component; one that its schemas reject becomes a `drawing`,
 * for the app to say why; any other tag becomes its content. A link to a
 * note that is not in `notes`, such as a draft left off the website, becomes its text. Each reference to a footnote
 * holds the footnote's text, wherever its definition is, and the definitions themselves add nothing, so the document
 * has only the footnotes of what it includes. Questions are numbered from 1 through the whole document, so that a
 * number alone leads from an answer to its question.
 */
export function buildDocument(note: Note, registry: Registry, notes: LinkIndex, options: DocumentOptions = {}): Doc {
  const { omitSections = [], omitComponents = [], omitAnswers = false } = options;
  const inlines = (nodes: KbNode[]) => inlineText(nodes, notes, note.footnotes, []);
  const answers: Answer[] = [];
  const isOmitted = (node: KbNode) => omitComponents.includes(componentOf(registry, node)?.name ?? '');
  /** Whether an omitted component left nothing of these nodes, whose blocks these are; what the author left empty stays. */
  const isEmptied = (nodes: KbNode[], blocks: DocBlock[]) => blocks.every(isHollow) && someNode(nodes, isOmitted);

  /** The blocks of nodes one after another, such as those of a body or a box, without the headings left with nothing under them. */
  function blocks(nodes: KbNode[]): DocBlock[] {
    const parts = inRuns(nodes).map((run) => {
      const [first] = run;
      return { run, level: first.type === 'heading' ? Number(first.attributes.level) : undefined, blocks: INLINE.has(first.type) ? paragraphs(run) : block(first) };
    });
    // From the last heading up, since a heading whose subheadings all go has nothing under it either.
    for (const [i, part] of [...parts.entries()].reverse()) {
      const { level } = part;
      if (level === undefined) continue;
      const end = parts.findIndex((next, j) => j > i && next.level !== undefined && next.level <= level);
      const under = parts.slice(i + 1, end === -1 ? undefined : end);
      if (isEmptied(under.flatMap((p) => p.run), under.flatMap((p) => p.blocks))) for (const p of [part, ...under]) p.blocks = [];
    }
    return parts.flatMap((part) => part.blocks);
  }

  function block(node: KbNode): DocBlock[] {
    if (isOmitted(node)) return [];
    const made = blocksOf(node);
    return isEmptied(node.children, made) ? [] : made;
  }

  function blocksOf(node: KbNode): DocBlock[] {
    const a = node.attributes;
    const definition = componentOf(registry, node);
    if (definition) return component(definition, node);
    switch (node.type) {
      case 'paragraph':
        return paragraphs(node.children);
      case 'heading':
        return [{ type: 'heading', level: Number(a.level), id: String(a.id), text: inlines(node.children) }];
      case 'list': {
        const items = node.children.flatMap(({ children }) => {
          const item = blocks(children);
          return isEmptied(children, item) ? [] : [item];
        });
        return [{ type: 'list', ordered: Boolean(a.ordered), items }];
      }
      case 'blockquote':
        return [{ type: 'quote', blocks: blocks(node.children) }];
      case 'hr':
        return [{ type: 'rule' }];
      case 'fence': {
        const code: DocBlock = { type: 'code', text: String(a.content ?? '').replace(/\n$/, '') };
        return typeof a.language === 'string' && a.language !== '' ? [{ ...code, language: a.language }] : [code];
      }
      case 'table':
        return [table(node)];
      case 'variable':
      case 'footnote':
        return [];
      default:
        return blocks(node.children);
    }
  }

  function component(definition: SomeComponent, node: KbNode): DocBlock[] {
    const drawing = (): Drawing => ({ type: 'drawing', node });
    let data;
    try {
      data = componentData(definition, node);
    } catch {
      return [drawing()];
    }
    const result = z.array(docBlock).safeParse(definition.toDocument(data, { blocks, inline: inlines, drawing, choices }));
    if (!result.success) {
      throw new Error(`toDocument of ${definition.name} returned blocks that are not DocBlocks:\n${z.prettifyError(result.error)}`);
    }
    return result.data;
  }

  function choices(label: string, questions: AnsweredQuestion[]): DocBlock {
    return {
      type: 'choices',
      label,
      questions: questions.map(({ prompt, options, explain }) => {
        const number = answers.length + 1;
        const right = options.filter((option) => option.correct).map((option) => option.blocks);
        answers.push({ number, right, explain });
        return { number, several: right.length > 1, prompt, options: options.map((option) => option.blocks) };
      }),
    };
  }

  /** The text of a paragraph, with each picture in it as a block of its own between the text around it. */
  function paragraphs(nodes: KbNode[]): DocBlock[] {
    const out: DocBlock[] = [];
    let run: KbNode[] = [];
    const flush = () => {
      const text = inlines(run);
      if (text.some((t) => t.type !== 'text' || t.text.trim() !== '')) out.push({ type: 'paragraph', text });
      run = [];
    };
    for (const node of nodes) {
      if (node.type !== 'image') {
        run.push(node);
        continue;
      }
      flush();
      const alt = String(node.attributes.alt ?? '');
      // A picture without a file is outside the note's folder, which kb check reports; readers get its alt text, as in the app.
      if (node.files?.src !== undefined) out.push({ type: 'image', file: node.files.src, alt });
      else if (alt !== '') out.push({ type: 'paragraph', text: [{ type: 'text', text: alt }] });
    }
    flush();
    return out;
  }

  function table(node: KbNode): DocBlock {
    const rows = (section: string) => node.children.filter((c) => c.type === section).flatMap((s) => s.children);
    const [headRow] = rows('thead');
    const cells = (row: KbNode) => row.children.map((cell) => inlines(cell.children));
    const align = (headRow?.children ?? []).map((cell) => {
      const value = cell.attributes.align;
      return value === 'left' || value === 'center' || value === 'right' ? value : null;
    });
    return { type: 'table', align, head: headRow ? cells(headRow) : [], rows: rows('tbody').map(cells) };
  }

  const { summary, tags } = note.frontmatter;
  const included = blocks(withoutSections(note.body.children, omitSections));
  return { slug: note.slug, title: titleOf(note), summary, tags, blocks: included, answers: omitAnswers ? [] : answers };
}

/** Nodes in order, those of text next to each other as one run, since a tight list item holds its text without a paragraph around it. */
function inRuns(nodes: KbNode[]): KbNode[][] {
  const runs: KbNode[][] = [];
  for (const node of nodes) {
    const last = runs.at(-1);
    if (last && INLINE.has(node.type) && INLINE.has(last[0].type)) last.push(node);
    else runs.push([node]);
  }
  return runs;
}

/** Whether a block shows nothing of its own: a line between others, or a list, quote or box with nothing in it. */
function isHollow(block: DocBlock): boolean {
  if (block.type === 'list') return block.items.every((item) => item.length === 0);
  return block.type === 'rule' || ((block.type === 'quote' || block.type === 'box') && block.blocks.length === 0);
}

/**
 * The document with the blocks `picture` gives in the place of each picture, wherever it is, so that reading the files
 * and drawing the rest is one walk; no blocks leave the picture out.
 */
export async function fillPictures(doc: Doc, picture: (place: ImageFile | Drawing) => Promise<DocBlock<Image>[]>): Promise<Doc<Image>> {
  const lists = (all: DocBlock[][]) => Promise.all(all.map(blocks));
  const blocks = async (list: DocBlock[]): Promise<DocBlock<Image>[]> => (await Promise.all(list.map(block))).flat();
  async function block(b: DocBlock): Promise<DocBlock<Image>[]> {
    switch (b.type) {
      case 'drawing':
      case 'image':
        return picture(b);
      case 'list':
        return [{ ...b, items: await lists(b.items) }];
      case 'quote':
      case 'box':
        return [{ ...b, blocks: await blocks(b.blocks) }];
      case 'choices':
        return [{ ...b, questions: await Promise.all(b.questions.map(async (q) => ({ ...q, prompt: await blocks(q.prompt), options: await lists(q.options) }))) }];
      default:
        return [b];
    }
  }
  const answers = doc.answers.map(async (a) => ({ ...a, right: await lists(a.right), explain: await blocks(a.explain) }));
  return { ...doc, blocks: await blocks(doc.blocks), answers: await Promise.all(answers) };
}

/** The headings whose sections a document can leave out through `omitSections`, in order. */
export function documentSections(note: Note): Heading[] {
  return note.body.children.filter(isSection).map((node) => note.headings.find((heading) => heading.id === node.attributes.id)!);
}

const isSection = (node: KbNode) => node.type === 'heading' && node.attributes.level === 2;

/** The nodes of a note body without the level 2 headings of these ids and what is under each. */
function withoutSections(nodes: KbNode[], ids: string[]): KbNode[] {
  let omitted = false;
  return nodes.filter((node) => {
    if (isSection(node)) omitted = ids.includes(String(node.attributes.id));
    return !omitted;
  });
}

/** `within` holds the labels of the footnotes the text is in, so footnotes that refer to each other end. */
function inlineText(nodes: KbNode[], notes: LinkIndex, footnotes: Footnote[], within: string[]): Inline[] {
  const inlines = (children: KbNode[]) => inlineText(children, notes, footnotes, within);
  return nodes.flatMap((node): Inline[] => {
    const a = node.attributes;
    switch (node.type) {
      case 'text':
        return [{ type: 'text', text: String(a.content ?? '') }];
      case 'softbreak':
        // What a browser shows for a line break inside a paragraph.
        return [{ type: 'text', text: ' ' }];
      case 'hardbreak':
        return [{ type: 'break' }];
      case 'strong':
      case 'em':
        return [{ type: node.type, children: inlines(node.children) }];
      case 's':
        return [{ type: 'strike', children: inlines(node.children) }];
      case 'code':
        return [{ type: 'code', text: String(a.content ?? '') }];
      case 'link':
        return [{ type: 'link', href: String(a.href ?? ''), children: inlines(node.children) }];
      case 'wikilink': {
        const link = a as unknown as WikiLink;
        const resolved = resolveLink(link.target, notes);
        if (resolved === undefined || 'ambiguous' in resolved) return [{ type: 'text', text: linkText(link) }];
        const id = linkAnchor(link);
        const children: Inline[] = [{ type: 'text', text: linkText(link, resolved.note) }];
        return [id === undefined ? { type: 'note-link', slug: resolved.note.slug, children } : { type: 'note-link', slug: resolved.note.slug, id, children }];
      }
      case 'footnote-ref': {
        const label = String(a.label);
        const footnote = footnotes.find((f) => f.label === label);
        // A reference without a definition, which kb check reports, shows as written, as in the app.
        if (footnote === undefined || within.includes(label)) return [{ type: 'text', text: `[^${label}]` }];
        return [{ type: 'footnote', label, children: inlineText(footnote.content, notes, footnotes, [...within, label]) }];
      }
      case 'image':
        return a.alt ? [{ type: 'text', text: String(a.alt) }] : [];
      case 'variable':
        return [];
      default:
        return inlines(node.children);
    }
  });
}
