import { isMap, isScalar, LineCounter, parseDocument } from 'yaml';
import { error, seeGuide, type Issue } from './issue.ts';
import { closest } from './suggest.ts';

export interface Frontmatter {
  title: string;
  summary: string;
  tags: string[];
  aliases: string[];
  draft: boolean;
}

const required = {
  title: "the note's name as readers see it",
  summary: 'one sentence on what the note explains',
} as const;
const known = new Set(['title', 'summary', 'tags', 'aliases', 'draft']);

const empty = (): Frontmatter => ({ title: '', summary: '', tags: [], aliases: [], draft: false });

/** Reads the YAML between the first two "---" lines; the note text must already be normalized. */
export function readFrontmatter(path: string, text: string): { frontmatter: Frontmatter; issues: Issue[] } {
  const lines = text.split('\n');
  const issue = (line: number, col: number, rule: string, message: string) =>
    error(path, line, col, `frontmatter/${rule}`, message, seeGuide('frontmatter'));
  if (lines[0] !== '---') {
    return fail(issue(1, 1, 'missing', 'The file must start with frontmatter: a "---" line, then title and summary, then "---".'));
  }
  const close = lines.indexOf('---', 1);
  if (close === -1) return fail(issue(1, 1, 'unclosed', 'Frontmatter has no closing "---" line.'));

  // The YAML starts on line 2 of the file.
  const counter = new LineCounter();
  const doc = parseDocument(lines.slice(1, close).join('\n'), { lineCounter: counter, prettyErrors: false, uniqueKeys: true });
  const at = (offset: number) => {
    const pos = counter.linePos(offset);
    return { line: pos.line + 1, col: pos.col };
  };
  if (doc.errors.length > 0) {
    const first = doc.errors[0];
    const { line, col } = at(first.pos[0]);
    return fail(issue(line, col, 'invalid-yaml', `Frontmatter is not valid YAML: ${first.message.replace(/\.$/, '')}.`));
  }
  if (doc.contents !== null && !isMap(doc.contents)) {
    const { line, col } = at(doc.contents.range?.[0] ?? 0);
    return fail(issue(line, col, 'not-a-map', 'Frontmatter must be "key: value" lines.'));
  }

  const keys = new Map<string, { line: number; col: number }>();
  for (const pair of doc.contents?.items ?? []) {
    if (isScalar(pair.key)) keys.set(String(pair.key.value), at(pair.key.range?.[0] ?? 0));
  }
  const data = (doc.toJS() ?? {}) as Record<string, unknown>;
  const frontmatter = empty();
  const issues: Issue[] = [];
  const invalid = (key: string, message: string) => {
    const { line, col } = keys.get(key)!;
    issues.push(issue(line, col, 'invalid-field', message));
  };

  for (const [key, purpose] of Object.entries(required) as [keyof typeof required, string][]) {
    const value = data[key];
    if (!keys.has(key)) {
      const typo = closest(key, [...keys.keys()].filter((k) => !known.has(k)));
      const where = typo ? keys.get(typo)! : { line: 1, col: 1 };
      const suggestion = typo ? ` Did you mean "${key}" instead of "${typo}"?` : '';
      issues.push(issue(where.line, where.col, 'missing-field', `Frontmatter needs "${key}", ${purpose}.${suggestion}`));
    } else if (typeof value !== 'string' || value.trim() === '') {
      invalid(key, `"${key}" must be non-empty text.`);
    } else {
      frontmatter[key] = value;
    }
  }
  for (const key of ['tags', 'aliases'] as const) {
    if (!keys.has(key)) continue;
    const value = data[key];
    if (Array.isArray(value) && value.every((v) => typeof v === 'string')) frontmatter[key] = value;
    else invalid(key, `"${key}" must be a list of text, like [first, second].`);
  }
  if (keys.has('draft')) {
    if (typeof data.draft === 'boolean') frontmatter.draft = data.draft;
    else invalid('draft', '"draft" must be true or false.');
  }
  return { frontmatter, issues };
}

function fail(issue: Issue) {
  return { frontmatter: empty(), issues: [issue] };
}
