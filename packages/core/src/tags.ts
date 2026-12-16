import { z } from './zod.ts';
import { attributeInfo } from './attributes.ts';
import type { Registry, SomeComponent } from './component.ts';
import { idAttribute, idSchema, type IdReference } from './ids.ts';
import { error, fixWithFmt, seeCatalog, seeGuide, type Issue } from './issue.ts';
import type { KbNode, Range } from './markdoc.ts';
import { attributeAt, escapeRegExp, locate, tagAt, type Position } from './position.ts';
import { closest } from './suggest.ts';

/**
 * Checks each tag against the registry: that a component defines it and it sits where it may, its attributes against
 * the schema of its component or child tag, and the content its component reads from it.
 * Markdoc variables and functions are reported too, since nothing gives them a value.
 */
export function tagIssues(path: string, text: string, body: KbNode, registry: Registry): Issue[] {
  const lines = text.split('\n');
  const issues: Issue[] = [];
  const found = new Set<string>();
  const report = (at: Position, rule: string, message: string, hint: string) => {
    issues.push(error(path, at.line, at.col, rule, message, hint));
  };

  const checkAttributes = (node: KbNode, tag: string, schema: z.ZodObject, page: string) => {
    const hint = seeCatalog(page);
    const known = Object.keys(schema.shape);
    const written: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(node.attributes)) {
      const dynamic = dynamicValue(value);
      if (!known.includes(key)) {
        report(attributeAt(lines, node, key), 'component/unknown-attribute', unknownAttribute(tag, key, known), hint);
      } else if (dynamic !== undefined) {
        const message = `${key}=${spelled(dynamic)} uses ${describe(dynamic)}; write the value itself.`;
        report(attributeAt(lines, node, key), `tag/${dynamic.kind}`, message, seeGuide('components'));
      } else {
        written[key] = value;
      }
    }
    const result = schema.safeParse(written);
    if (result.success) return;
    const info = attributeInfo(schema);
    const id = idAttribute(schema);
    const reported = new Set<string>();
    for (const issue of result.error.issues) {
      const key = issue.path[0];
      if (typeof key !== 'string') {
        // A rule over several attributes cannot judge them while one of them is reported above.
        if (Object.keys(written).length === Object.keys(node.attributes).length) {
          report(tagAt(lines, node), 'component/invalid-attribute', `The attributes of ${tag} do not fit: ${sentence(issue.message)}`, hint);
        }
        continue;
      }
      // An attribute left out of `written` was reported above, unless the author never wrote it.
      if (reported.has(key) || (key in node.attributes && !(key in written))) continue;
      reported.add(key);
      const type = info.find((a) => a.name === key)?.type ?? 'another value';
      const isId = key === id;
      if (key in written && isId) {
        report(attributeAt(lines, node, key), 'id/invalid', `"${key}" of ${tag} must be six lowercase letters and digits. Delete it for kb fmt to write one.`, hint);
      } else if (key in written) {
        report(attributeAt(lines, node, key), 'component/invalid-attribute', `"${key}" of ${tag} must be ${type}.`, hint);
      } else if (isId) {
        report(tagAt(lines, node), 'id/missing', `${tag} needs "${key}", which marks it for good; kb fmt writes one.`, fixWithFmt(path));
      } else {
        report(tagAt(lines, node), 'component/missing-attribute', `${tag} needs "${key}" (${type}).`, hint);
      }
    }
  };

  const checkContent = (node: KbNode, component: SomeComponent) => {
    if (component.children === undefined) return;
    const content = component.children.extract(node);
    const result = component.children.schema.safeParse(content);
    if (result.success) return;
    const [problem] = result.error.issues;
    const message = `The content of {% ${component.name} %} does not fit: ${sentence(problem?.message ?? 'invalid')}`;
    const place = placeOf(content, problem?.path ?? []);
    report(place === undefined ? tagAt(lines, node) : lineStart(lines, place.start), 'component/invalid-content', message, seeCatalog(component.name));
  };

  const visit = (node: KbNode, inside: string[]): void => {
    if (node.type === 'variable') {
      const dynamic = dynamicValue(node.attributes.value);
      if (dynamic !== undefined) {
        const pattern = dynamic.kind === 'variable' ? `\\{%\\s*\\$${escapeRegExp(dynamic.name)}` : `\\{%\\s*${escapeRegExp(dynamic.name)}\\s*\\(`;
        const at = locate(lines, node.loc.start, node.loc.end, new RegExp(pattern), found) ?? { line: node.loc.start, col: 1 };
        report(at, `tag/${dynamic.kind}`, `{% ${spelled(dynamic)} %} is ${describe(dynamic)}; write the text itself.`, seeGuide('components'));
      }
      return;
    }
    let within = inside;
    let component: SomeComponent | undefined;
    const before = issues.length;
    if (node.type === 'tag' && node.name !== undefined) {
      const name = node.name;
      const parents = registry.parents.get(name) ?? [];
      const found = tagSchema(registry, name, inside);
      component = registry.tags.get(name);
      if (component !== undefined) within = [...inside, name];
      if (found !== undefined) {
        checkAttributes(node, name, found.schema, found.page);
      } else if (registry.fences.has(name)) {
        report(tagAt(lines, node), 'component/fence-as-tag', `${name} is written as a code fence, not a tag: \`\`\`${name}`, seeCatalog(name));
      } else if (parents.length > 0) {
        const list = parents.map((p) => `{% ${p} %}`).join(' or ');
        report(tagAt(lines, node), 'component/misplaced-tag', `{% ${name} %} is used only inside ${list}.`, seeCatalog(parents[0]));
      } else {
        const around = inside.at(-1);
        const allowed = inside.flatMap((c) => Object.keys(registry.tags.get(c)?.childTags ?? {}));
        const suggestion = closest(name, [...registry.tags.keys(), ...allowed]);
        const message = suggestion ? `Unknown tag "${name}". Did you mean "${suggestion}"?` : `Unknown tag "${name}".`;
        // Inside a component, its own page lists the child tags that may go here.
        report(tagAt(lines, node), 'component/unknown-tag', message, seeCatalog(around));
      }
    }
    for (const child of node.children) visit(child, within);
    // The content is read only from a tag that is right in itself, so one mistake gives one error. An id marks a tag
    // without changing how its content reads, so a missing or malformed one does not hide a mistake in the content.
    if (component !== undefined && issues.slice(before).every((issue) => issue.rule.startsWith('id/'))) checkContent(node, component);
  };
  visit(body, []);
  return issues;
}

