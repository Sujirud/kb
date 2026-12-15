import type { Registry } from './component.ts';
import { error, seeGuide, type Issue } from './issue.ts';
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
  /** An attribute that names an HTML file the app runs as a document of its own, which loads these libraries. */
  | { kind: 'document'; libraries: string[] }
  /** A name in a tag's list of libraries. */
  | { kind: 'library'; name: string }
);

const URL_SCHEME = /^[a-z][a-z0-9+.-]*:/i;

/**
 * Lists the files a note uses: those its pictures show and its tags' attributes name, as their components declare,
 * and the libraries in vendor/ that its tags ask for. The vault path of each file in the note's folder goes on its
 * node, in `files` by attribute, and the libraries a tag asks for in `libraries`. The website publishes only the
 * files in the note's own folder, so a path to another website, from the root, or out of the folder gets no file and
 * an issue instead.
 */
export function resolveFiles(notePath: string, body: KbNode, text: string, registry: Registry): { files: FileReference[]; issues: Issue[] } {
  const folder = noteFolder(notePath);
  const lines = text.split('\n');
  const files: FileReference[] = [];
  const issues: Issue[] = [];

  /** The vault path of a file the note names, or undefined after reporting why the website cannot publish it. */
  const inFolder = (written: string, at: Position, image: boolean): string | undefined => {
    const noun = image ? 'Image' : 'File';
    const into = image ? "into this note's folder, for example into assets/, and use a path from there." : "into this note's folder and use a path from there.";
    const report = (message: string) =>
      issues.push(error(notePath, at.line, at.col, 'file/outside-note', message, seeGuide(image ? 'the-body' : 'where-a-note-lives')));
    if (URL_SCHEME.test(written)) {
      report(`${noun} "${written}" is on another website, which the app blocks. Save the ${image ? 'image' : 'file'} ${into}`);
      return undefined;
    }
    const inside = insideFolder(written);
    if (inside === undefined) {
      report(`${noun} "${written}" is outside this note's folder, so the website does not publish it. Copy the file ${into}`);
      return undefined;
    }
    return `${folder}/${inside}`;
  };

  const visit = (node: KbNode): void => {
    node.children.forEach(visit);
    if (node.type === 'image') {
      const src = String(node.attributes.src ?? '');
      const at = imageAt(lines, node, src);
      const path = inFolder(src, at, true);
      if (path === undefined) return;
      node.files = { src: path };
      files.push({ path, kind: 'image', ...at });
      return;
    }
    const component = node.type === 'tag' && node.name !== undefined ? registry.tags.get(node.name) : undefined;
    if (component?.files === undefined) return;
    // A value its schema rejects is reported as that, once, and names no file.
    const named = Object.entries(component.files).filter(([attribute]) => {
      const value = node.attributes[attribute];
      return value !== undefined && component.attributes.shape[attribute].safeParse(value).success;
    });
    const libraries = named.flatMap(([attribute, kind]) => {
      const value = node.attributes[attribute];
      return kind === 'libraries' && Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
    });
    if (libraries.length > 0) node.libraries = libraries;
    for (const [attribute, kind] of named) {
      const value = node.attributes[attribute];
      if (kind === 'libraries') {
        if (!Array.isArray(value)) continue;
        for (const name of value.filter((item): item is string => typeof item === 'string')) {
          const at = locate(lines, node.loc.start, node.open?.end ?? node.loc.start, new RegExp(`"${escapeRegExp(name)}"`)) ?? attributeAt(lines, node, attribute);
          files.push({ path: libraryPath(name), kind: 'library', name, ...at });
        }
        continue;
      }
      if (typeof value !== 'string') continue;
      const at = attributeAt(lines, node, attribute);
      const path = inFolder(value, at, false);
      if (path === undefined) continue;
      node.files = { ...node.files, [attribute]: path };
      files.push(kind === 'document' ? { path, kind, libraries, ...at } : { path, kind, ...at });
    }
  };
  visit(body);
  return { files, issues };
}

/** The folder of a note: the folder of its index.md, which holds the files it uses and nothing else's. */
export function noteFolder(notePath: string): string {
  return notePath.slice(0, notePath.lastIndexOf('/'));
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
