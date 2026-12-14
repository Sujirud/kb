import type { Node } from '@markdoc/markdoc';
import { error, fixWithFmt, seeGuide, type Issue } from './issue.ts';
import type { KbNode, Range } from './markdoc.ts';
import { escapeRegExp, locate } from './position.ts';

/**
 * Reports each tag that shares its line with other text, from Markdoc's own AST, the only place that says a tag was
 * read inside a paragraph. Also gives the names of all tags read there: Markdoc then cannot pair them, and its pairing
 * errors would only repeat this one in a confusing way.
 */
export function sharedLineIssues(path: string, lines: string[], ast: Node): { issues: Issue[]; shared: Set<string> } {
  const issues: Issue[] = [];
  const shared = new Set<string>();
  const found = new Set<string>();
  for (const node of ast.walk()) {
    if (node.type !== 'tag' || node.tag === undefined || !node.inline) continue;
    shared.add(node.tag);
    // An inline tag knows only the lines of its paragraph, so its own line is found in the text.
    const closing = node.errors.some((e) => e.id === 'missing-opening');
    const written = closing ? `{% /${node.tag} %}` : `{% ${node.tag} %}`;
    const pattern = new RegExp(`\\{%\\s*${closing ? '/\\s*' : ''}${escapeRegExp(node.tag)}(?![\\w-])`);
    // Markdoc lines are 0-based with the end excluded, which are the 1-based lines from start + 1 to end.
    const [start, end] = [node.lines[0] + 1, Math.max(node.lines[0] + 1, node.lines.at(-1) ?? 0)];
    const at = locate(lines, start, end, pattern, found) ?? { line: start, col: 1 };
    // A tag alone on its line got into the paragraph by its indentation, which indentIssues reports and fmt fixes.
    if (LONE_TAG.test(unquoted(lines[at.line - 1] ?? '').trim())) continue;
    const message = `${written} shares its line with other text, but every tag goes on a line of its own.`;
    issues.push(error(path, at.line, at.col, 'tag/shared-line', message, seeGuide('components')));
  }
  return { issues, shared };
}

/** A line that holds one tag and nothing else, with the tag's name and whether it closes. */
const LONE_TAG = /^\{%\s*(\/?)\s*([A-Za-z][\w-]*)(?:(?!%\}).)*%\}$/;

/** At most one error for a block tag's own lines and one for its content, at the first line that is indented. */
export function indentIssues(path: string, text: string, body: KbNode): Issue[] {
  return measure(body, text.split('\n')).wrong.map((w) => {
    const expected = w.expected === 0 ? 'not indented' : `indented ${spaces(w.expected)}, like the text of the list item`;
    const message = w.content
      ? `The content of ${w.written} is indented ${spaces(w.indent)}; content inside a tag here is ${expected}.`
      : `${w.written} is indented ${spaces(w.indent)}; tags here are ${expected}, even inside other tags.`;
    return error(path, w.line, w.col, 'tag/indented', message, fixWithFmt(path));
  });
}

/** The lines with every tag and its content indented as `indentIssues` expects; no line is added or taken away. */
export function fixIndentation(lines: string[], body: KbNode): string[] {
  const { lead, quoted } = measure(body, lines);
  return lines.map((line, index) => dedent(line, lead.get(index + 1) ?? 0, quoted.get(index + 1) ?? 0));
}

interface Wrong {
  line: number;
  col: number;
  /** The tag as written, such as {% step %} or {% /step %}. */
  written: string;
  content: boolean;
  indent: number;
  expected: number;
}

/**
 * Where each tag and its content should start. A tag never adds indentation: its own lines and the first line of each
 * block in it start where the text of the container starts, which is column 0, or the column of a list item's text.
 * Each line moves left by a number of columns, a block moving as a whole so lists and code in it keep their shape;
 * a line is wrong when it moves by a different amount than the block around it. Inside a blockquote, indentation
 * counts after the ">" markers, so a line can move twice: with the block the quote is in (`lead`, the whitespace
 * before ">"), and inside the quote (`quoted`, the whitespace after it).
 */
