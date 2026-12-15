export { z } from './zod.ts';
export { attributeInfo, type AttributeInfo } from './attributes.ts';
export {
  componentData,
  componentOf,
  componentUses,
  createRegistry,
  defineComponent,
  defineFence,
  inNoteFolder,
  type ComponentData,
  type ComponentDefinition,
  type DocumentContext,
  type FileKind,
  type Registry,
  type SomeComponent,
  type Theme,
  type ViewProps,
} from './component.ts';
export { DataError, parseData } from './data.ts';
export { toDocBlocks, type DocBlock, type Inline } from './document.ts';
export type { FileReference } from './files.ts';
export type { Footnote } from './footnotes.ts';
export { editTagAttributes, format } from './format.ts';
export type { Frontmatter } from './frontmatter.ts';
export type { Heading } from './headings.ts';
export type { Issue } from './issue.ts';
export {
  backlinks,
  linkAnchor,
  linkIndex,
  linkText,
  resolveLink,
  type LinkIndex,
  type WikiLink,
} from './links.ts';
export type { KbNode, Range } from './markdoc.ts';
export { applyMove, MoveError, planMove, type MovePlan } from './move.ts';
export { byTitle, parse, titleOf, type Note, type NoteSummary } from './note.ts';
export {
  API,
  ASSETS,
  backlinksPath,
  CHANGES,
  filePath,
  FONTS,
  libraryName,
  libraryPath,
  MISSING_PAGE,
  NOTE_LIST,
  readBacklinksPath,
  readFilePath,
  readWidgetPath,
  VENDOR,
  WIDGETS,
  widgetPath,
} from './routes.ts';
export { buildIndex, search, type SearchableNote, type SearchHit, type SearchIndex } from './search.ts';
export { closest } from './suggest.ts';
export { inScope, isHidden, listLinkedNotes, listNotes, loadVault, validate, type LinkCache, type Vault, type VaultModel } from './vault.ts';
