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
