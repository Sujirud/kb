import { fixIndentation } from './layout.ts';
import { findLinks, linkIndex, resolveLink, writeWithSlug, type LinkIndex } from './links.ts';
import { parseBody, type KbNode, type Range } from './markdoc.ts';
import { dynamicValue, tagSchema } from './tags.ts';
import { normalizeText } from './text.ts';
import type { VaultModel } from './vault.ts';

/**
 * kb fmt for one note's text as stored: LF without a byte order mark, links that name a note by its title or an
 * alias written with its slug, tags and their content indented as kb check expects, a blank line around each tag at
 * the top level, and attributes in the order of their schema. Every other line stays as it is, and a formatted note
 * formats to itself.
 */
export function format(text: string, model: VaultModel): string {
  // A tag moved into place can let Markdoc pair it and find more to fix, so the steps run until nothing changes.
  let current = normalizeText(text);
  for (let pass = 0; pass < 8; pass++) {
    const next = formatOnce(current, model);
    if (next === current) break;
    current = next;
  }
  return current;
}

function formatOnce(normalized: string, model: VaultModel): string {
  // A tag Markdoc cannot pair, or that shares a line with text, has no `open` in the tree, so nothing here moves it.
  const { body } = parseBody('', normalized);
  // Links change only inside their lines, after any indentation, so the tree still fits the lines for what follows.
  const lines = fixIndentation(withSlugs(normalized.split('\n'), body, linkIndex(model.notes)), body);

  const rewrites = new Map<number, { end: number; lines: string[] }>();
  const visit = (node: KbNode, inside: string[]): void => {
    let within = inside;
    if (node.type === 'tag' && node.name !== undefined && node.open !== undefined) {
      const order = attributeOrder(node, tagSchema(model.registry, node.name, inside)?.schema.shape);
      if (order !== undefined) {
        const { start, end } = node.open;
        rewrites.set(start, { end, lines: openingTag(lines.slice(start - 1, end), node.attributes, order) });
      }
      if (model.registry.tags.has(node.name)) within = [...inside, node.name];
    }
    for (const child of node.children) visit(child, within);
  };
  visit(body, []);

  // A blank line before and after each tag at the top level keeps it apart from the Markdown around it.
  const blankBefore = new Set<number>();
  const isText = (line: number) => (lines[line - 1] ?? '').trim() !== '';
  for (const node of body.children) {
    if (node.type !== 'tag' || node.open === undefined) continue;
    if (isText(node.open.start - 1)) blankBefore.add(node.open.start);
    if (isText(node.loc.end + 1)) blankBefore.add(node.loc.end + 1);
  }

  const out: string[] = [];
  for (let line = 1; line <= lines.length; line++) {
    if (blankBefore.has(line)) out.push('');
    const rewrite = rewrites.get(line);
    if (rewrite === undefined) {
      out.push(lines[line - 1]);
    } else {
      out.push(...rewrite.lines);
      line = rewrite.end;
    }
  }
  return out.join('\n');
}

/** The lines with each link that names one note by its title or an alias written with the note's slug. */
function withSlugs(lines: string[], body: KbNode, index: LinkIndex): string[] {
  const out = [...lines];
  // From the end of each line, so the columns of the links before stay right.
  for (const link of findLinks(body, lines).reverse()) {
    const resolved = resolveLink(link.target, index);
    if (link.written === undefined || resolved === undefined || 'ambiguous' in resolved || resolved.by === 'slug') continue;
    const line = out[link.line - 1];
    const at = link.col - 1;
    out[link.line - 1] = line.slice(0, at) + writeWithSlug(link.written, resolved.note.slug, link.inTable) + line.slice(at + link.written.length);
  }
  return out;
}

/**
 * Writes the attributes into the opening tag on lines `range` of the text, in `order` and then the rest as given,
 * leaving out those that are undefined. Every other line stays as it is, and so does how the tag is laid out: on one
 * line or one attribute a line, and self-closing or not.
 */
export function editTagAttributes(text: string, range: Range, attributes: Record<string, unknown>, order: string[]): string {
  const lines = text.split('\n');
  const tag = openingTag(lines.slice(range.start - 1, range.end), attributes, order);
  return [...lines.slice(0, range.start - 1), ...tag, ...lines.slice(range.end)].join('\n');
}

/** The schema's order for the tag's attributes when it differs from the written one and every value can be written back. */
function attributeOrder(node: KbNode, shape: Record<string, unknown> | undefined): string[] | undefined {
  if (shape === undefined) return undefined;
  const order = Object.keys(shape);
  const written = Object.keys(node.attributes);
  // An unknown attribute has no place in the order, and a variable or function no value to write; kb check reports both.
  if (written.some((key) => !order.includes(key) || dynamicValue(node.attributes[key]) !== undefined)) return undefined;
  const sorted = [...written].sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return sorted.join(' ') === written.join(' ') ? undefined : sorted;
}

function openingTag(written: string[], attributes: Record<string, unknown>, order: string[]): string[] {
  const first = written[0] ?? '';
  // Whatever comes before the tag on its line, such as indentation or a list marker, stays.
  const before = first.slice(0, Math.max(0, first.indexOf('{%')));
  const name = /\{%\s*([\w-]+)/.exec(first)?.[1] ?? '';
  const close = /\/\s*%\}\s*$/.test(written.at(-1) ?? '') ? '/%}' : '%}';
  const keys = [...order.filter((key) => key in attributes), ...Object.keys(attributes).filter((key) => !order.includes(key))];
  const pairs = keys.filter((key) => attributes[key] !== undefined).map((key) => `${key}=${markdocValue(attributes[key])}`);
  if (pairs.length === 0) return [`${before}{% ${name} ${close}`];
  if (written.length === 1) return [`${before}{% ${name} ${pairs.join(' ')} ${close}`];
  const continuation = /^[ \t]*/.exec(written[1])?.[0] ?? '';
  return [`${before}{% ${name}`, ...pairs.map((pair, i) => `${continuation}${pair}${i === pairs.length - 1 ? ` ${close}` : ''}`)];
}

/** A value in Markdoc's attribute syntax, which reads it back as the same value. */
function markdocValue(value: unknown): string {
  if (typeof value === 'string') return quote(value);
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value === 'boolean' || value === null) return String(value);
  if (Array.isArray(value)) return `[${value.map(markdocValue).join(', ')}]`;
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    if (typeof record.variable === 'string' && Object.keys(record).length === 1) return `$${record.variable}`;
    const entries = Object.entries(record).map(([key, item]) => `${/^[A-Za-z_][\w-]*$/.test(key) ? key : quote(key)}: ${markdocValue(item)}`);
    return `{${entries.join(', ')}}`;
  }
  throw new Error(`Markdoc has no syntax for the attribute value ${String(value)}.`);
}

// Markdoc reads the escapes of JSON strings except \u, so the few characters that need escaping are written here.
function quote(text: string): string {
  const escapes: Record<string, string> = { '\\': '\\\\', '"': '\\"', '\n': '\\n', '\r': '\\r', '\t': '\\t' };
  return `"${text.replace(/[\\"\n\r\t]/g, (char) => escapes[char])}"`;
}
