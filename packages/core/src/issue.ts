/** A problem in the vault, reported at a 1-based line and column of a vault-relative path. */
export interface Issue {
  path: string;
  line: number;
  col: number;
  severity: 'error' | 'warning';
  rule: string;
  message: string;
  hint?: string;
}

export function error(path: string, line: number, col: number, rule: string, message: string, hint?: string): Issue {
  return hint === undefined
    ? { path, line, col, severity: 'error', rule, message }
    : { path, line, col, severity: 'error', rule, message, hint };
}

/** The last line of an error that sends the author to a section of the guide for writing notes. */
export function seeGuide(section: 'frontmatter' | 'links' | 'footnotes' | 'components'): string {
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
