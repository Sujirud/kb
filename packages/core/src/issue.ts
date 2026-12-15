/** A problem in the vault, reported at a 1-based line and column of a vault-relative path. */
export interface Issue {
  path: string;
  line: number;
  col: number;
  severity: 'error' | 'warning';
  rule: string;
  message: string;
  /** The last line, which says where to read about the rule or how to fix it (see seeGuide, seeCatalog and fixWithFmt). */
  hint: string;
}

/** Something certainly wrong, which kb check fails on. */
export function error(path: string, line: number, col: number, rule: string, message: string, hint: string): Issue {
  return issue('error', path, line, col, rule, message, hint);
}

/** Something an author may have meant but the owner should know about, which kb check reports and still passes. */
export function warning(path: string, line: number, col: number, rule: string, message: string, hint: string): Issue {
  return issue('warning', path, line, col, rule, message, hint);
}

function issue(severity: Issue['severity'], path: string, line: number, col: number, rule: string, message: string, hint: string): Issue {
  return { path, line, col, severity, rule, message, hint };
}

/** The last line of an error that sends the author to a section of the guide for writing notes. */
export function seeGuide(section: 'where-a-note-lives' | 'frontmatter' | 'the-body' | 'links' | 'footnotes' | 'components'): string {
  return `See: docs/writing.md#${section}`;
}

/** The last line of an error that sends the author to the catalog, or to one component's page in it. */
export function seeCatalog(component?: string): string {
  return component === undefined ? 'See: npx --no kb catalog' : `See: npx --no kb catalog ${component}`;
}

/** The last line of an error that kb fmt fixes, for the note it is in. */
export function fixWithFmt(path: string): string {
  return `Fix: npx --no kb fmt ${path}`;
}
