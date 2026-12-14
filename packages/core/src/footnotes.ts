import Markdoc, { type Token } from '@markdoc/markdoc';
import { error, seeGuide, type Issue } from './issue.ts';
import type { KbNode } from './markdoc.ts';
import { codeSpans, escapeRegExp, type Position } from './position.ts';

/** A footnote readers see, numbered by its first reference, which is its place in a note's footnotes. */
export interface Footnote {
  label: string;
  /** Its text: the inline nodes of its definition. */
  content: KbNode[];
  /** The references to it, in the order they are written. */
  refs: KbNode[];
}

/** The parts of markdown-it the footnote rules use, which Markdoc bundles without its types. */
interface State {
  src: string;
  push(type: string, tag: string, nesting: -1 | 0 | 1): Token;
  Token: new (type: string, tag: string, nesting: -1 | 0 | 1) => Token;
}
interface BlockState extends State {
  bMarks: number[];
  tShift: number[];
  eMarks: number[];
  line: number;
}
interface InlineState extends State {
  pos: number;
}
interface Ruler<Rule> {
  before(name: string, ruleName: string, rule: Rule, options?: { alt: string[] }): void;
}
interface MarkdownIt {
  block: { ruler: Ruler<(state: BlockState, line: number, endLine: number, silent: boolean) => boolean> };
  inline: { ruler: Ruler<(state: InlineState, silent: boolean) => boolean> };
}

const DEFINITION = /^\[\^([^\s[\]]+)\]:/;
const REFERENCE = /\[\^([^\s[\]]+)\]/y;

/**
 * Markdoc's tokenizer with GFM footnotes, which Markdoc has no syntax for: a reference [^label] in text, and a
 * definition "[^label]: text" that takes its line. The definition comes before link reference definitions, so
 * "[^a]: z" is a footnote and not a link from [^a] to z, and it ends a paragraph, so a line under a definition
 * does not run into it.
 */
export function footnoteTokenizer(): InstanceType<typeof Markdoc.Tokenizer> {
  const tokenizer = new Markdoc.Tokenizer();
  // Markdoc's markdown-it is private in its types, and the only way to add syntax to it.
  const md = (tokenizer as unknown as { parser: MarkdownIt }).parser;
  md.block.ruler.before('reference', 'footnote_definition', definition, { alt: ['paragraph', 'reference'] });
  md.inline.ruler.before('link', 'footnote_reference', reference);
  return tokenizer;
}

function definition(state: BlockState, line: number, _endLine: number, silent: boolean): boolean {
  const start = state.bMarks[line] + state.tShift[line];
  const end = state.eMarks[line];
  const match = DEFINITION.exec(state.src.slice(start, end));
  if (match === null) return false;
  if (silent) return true;
  const open = state.push('footnote_open', '', 1);
  open.map = [line, line + 1];
  open.children = [labelToken(state, match[1])];
  const text = state.push('inline', '', 0);
  text.content = state.src.slice(start + match[0].length, end).trim();
  text.map = [line, line + 1];
  text.children = [];
  state.push('footnote_close', '', -1);
  state.line = line + 1;
  return true;
}

function reference(state: InlineState, silent: boolean): boolean {
  REFERENCE.lastIndex = state.pos;
  const match = REFERENCE.exec(state.src);
  if (match === null) return false;
  if (!silent) state.push('footnote-ref', '', 0).children = [labelToken(state, match[1])];
  state.pos += match[0].length;
  return true;
}

/** Markdoc keeps no attributes of a node type it does not know, so a footnote token carries its label as a text child. */
function labelToken(state: State, label: string): Token {
  const token = new state.Token('text', '', 0);
  token.content = label;
  return token;
}

/** Moves the label each footnote node carries as its first child to its `label` attribute. */
export function takeLabels(node: KbNode): void {
  if (node.type === 'footnote' || node.type === 'footnote-ref') {
    const [label, ...rest] = node.children;
    node.attributes = { label: String(label?.attributes.content ?? '') };
    node.children = rest;
  }
  node.children.forEach(takeLabels);
}

