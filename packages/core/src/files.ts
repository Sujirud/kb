import { inNoteFolder, type Registry } from './component.ts';
import { error, type Issue } from './issue.ts';
import type { KbNode } from './markdoc.ts';
import { attributeAt, escapeRegExp, locate, type Position } from './position.ts';
import { libraryPath } from './routes.ts';

/** A file the note uses, and where the note names it. */
export type FileReference = {
  /** The vault path of the file: one in the note's folder, or the file of a library in vendor/. */
  path: string;
  line: number;
  col: number;
} & (
  /** What names it: a picture, an attribute of a tag, or one that names a data file. */
  | { kind: 'image' | 'file' | 'data' }
  /** A name in a tag's list of libraries. */
  | { kind: 'library'; name: string }
);

const URL_SCHEME = /^[a-z][a-z0-9+.-]*:/i;

/**
 * Lists the files a note uses: those its pictures show and its tags' attributes name, as their components declare,
 * and the libraries in vendor/ that its tags ask for. The vault path of each file in the note's folder goes on its
 * node, in `files` by attribute. The website publishes only the files in the note's own folder, so a path to another
 * website, from the root, or out of the folder gets no file and an issue instead.
 */
export function resolveFiles(notePath: string, body: KbNode, text: string, registry: Registry): { files: FileReference[]; issues: Issue[] } {
  const folder = notePath.slice(0, notePath.lastIndexOf('/'));
  const lines = text.split('\n');
  const files: FileReference[] = [];
  const issues: Issue[] = [];

  const inFolder = (node: KbNode, attribute: string, written: string, at: Position, kind: 'image' | 'file' | 'data') => {
    const noun = kind === 'image' ? 'Image' : 'File';
    const into = kind === 'image' ? "into this note's folder, for example into assets/, and use a path from there." : "into this note's folder and use a path from there.";
    if (URL_SCHEME.test(written)) {
      issues.push(error(notePath, at.line, at.col, 'file/outside-note', `${noun} "${written}" is on another website, which the app blocks.`,
        `Save the ${kind === 'image' ? 'image' : 'file'} ${into}`));
      return;
    }
    const inside = insideFolder(written);
    if (inside === undefined) {
      issues.push(error(notePath, at.line, at.col, 'file/outside-note', `${noun} "${written}" is outside this note's folder, so the website does not publish it.`,
        `Copy the file ${into}`));
      return;
    }
    const path = `${folder}/${inside}`;
    node.files = { ...node.files, [attribute]: path };
    files.push({ path, kind, ...at });
  };

  const visit = (node: KbNode): void => {
    node.children.forEach(visit);
    if (node.type === 'image') {
      const src = String(node.attributes.src ?? '');
      inFolder(node, 'src', src, imageAt(lines, node, src), 'image');
      return;
    }
    const component = node.type === 'tag' && node.name !== undefined ? registry.tags.get(node.name) : undefined;
    for (const [attribute, kind] of Object.entries(component?.files ?? {})) {
      const value = node.attributes[attribute];
      // A value its schema rejects is reported as that, once, and names no file.
      if (value === undefined || !component!.attributes.shape[attribute].safeParse(value).success) continue;
      if (inNoteFolder(kind) && typeof value === 'string') {
        inFolder(node, attribute, value, attributeAt(lines, node, attribute), kind === 'data' ? 'data' : 'file');
      } else if (kind === 'libraries' && Array.isArray(value)) {
        for (const name of value.filter((item) => typeof item === 'string')) {
          const at = locate(lines, node.loc.start, node.open?.end ?? node.loc.start, new RegExp(`"${escapeRegExp(name)}"`)) ?? attributeAt(lines, node, attribute);
          files.push({ path: libraryPath(name), kind: 'library', name, ...at });
        }
      }
    }
  };
  visit(body);
  return { files, issues };
}

/** The path inside the note's folder, or undefined when it starts from the root or climbs out with "..". */
function insideFolder(src: string): string | undefined {
  if (src.startsWith('/')) return undefined;
  const segments: string[] = [];
  for (const segment of src.split('/')) {
    if (segment === '..') {
      if (segments.length === 0) return undefined;
      segments.pop();
    } else if (segment !== '.' && segment !== '') {
      segments.push(segment);
    }
  }
  return segments.length === 0 ? undefined : segments.join('/');
}

/** Where a picture's src is written: an inline node only knows the lines of its paragraph, so look for it there. */
function imageAt(lines: string[], node: KbNode, src: string): Position {
  const at = locate(lines, node.loc.start, node.loc.end, new RegExp(escapeRegExp(`](${src}`)));
  return at ? { line: at.line, col: at.col + 2 } : { line: node.loc.start, col: 1 };
}
