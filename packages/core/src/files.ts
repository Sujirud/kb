import { error, type Issue } from './issue.ts';
import type { KbNode } from './markdoc.ts';
import { escapeRegExp, locate, type Position } from './position.ts';

/** A file in the note's folder that the note uses, such as a picture, and where the note names it. */
export interface FileReference {
  /** The vault path of the file. */
  path: string;
  line: number;
  col: number;
}

const URL_SCHEME = /^[a-z][a-z0-9+.-]*:/i;
const TO_ASSETS = 'for example into assets/, and use a path from there.';

/**
 * Lists the files a note's pictures point to and stores each one's vault path on its node as `file`.
 * The website publishes only the files in the note's own folder, so a picture from another website, from the
 * root, or from outside the folder gets no file and an issue instead.
 */
export function resolveFiles(notePath: string, body: KbNode, text: string): { files: FileReference[]; issues: Issue[] } {
  const folder = notePath.slice(0, notePath.lastIndexOf('/'));
  const lines = text.split('\n');
  const files: FileReference[] = [];
  const issues: Issue[] = [];
  const visit = (node: KbNode): void => {
    node.children.forEach(visit);
    if (node.type !== 'image') return;
    const src = String(node.attributes.src ?? '');
    const { line, col } = position(lines, node, src);
    const inside = URL_SCHEME.test(src) ? undefined : insideFolder(src);
    if (inside === undefined) {
      issues.push(URL_SCHEME.test(src)
        ? error(notePath, line, col, 'file/outside-note', `Image "${src}" is on another website, which the app blocks.`, `Save the image into this note's folder, ${TO_ASSETS}`)
        : error(notePath, line, col, 'file/outside-note', `Image "${src}" is outside this note's folder, so the website does not publish it.`, `Copy the file into this note's folder, ${TO_ASSETS}`));
      return;
    }
    const path = `${folder}/${inside}`;
    node.attributes.file = path;
    files.push({ path, line, col });
  };
  visit(body);
  return { files, issues };
}

/** The path inside the note's folder, or undefined when the src starts from the root or climbs out with "..". */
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

/** Where the src is written: an inline node only knows the lines of its paragraph, so look for it there. */
function position(lines: string[], node: KbNode, src: string): Position {
  const at = locate(lines, node.loc.start, node.loc.end, new RegExp(escapeRegExp(`](${src}`)));
  return at ? { line: at.line, col: at.col + 2 } : { line: node.loc.start, col: 1 };
}