const labelOf = (node: KbNode) => String(node.attributes.label);

/** The definitions and references in a body, in the order they are written. */
function footnoteNodes(body: KbNode): { definitions: KbNode[]; refs: KbNode[] } {
  const definitions: KbNode[] = [];
  const refs: KbNode[] = [];
  const visit = (node: KbNode) => {
    if (node.type === 'footnote') definitions.push(node);
    if (node.type === 'footnote-ref') refs.push(node);
    node.children.forEach(visit);
  };
  visit(body);
  return { definitions, refs };
}

/** The footnotes readers see: each label with a definition and a reference, by its first definition, in the order of their numbers. */
export function footnotesOf(body: KbNode): Footnote[] {
  const { definitions, refs } = footnoteNodes(body);
  const footnotes = new Map<string, Footnote>();
  for (const ref of refs) {
    const label = labelOf(ref);
    const known = footnotes.get(label);
    if (known !== undefined) {
      known.refs.push(ref);
      continue;
    }
    const definition = definitions.find((d) => labelOf(d) === label);
    if (definition !== undefined) footnotes.set(label, { label, content: definition.children, refs: [ref] });
  }
  return [...footnotes.values()];
}

/** Reports a reference without a definition, a definition without a reference, and a label defined twice. */
export function footnoteIssues(path: string, lines: string[], body: KbNode): Issue[] {
  const { definitions, refs } = footnoteNodes(body);
  const issues: Issue[] = [];
  const report = (at: Position, rule: string, message: string) => issues.push(error(path, at.line, at.col, rule, message, seeGuide('footnotes')));

  const defined = new Map<string, KbNode>();
  for (const node of definitions) {
    const label = labelOf(node);
    const first = defined.get(label);
    if (first === undefined) {
      defined.set(label, node);
      continue;
    }
    report(definitionAt(lines, node), 'footnote/duplicate-label',
      `[^${label}] is defined on line ${first.loc.start} too, and readers see only that one. Give one of them another label, and use it in its references.`);
  }
  const found = new Set<string>();
  for (const node of refs) {
    const label = labelOf(node);
    if (defined.has(label)) continue;
    report(referenceAt(lines, node, found), 'footnote/missing-definition',
      `[^${label}] has no definition, so readers see it as written. Add a line "[^${label}]: text" at the end of the note.`);
  }
  const referenced = new Set(refs.map(labelOf));
  for (const [label, node] of defined) {
    if (referenced.has(label)) continue;
    report(definitionAt(lines, node), 'footnote/unused',
      `Nothing refers to the footnote [^${label}], so readers never see it. Write [^${label}] where it belongs in the text, or remove the line.`);
  }
  return issues;
}

/** Where the definition starts on its line, after any container such as "> ". */
function definitionAt(lines: string[], node: KbNode): Position {
  const at = (lines[node.loc.start - 1] ?? '').indexOf(`[^${labelOf(node)}]:`);
  return { line: node.loc.start, col: Math.max(0, at) + 1 };
}

/** Where a reference is written in the lines of its node, outside code spans and escapes; `found` holds those already given. */
function referenceAt(lines: string[], node: KbNode, found: Set<string>): Position {
  const pattern = new RegExp(`(?<!\\\\)${escapeRegExp(`[^${labelOf(node)}]`)}`, 'g');
  for (let line = node.loc.start; line <= node.loc.end; line++) {
    const text = lines[line - 1] ?? '';
    const spans = codeSpans(text);
    for (const match of text.matchAll(pattern)) {
      const key = `${line}:${match.index}`;
      if (found.has(key) || spans.some(([start, end]) => match.index >= start && match.index < end)) continue;
      found.add(key);
      return { line, col: match.index + 1 };
    }
  }
  return { line: node.loc.start, col: 1 };
}
