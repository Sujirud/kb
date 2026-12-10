import { linkText, type WikiLink } from './links.ts';
import type { KbNode } from './markdoc.ts';

export interface Heading {
  /** 2 to 6, the level readers see: the title is the page's only first-level heading. */
  level: number;
  id: string;
  text: string;
}

/**
 * Lists the headings of a note body and stores on each node what readers see. The id is the {% #id %} the
 * author gave, or one made from the text the way GitHub does, with -1, -2 for repeats, so heading links read
 * like the heading. The level is at least 2, since the title is the page's only first-level heading.
 */
export function resolveHeadings(body: KbNode): Heading[] {
  const headings: Heading[] = [];
  const used = new Set<string>();
  const visit = (node: KbNode): void => {
    if (node.type !== 'heading') {
      node.children.forEach(visit);
      return;
    }
    const text = plainText(node).trim();
    let id = typeof node.attributes.id === 'string' ? node.attributes.id : headingId(text);
    if (node.attributes.id === undefined) {
      const base = id;
      for (let n = 1; used.has(id); n++) id = `${base}-${n}`;
      node.attributes.id = id;
    }
    used.add(id);
    const level = Math.max(2, Number(node.attributes.level));
    node.attributes.level = level;
    headings.push({ level, id, text });
  };
  visit(body);
  return headings;
}

function plainText(node: KbNode): string {
  if (node.type === 'text' || node.type === 'code') return String(node.attributes.content ?? '');
  // The note list is not at hand here, so a link counts as its text or its name as written.
  if (node.type === 'wikilink') return linkText(node.attributes as unknown as WikiLink);
  return node.children.map(plainText).join('');
}

/** The id a heading's text makes, and the one a link to the heading names: [[slug#heading]] compares by it too. */
export function headingId(text: string): string {
  // \p{M} keeps Thai vowels and tone marks, which are combining marks.
  const slug = text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
  return slug === '' ? 'heading' : slug;
}
