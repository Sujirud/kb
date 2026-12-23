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
  PAGE,
  type ComponentData,
  type ComponentDefinition,
  type DocumentContext,
  type FenceDefinition,
  type FileKind,
  type Omittable,
  type Picture,
  type PictureProps,
  type Registry,
  type SomeComponent,
  type SomeFence,
  type SomeTag,
  type Theme,
  type ViewProps,
} from './component.ts';
export { isTag, nodesSchema, someNode, strayParts, straySchema } from './content.ts';
export { DataError, parseData } from './data.ts';
export { buildDocument, documentSections, fillPictures, type Answer, type Doc, type DocBlock, type DocumentOptions, type Drawing, type Image, type ImageFile, type Inline } from './document.ts';
export { noteFolder, type FileReference } from './files.ts';
export type { Footnote } from './footnotes.ts';
export { editTagAttributes, format } from './format.ts';
export type { Frontmatter } from './frontmatter.ts';
export type { Heading } from './headings.ts';
export { idSchema, type IdReference } from './ids.ts';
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
  SEARCH_INDEX,
  VENDOR,
  WIDGETS,
  widgetPath,
} from './routes.ts';
export { closest } from './suggest.ts';
export { inScope, isHidden, listNotes, listUncheckedNotes, loadVault, validate, type NoteCache, type Vault, type VaultModel } from './vault.ts';
