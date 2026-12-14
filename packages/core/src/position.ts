import type { KbNode } from './markdoc.ts';

/** A 1-based line and column in a note's text; columns count JavaScript code units, so a Thai letter is one. */
export interface Position {
  line: number;
  col: number;
}

/**
 * Where a pattern first matches from line `start` to line `end`, both included: the parser gives an inline node only
 * the lines of its paragraph. A match whose position is in `found` is skipped and the one returned is added, so two
 * of the same mistake in one paragraph get two positions.
 */
export function locate(lines: string[], start: number, end: number, pattern: RegExp, found?: Set<string>): Position | undefined {
  const global = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`);
  for (let line = start; line <= end; line++) {
    for (const match of (lines[line - 1] ?? '').matchAll(global)) {
      const key = `${line}:${match.index}`;
      if (found?.has(key)) continue;
      found?.add(key);
      return { line, col: match.index + 1 };
    }
  }
  return undefined;
}

/** The code spans of a line, as [start, end) offsets: a run of backticks up to the next run of the same length. */
export function codeSpans(line: string): [number, number][] {
  const spans: [number, number][] = [];
  const runs = [...line.matchAll(/(?<!\\)`+/g)];
  for (let i = 0; i < runs.length; i++) {
    const close = runs.findIndex((run, j) => j > i && run[0].length === runs[i][0].length);
    if (close === -1) continue;
    spans.push([runs[i].index, runs[close].index + runs[close][0].length]);
    i = close;
  }
  return spans;
}

/** Text that a RegExp matches as written. */
export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Where the tag opens, on the first line of its node. */
export function tagAt(lines: string[], node: KbNode): Position {
  const line = lines[node.loc.start - 1] ?? '';
  const at = line.search(new RegExp(`\\{%\\s*${escapeRegExp(node.name ?? '')}(?![\\w-])`));
  return { line: node.loc.start, col: (at >= 0 ? at : Math.max(0, line.indexOf('{%'))) + 1 };
}

/** Where `key=` is written in the opening tag, which may run over several lines; the tag itself when it is not found. */
export function attributeAt(lines: string[], node: KbNode, key: string): Position {
  // Markdoc reads #id, .class and an unnamed value as attributes too, so those have no "key=" to find.
  const pattern = new RegExp(`(?<![\\w$-])${escapeRegExp(key)}\\s*=`);
  for (let line = node.loc.start; line <= node.loc.end; line++) {
    const text = lines[line - 1] ?? '';
    const at = text.search(pattern);
    if (at >= 0) return { line, col: at + 1 };
    if (text.includes('%}')) break;
  }
  return tagAt(lines, node);
}
