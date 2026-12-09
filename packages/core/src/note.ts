import { readFrontmatter, type Frontmatter } from './frontmatter.ts';
import { assignHeadingIds, type Heading } from './headings.ts';
import type { Issue } from './issue.ts';
import { parseBody, type KbNode } from './markdoc.ts';

/** Enough to list, sort and find notes without parsing their bodies. */
export interface NoteSummary {
  /** Vault-relative path of the note's index.md. */
  path: string;
  /** The note's folder name, unique across notes/ and used in links and URLs. */
  slug: string;
  frontmatter: Frontmatter;
}

export interface Note extends NoteSummary {
  body: KbNode;
  headings: Heading[];
  issues: Issue[];
}

/** Parses one note; the text must already be normalized (LF, no byte order mark). */
export function parse(path: string, text: string): Note {
  const { frontmatter, issues: frontmatterIssues } = readFrontmatter(path, text);
  const { body, issues: bodyIssues } = parseBody(path, text);
  const headings = assignHeadingIds(body);
  return { path, slug: slugOf(path), frontmatter, body, headings, issues: [...frontmatterIssues, ...bodyIssues] };
}

/** Reads only the frontmatter, which is far faster than parse when listing every note. */
export function summarize(path: string, text: string): NoteSummary {
  return { path, slug: slugOf(path), frontmatter: readFrontmatter(path, text).frontmatter };
}

function slugOf(path: string): string {
  const segments = path.split('/');
  return segments[segments.length - 2];
}
