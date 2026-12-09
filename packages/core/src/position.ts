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

/** Text that a RegExp matches as written. */
export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
