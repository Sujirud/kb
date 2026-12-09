export type { FileReference } from './files.ts';
export type { Frontmatter } from './frontmatter.ts';
export type { Heading } from './headings.ts';
export type { Issue } from './issue.ts';
export type { KbNode, Range } from './markdoc.ts';
export { parse, titleOf, type Note, type NoteSummary } from './note.ts';
export { normalizeText } from './text.ts';
export { inScope, isHidden, listNotes, loadVault, validate, type Vault, type VaultModel } from './vault.ts';
