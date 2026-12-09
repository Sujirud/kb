import type { Node } from '@markdoc/markdoc';
import { error, seeGuide, type Issue } from './issue.ts';
import { escapeRegExp, locate } from './position.ts';

/** Where text starts in the container a node is in: its column, and the line of a list marker that comes before it. */
interface Base {
  indent: number;
  markerLine?: number;
}

/**
 * Reports each tag that shares its line with other text, and each tag or tag content indented to show nesting.
 * Also gives the names of the tags that share a line: Markdoc then cannot pair them, and its pairing errors would
 * only repeat this one in a confusing way.
 */
export function layoutIssues(path: string, lines: string[], ast: Node): { issues: Issue[]; shared: Set<string> } {
  const issues: Issue[] = [];
  const shared = new Set<string>();
  const found = new Set<string>();

  const visit = (node: Node, base: Base): void => {
    if (node.type === 'tag' && node.tag !== undefined) {
      if (node.inline) {
        shared.add(node.tag);
        // An inline tag knows only the lines of its paragraph, so its own line is found in the text.
        const closing = node.errors.some((e) => e.id === 'missing-opening');
        const written = closing ? `{% /${node.tag} %}` : `{% ${node.tag} %}`;
        const pattern = new RegExp(`\\{%\\s*${closing ? '/\\s*' : ''}${escapeRegExp(node.tag)}(?![\\w-])`);
        // Markdoc lines are 0-based with the end excluded, which are the 1-based lines from start + 1 to end.
        const [start, end] = [node.lines[0] + 1, Math.max(node.lines[0] + 1, node.lines.at(-1) ?? 0)];
        const at = locate(lines, start, end, pattern, found) ?? { line: start, col: 1 };
        const message = `${written} shares its line with other text, but every tag goes on a line of its own.`;
        issues.push(error(path, at.line, at.col, 'tag/shared-line', message, seeGuide('components')));
      } else {
        issues.push(...indentIssues(path, lines, node, node.tag, base));
      }
    }
    let inner = base;
    if (node.type === 'item') inner = { indent: itemIndent(lines[node.lines[0]] ?? ''), markerLine: node.lines[0] };
    else if (node.type === 'blockquote') inner = { indent: 0 };
    for (const child of node.children) visit(child, inner);
  };
  visit(ast, { indent: 0 });
  return { issues, shared };
}

/** At most one error for a block tag's own lines and one for its content, at the first line that is indented. */
function indentIssues(path: string, lines: string[], node: Node, name: string, base: Base): Issue[] {
  const issues: Issue[] = [];
  const wrong = (index: number) => index !== base.markerLine && indentOf(lines[index] ?? '') !== base.indent;
  const expected = base.indent === 0 ? 'not indented' : `indented ${spaces(base.indent)}, like the text of the list item`;
  const report = (index: number, message: string) => {
    const line = lines[index] ?? '';
    const col = line.length - unquoted(line).trimStart().length + 1;
    issues.push(error(path, index + 1, col, 'tag/indented', message, seeGuide('components')));
  };

  // A paired tag has the lines [openStart, openEnd, closeStart, closeEnd]; a self-closing one only [start, end].
  const own = node.lines.length === 4 ? [node.lines[0], node.lines[2]] : [node.lines[0]];
  const tagLine = own.find(wrong);
  if (tagLine !== undefined) {
    const written = tagLine === node.lines[0] ? `{% ${name} %}` : `{% /${name} %}`;
    const indent = spaces(indentOf(lines[tagLine] ?? ''));
    report(tagLine, `${written} is indented ${indent}; tags here are ${expected}, even inside other tags.`);
  }
  // A tag inside checks its own lines, so only the rest of the content is looked at here.
  const content = node.children.find((child) => child.type !== 'tag' && !child.inline && child.lines.length > 0 && wrong(child.lines[0]));
  if (content !== undefined) {
    const indent = spaces(indentOf(lines[content.lines[0]] ?? ''));
    report(content.lines[0], `The content of {% ${name} %} is indented ${indent}; content inside a tag here is ${expected}.`);
  }
  return issues;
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
