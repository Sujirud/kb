import { closest, z, type Registry, type SomeComponent } from '@kb/core';
import { openRegistry, readExamples, readGuide, type Example } from './components.ts';
import type { Output } from './output.ts';
import { openVault } from './vault.ts';

const COMMAND = 'npx --no kb catalog';

/** The components a note can use, one line each by category, or one component's full page. */
export async function catalog(args: string[], out: Output, err: Output): Promise<number> {
  if (args.length > 1) {
    err.write(`Usage: ${COMMAND} [name]\n`);
    return 2;
  }
  const vault = openVault(process.cwd(), err);
  if (vault === undefined) return 2;
  const registry = await openRegistry(vault.root, err);
  if (registry === undefined) return 2;
  if (args.length === 0) {
    out.write(list(registry));
    return 0;
  }

  const [name] = args;
  const component = registry.components.get(name);
  if (component === undefined) {
    const parents = registry.parents.get(name);
    if (parents) {
      err.write(`"${name}" is a child tag of ${parents.join(' and ')}.\n  See: ${COMMAND} ${parents[0]}\n`);
      return 2;
    }
    const suggestion = closest(name, registry.components.keys());
    err.write(`Unknown component "${name}".${suggestion ? ` Did you mean "${suggestion}"?` : ''}\n  See: ${COMMAND}\n`);
    return 2;
  }
  out.write(page(component, await readGuide(vault.root, name), await readExamples(vault.root, name)));
  return 0;
}

function list(registry: Registry): string {
  const components = [...registry.components.values()];
  if (components.length === 0) return 'No components are defined in components/.\n';
  const width = Math.max(...components.map((c) => c.name.length));
  const categories = [...new Set(components.map((c) => c.category))].sort();
  const groups = categories.map((category) => {
    const lines = components.filter((c) => c.category === category).map((c) => `  ${c.name.padEnd(width)}  ${c.summary}`);
    return `${category}\n${lines.join('\n')}`;
  });
  return [
    'Components a note can use, by category. Write each as a tag: {% name %}...{% /name %}.',
    ...groups,
    `For one component's attributes, guide and examples: ${COMMAND} <name>`,
  ].join('\n\n') + '\n';
}

function page(component: SomeComponent, guide: string | undefined, examples: Example[]): string {
  const sections = [`# ${component.name}`, component.summary, '## Attributes', attributeTable(component.name, component.attributes)];
  const childTags = Object.entries(component.childTags ?? {});
  if (childTags.length > 0) {
    sections.push('## Child tags', `These tags are used only inside {% ${component.name} %}.`);
    for (const [tag, schema] of childTags) sections.push(`### ${tag}`, attributeTable(tag, schema));
  }
  if (guide !== undefined && guide.trim() !== '') sections.push(guide.trim());
  if (examples.length > 0) {
    sections.push('## Examples');
    for (const example of examples) sections.push(`### ${example.name}`, fenced(example.text));
  }
  return `${sections.join('\n\n')}\n`;
}

/** Only what the catalog reads of the JSON Schema that Zod gives. */
interface JsonSchema {
  type?: string | string[];
  enum?: unknown[];
  const?: unknown;
  anyOf?: JsonSchema[];
  items?: JsonSchema;
  pattern?: string;
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  minItems?: number;
  maxItems?: number;
  default?: unknown;
  description?: string;
  properties?: Record<string, JsonSchema>;
  required?: string[];
}

function attributeTable(tag: string, schema: z.ZodObject): string {
  // Attributes are what an author writes, so the input side counts: an attribute with a default may be left out.
  const json = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as JsonSchema;
  const entries = Object.entries(json.properties ?? {});
  if (entries.length === 0) return `{% ${tag} %} takes no attributes.`;
  const rows = entries.map(([name, property]) => {
    const required = json.required?.includes(name) ? 'yes' : property.default === undefined ? 'no' : `no, default ${JSON.stringify(property.default)}`;
    return `| ${[name, typeOf(property), required, property.description ?? ''].map(cell).join(' | ')} |`;
  });
  return ['| Attribute | Type | Required | Description |', '| --- | --- | --- | --- |', ...rows].join('\n');
}

function typeOf(schema: JsonSchema): string {
  if (schema.anyOf) return schema.anyOf.map(typeOf).join(' or ');
  if (schema.const !== undefined) return JSON.stringify(schema.const);
  if (schema.enum) return either(schema.enum.map((value) => JSON.stringify(value)));
  if (Array.isArray(schema.type)) return schema.type.map((type) => typeOf({ ...schema, type })).join(' or ');
  switch (schema.type) {
    case 'string':
      return `string${schema.pattern ? ` matching ${schema.pattern}` : ''}${limits(schema.minLength, schema.maxLength, 'characters')}`;
    case 'integer':
    case 'number':
      return `${schema.type}${range(schema.minimum, schema.maximum)}`;
    case 'array':
      return `list of ${typeOf(schema.items ?? {})}${limits(schema.minItems, schema.maxItems, 'items')}`;
    case 'boolean':
    case 'object':
    case 'null':
      return schema.type;
    default:
      return 'any value';
  }
}

function limits(min: number | undefined, max: number | undefined, unit: string): string {
  if (min !== undefined && max !== undefined) return `, ${min} to ${max} ${unit}`;
  if (max !== undefined) return `, at most ${max} ${unit}`;
  return min !== undefined && min > 0 ? `, at least ${min} ${unit}` : '';
}

function range(min: number | undefined, max: number | undefined): string {
  // z.int() bounds a number to the safe integers, which says nothing to an author.
  const bound = (value: number | undefined) => (value !== undefined && Math.abs(value) < Number.MAX_SAFE_INTEGER ? value : undefined);
  const [low, high] = [bound(min), bound(max)];
  if (low !== undefined && high !== undefined) return ` from ${low} to ${high}`;
  if (high !== undefined) return `, at most ${high}`;
  return low !== undefined ? `, at least ${low}` : '';
}

function either(values: string[]): string {
  return values.length === 1 ? values[0] : `${values.slice(0, -1).join(', ')} or ${values[values.length - 1]}`;
}

/** A table cell: "|" would end the cell, and a line break would end the row. */
function cell(text: string): string {
  return text.replaceAll('|', '\\|').replace(/\s*\n\s*/g, ' ');
}

/** The example in a fence longer than any run of backticks inside it, since examples hold code fences of their own. */
function fenced(text: string): string {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = '`'.repeat(Math.max(3, longest + 1));
  return `${fence}markdoc\n${text.replace(/\n$/, '')}\n${fence}`;
}
