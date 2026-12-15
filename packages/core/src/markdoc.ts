import Markdoc from '@markdoc/markdoc';
import type { Node, ValidationError } from '@markdoc/markdoc';
import { footnoteIssues, footnoteTokenizer, takeLabels } from './footnotes.ts';
import { error, seeGuide, type Issue } from './issue.ts';
import { sharedLineIssues } from './layout.ts';
import { linkSyntaxIssues, splitWikiLinks } from './links.ts';

/** 1-based line numbers, both ends included. */
export interface Range {
  start: number;
  end: number;
}

/** A node of a note body; the rest of the system never sees Markdoc's own AST. */
export interface KbNode {
  type: string;
  name?: string;
  attributes: Record<string, unknown>;
  children: KbNode[];
  loc: Range;
  /** The lines of the opening tag, for a tag on lines of its own; a tag inside a paragraph has none. */
  open?: Range;
  /**
   * The vault path of each attribute that names a file in the note's folder, such as an image's src, once core has
   * found that the path stays inside the folder; kb check reports any other.
   */
  files?: Record<string, string>;
  /** The libraries in vendor/ that a tag asks for, in the order it names them, which each document it runs loads. */
  libraries?: string[];
}

/** The node types that sit inside a line of text, in a paragraph, a heading or a cell; every other one is a block. */
export const INLINE = new Set(['text', 'softbreak', 'hardbreak', 'strong', 'em', 's', 'code', 'link', 'wikilink', 'footnote-ref', 'image', 'variable']);

const tokenizer = footnoteTokenizer();

/** Parses the whole note text, frontmatter included, so line numbers match the file. */
export function parseBody(path: string, text: string): { body: KbNode; issues: Issue[] } {
  const tokens = tokenizer.tokenize(text);
  // Markdoc reads {% %} inside code fences as tags by default, which would break code samples
  // such as Liquid or Jinja templates; without children a fence keeps only its raw content.
  for (const token of tokens) if (token.type === 'fence') delete token.children;
  const ast = Markdoc.parse(tokens);
  const lines = text.split('\n');

  const { issues, shared } = sharedLineIssues(path, lines, ast);
  for (const node of [ast, ...ast.walk()]) {
    for (const e of node.errors) {
      // A tag on a line with other text leaves Markdoc unable to pair it, which the layout error already says.
      const pairing = e.id === 'missing-closing' || e.id === 'missing-opening';
      if (pairing && (node.type === 'tag' ? shared.has(node.tag ?? '') : shared.size > 0)) continue;
      issues.push(syntaxIssue(path, lines, node, e));
    }
  }
  const [body] = convert(ast, { start: 1, end: lines.length });
  takeLabels(body);
  splitWikiLinks(body);
  issues.push(...linkSyntaxIssues(path, lines, body), ...footnoteIssues(path, lines, body));
  return { body, issues };
}

function convert(node: Node, parent: Range): KbNode[] {
  // "inline" only groups the inline children of a block; "error" nodes are reported as issues.
  if (node.type === 'inline') return node.children.flatMap((child) => convert(child, parent));
  if (node.type === 'error') return [];
  // A tag Markdoc could not pair is reported as a syntax error and leaves the tree, so no other rule takes it for a
  // tag: a closing tag without an opening has nothing in it, and an opening without a closing gives way to its content.
  if (node.type === 'tag' && node.errors.length > 0) return node.children.flatMap((child) => convert(child, parent));
  const loc = range(node, parent);
  const content = node.attributes.content;
  if (node.type === 'text' && isMarkdocValue(content)) {
    return [{ type: 'variable', attributes: { value: plain(content) }, children: [], loc }];
  }
  const kb: KbNode = {
    type: node.type,
    attributes: plain(node.attributes) as Record<string, unknown>,
    children: node.children.flatMap((child) => convert(child, loc)),
    loc,
  };
  if (node.tag !== undefined) kb.name = node.tag;
  // The opening tag ends where its second line number says, as an exclusive 0-based line, which is its last 1-based line.
  if (node.type === 'tag' && !node.inline && node.lines.length >= 2) kb.open = { start: loc.start, end: node.lines[1] };
  return [kb];
}

// Markdoc lines are 0-based with an exclusive end; a tag has [openStart, openEnd, closeStart, closeEnd].
function range(node: Node, parent: Range): Range {
  if (node.lines.length === 0) return parent;
  const start = node.lines[0] + 1;
  return { start, end: Math.max(start, node.lines[node.lines.length - 1]) };
}

interface MarkdocValue {
  $$mdtype: string;
  path?: (string | number)[];
  name?: string;
}

function isMarkdocValue(value: unknown): value is MarkdocValue {
  return typeof value === 'object' && value !== null && '$$mdtype' in value;
}

// Variables and functions become plain data, so components never handle Markdoc classes.
function plain(value: unknown): unknown {
  if (isMarkdocValue(value)) {
    return value.$$mdtype === 'Variable' ? { variable: (value.path ?? []).join('.') } : { function: value.name };
  }
  if (Array.isArray(value)) return value.map(plain);
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, plain(v)]));
  }
  return value;
}

function syntaxIssue(path: string, lines: string[], node: Node, e: ValidationError): Issue {
  const line = (node.lines[0] ?? 0) + 1;
  const col = Math.max(0, lines[line - 1]?.indexOf('{%') ?? 0) + 1;
  const report = (message: string) => error(path, line, col, `syntax/${e.id}`, message, seeGuide('components'));
  if (node.type === 'tag' && e.id === 'missing-closing') return report(`{% ${node.tag} %} has no closing {% /${node.tag} %}.`);
  if (node.type === 'tag' && e.id === 'missing-opening') return report(`{% /${node.tag} %} has no matching opening tag.`);
  if (e.id === 'parse-error') return report(`Invalid tag: ${e.message}`);
  return report(`Markdoc could not parse the tags on this line: ${e.message}.`);
}
