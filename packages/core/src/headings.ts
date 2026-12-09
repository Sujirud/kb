import type { KbNode } from './markdoc.ts';

export interface Heading {
  level: number;
  id: string;
  text: string;
}

/**
 * Lists the headings of a note body and stores each one's id on its node: the {% #id %} the author gave,
 * or one made from the text the way GitHub does, with -1, -2 for repeats, so heading links read like the heading.
 */
export function assignHeadingIds(body: KbNode): Heading[] {
  const headings: Heading[] = [];
  const used = new Set<string>();
  const visit = (node: KbNode): void => {
    if (node.type !== 'heading') {
      node.children.forEach(visit);
      return;
    }
    const text = plainText(node).trim();
    let id = typeof node.attributes.id === 'string' ? node.attributes.id : slugify(text);
    if (node.attributes.id === undefined) {
      const base = id;
      for (let n = 1; used.has(id); n++) id = `${base}-${n}`;
      node.attributes.id = id;
    }
    used.add(id);
    headings.push({ level: Number(node.attributes.level), id, text });
  };
  visit(body);
  return headings;
}

function plainText(node: KbNode): string {
  if (node.type === 'text' || node.type === 'code') return String(node.attributes.content ?? '');
  return node.children.map(plainText).join('');
}

function slugify(text: string): string {
  // \p{M} keeps Thai vowels and tone marks, which are combining marks.
  const slug = text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
  return slug === '' ? 'heading' : slug;
}
