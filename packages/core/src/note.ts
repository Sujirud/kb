import { readFrontmatter, type Frontmatter } from './frontmatter.ts';
import { assignHeadingIds, type Heading } from './headings.ts';
import type { Issue } from './issue.ts';
import { parseBody, type KbNode } from './markdoc.ts';

export interface Note {
  /** Vault-relative path of the note's index.md. */
  path: string;
  /** The note's folder name, unique across notes/ and used in links and URLs. */
  slug: string;
  frontmatter: Frontmatter;
  body: KbNode;
  headings: Heading[];
  issues: Issue[];
}

/** Parses one note; the text must already be normalized (LF, no byte order mark). */
export function parse(path: string, text: string): Note {
  const segments = path.split('/');
  const { frontmatter, issues: frontmatterIssues } = readFrontmatter(path, text);
  const { body, issues: bodyIssues } = parseBody(path, text);
  const headings = assignHeadingIds(body);
  return { path, slug: segments[segments.length - 2], frontmatter, body, headings, issues: [...frontmatterIssues, ...bodyIssues] };
}