function measure(body: KbNode, lines: string[]): { lead: Map<number, number>; quoted: Map<number, number>; wrong: Wrong[] } {
  const lead = new Map<number, number>();
  const quoted = new Map<number, number>();
  const wrong: Wrong[] = [];
  const text = (line: number) => lines[line - 1] ?? '';
  const indent = (line: number, inQuote: boolean) => (inQuote ? indentOf(text(line)) : width(/^[ \t]*/.exec(text(line))?.[0] ?? ''));
  const col = (line: number, inQuote: boolean) => {
    const value = text(line);
    return (inQuote ? value.length - unquoted(value).trimStart().length : Math.max(0, value.search(/\S/))) + 1;
  };
  const shift = (from: number, to: number, by: number, inQuote: boolean) => {
    for (let line = from; line <= to; line++) (inQuote ? quoted : lead).set(line, by);
  };

  // `base` is where text starts once fixed, and `outer` how far the block around the node moves.
  const visit = (node: KbNode, base: number, outer: number, inQuote: boolean): void => {
    if (node.type === 'tag') {
      // A tag without `open` sits inside a paragraph, which moves as a whole.
      if (node.open !== undefined) visitTag(node, node.open, base, outer, inQuote, undefined);
      return;
    }
    if (node.type === 'item') {
      const itemBase = itemIndent(inQuote ? unquoted(text(node.loc.start)) : text(node.loc.start)) - outer;
      // A tag right after the list marker shares the marker's line, which only the list may move.
      for (const child of node.children) {
        if (child.type === 'tag' && child.open !== undefined) visitTag(child, child.open, itemBase, outer, inQuote, node.loc.start);
        else visit(child, itemBase, outer, inQuote);
      }
      return;
    }
    // Markdown reads any line indented 4 spaces past the text as part of the paragraph above it, a tag alone on its
    // line too. Such a tag moves to where tags start, as one in the tree does.
    if (node.type === 'paragraph') {
      for (let line = node.loc.start + 1; line <= node.loc.end; line++) {
        const tag = LONE_TAG.exec(unquoted(text(line)).trim());
        if (tag === null) continue;
        const by = indent(line, inQuote) - base;
        shift(line, line, by, inQuote);
        if (by === outer) continue;
        const written = `{% ${tag[1]}${tag[2]} %}`;
        wrong.push({ line, col: col(line, inQuote), written, content: false, indent: indent(line, inQuote), expected: base + outer });
      }
    }
    // Inside a quote, text starts right after the ">" markers, which the block around the quote does not move.
    if (node.type === 'blockquote') for (const child of node.children) visit(child, 0, 0, true);
    else for (const child of node.children) visit(child, base, outer, inQuote);
  };

  const visitTag = (node: KbNode, open: Range, base: number, outer: number, inQuote: boolean, marker: number | undefined) => {
    const name = node.name ?? '';
    const closing = node.loc.end > open.end ? node.loc.end : undefined;
    let reported = false;
    for (const line of closing === undefined ? [open.start] : [open.start, closing]) {
      if (line === marker) continue;
      const by = indent(line, inQuote) - base;
      if (line === open.start) shift(open.start, open.end, by, inQuote);
      else shift(line, line, by, inQuote);
      if (by !== outer && !reported) {
        const written = line === open.start ? `{% ${name} %}` : `{% /${name} %}`;
        wrong.push({ line, col: col(line, inQuote), written, content: false, indent: indent(line, inQuote), expected: base + outer });
        reported = true;
      }
    }
    let contentReported = false;
    for (const child of node.children) {
      if (child.type === 'tag' && child.open !== undefined) {
        visitTag(child, child.open, base, outer, inQuote, undefined);
        continue;
      }
      // Only a block between the opening and the closing tag is content; a node without lines of its own has the tag's.
      const first = child.loc.start;
      if (first <= open.end || (closing !== undefined && first >= closing)) continue;
      const by = indent(first, inQuote) - base;
      shift(first, child.loc.end, by, inQuote);
      if (by !== outer && !contentReported) {
        wrong.push({ line: first, col: col(first, inQuote), written: `{% ${name} %}`, content: true, indent: indent(first, inQuote), expected: base + outer });
        contentReported = true;
      }
      visit(child, base, by, inQuote);
    }
  };

  visit(body, 0, 0, false);
  return { lead, quoted, wrong };
}

/** The column where a list item's text starts, by the CommonMark rule: 1 to 4 spaces after the marker, else 1. */
function itemIndent(line: string): number {
  const match = /^([ \t]*)([-*+]|\d{1,9}[.)])([ \t]*)/.exec(unquoted(line));
  if (match === null) return 0;
  const [, before, marker, after] = match;
  const gap = width(after);
  return width(before) + marker.length + (gap >= 1 && gap <= 4 ? gap : 1);
}

/** How far the text of a line starts, counted inside any blockquote it is in. */
function indentOf(line: string): number {
  return width(/^[ \t]*/.exec(unquoted(line))?.[0] ?? '');
}

/** The line moved left by `lead` columns of its leading whitespace, then by `inQuote` columns after any ">" markers. */
function dedent(line: string, lead: number, inQuote: number): string {
  const take = (text: string, by: number) => {
    const whitespace = /^[ \t]*/.exec(text)?.[0] ?? '';
    return by <= 0 ? text : ' '.repeat(Math.max(0, width(whitespace) - by)) + text.slice(whitespace.length);
  };
  const moved = take(line, lead);
  if (inQuote <= 0) return moved;
  const rest = unquoted(moved);
  return moved.slice(0, moved.length - rest.length) + take(rest, inQuote);
}

function unquoted(line: string): string {
  return line.replace(/^(?:[ \t]*>[ \t]?)+/, '');
}

// Markdown reads a tab as reaching the next multiple of 4 columns.
function width(whitespace: string): number {
  let columns = 0;
  for (const char of whitespace) columns = char === '\t' ? columns + 4 - (columns % 4) : columns + 1;
  return columns;
}

function spaces(count: number): string {
  return count === 1 ? '1 space' : `${count} spaces`;
}