/**
 * Visits each tag whose attributes a schema describes, a component's or a child tag's inside its component, with that
 * schema and the component whose catalog page explains it, from the top of the note down.
 */
export function walkTags(body: KbNode, registry: Registry, visit: (node: KbNode, found: { schema: z.ZodObject; page: string }) => void): void {
  const walk = (node: KbNode, inside: string[]): void => {
    let within = inside;
    if (node.type === 'tag' && node.name !== undefined) {
      const found = tagSchema(registry, node.name, inside);
      if (found !== undefined) visit(node, found);
      if (registry.tags.has(node.name)) within = [...inside, node.name];
    }
    for (const child of node.children) walk(child, within);
  };
  walk(body, []);
}

/** The ids written on the note's tags; one that does not fit idSchema is left out, since the check reports it as it is. */
export function tagIds(text: string, body: KbNode, registry: Registry): IdReference[] {
  const lines = text.split('\n');
  const ids: IdReference[] = [];
  walkTags(body, registry, (node, { schema }) => {
    const key = idAttribute(schema);
    const id = key === undefined ? undefined : node.attributes[key];
    if (key === undefined || typeof id !== 'string' || !idSchema.safeParse(id).success) return;
    ids.push({ id, ...attributeAt(lines, node, key) });
  });
  return ids;
}

/**
 * The schema of a tag's attributes and the catalog page that explains it, given the components around the tag, from
 * the outermost in; undefined for a tag that no component defines or a child tag outside its component.
 */
export function tagSchema(registry: Registry, name: string, inside: string[]): { schema: z.ZodObject; page: string } | undefined {
  const component = registry.tags.get(name);
  if (component !== undefined) return { schema: component.attributes, page: name };
  // A child tag takes the schema of the nearest component around it that defines it.
  const parents = registry.parents.get(name) ?? [];
  const parent = inside.findLast((c) => parents.includes(c));
  if (parent === undefined) return undefined;
  const schema = registry.tags.get(parent)?.childTags?.[name];
  return schema === undefined ? undefined : { schema, page: parent };
}

function unknownAttribute(tag: string, key: string, known: string[]): string {
  // Markdoc reads a value written without a name, as in {% callout "Note" %}, as the attribute "primary".
  if (key === 'primary') return `${tag} does not accept a value without a name; write it as name="value".`;
  const suggestion = closest(key, known);
  return `${tag} does not accept "${key}".${suggestion ? ` Did you mean "${suggestion}"?` : ''}`;
}

interface Dynamic {
  kind: 'variable' | 'function';
  name: string;
}

/** The first Markdoc variable or function in a value, which the parser keeps as { variable } or { function }. */
export function dynamicValue(value: unknown): Dynamic | undefined {
  if (Array.isArray(value)) {
    for (const item of value) {
      const dynamic = dynamicValue(item);
      if (dynamic !== undefined) return dynamic;
    }
    return undefined;
  }
  if (typeof value !== 'object' || value === null) return undefined;
  const record = value as Record<string, unknown>;
  if (typeof record.variable === 'string') return { kind: 'variable', name: record.variable };
  if (typeof record.function === 'string') return { kind: 'function', name: record.function };
  for (const item of Object.values(record)) {
    const dynamic = dynamicValue(item);
    if (dynamic !== undefined) return dynamic;
  }
  return undefined;
}

function describe(dynamic: Dynamic): string {
  return `a Markdoc ${dynamic.kind}, which kb does not support`;
}

function spelled(dynamic: Dynamic): string {
  return dynamic.kind === 'variable' ? `$${dynamic.name}` : `${dynamic.name}()`;
}

/**
 * Where a problem in extracted content is written: the `loc` of the deepest part on the problem's path that has one,
 * such as a question in a quiz, or undefined when none does.
 */
function placeOf(content: unknown, path: PropertyKey[]): Range | undefined {
  let place: Range | undefined;
  let value = content;
  for (let i = 0; typeof value === 'object' && value !== null; i++) {
    const loc = (value as { loc?: unknown }).loc;
    if (typeof loc === 'object' && loc !== null && typeof (loc as Range).start === 'number') place = loc as Range;
    if (i === path.length) break;
    value = (value as Record<PropertyKey, unknown>)[path[i]];
  }
  return place;
}

/** The first character of a line that is not a space. */
function lineStart(lines: string[], line: number): Position {
  return { line, col: (/\S/.exec(lines[line - 1] ?? '')?.index ?? 0) + 1 };
}

/** Zod's message as the end of a sentence. */
function sentence(message: string): string {
  return `${message.replace(/\.$/, '')}.`;
}
