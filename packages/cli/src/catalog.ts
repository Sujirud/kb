import { readExamples, readGuide, type Example } from '@kb/app/node';
import { attributeInfo, closest, type Registry, type SomeComponent, type z } from '@kb/core';
import { openRegistry } from './components.ts';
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
    const lines = components
      .filter((c) => c.category === category)
      .map((c) => `  ${c.name.padEnd(width)}  ${c.fence ? '[code fence] ' : ''}${c.summary}`);
    return `${category}\n${lines.join('\n')}`;
  });
  return [
    'Components a note can use, by category. Write each as a tag, {% name %}...{% /name %}, or, where marked [code fence], as a code fence: ```name.',
    ...groups,
    `For one component's attributes, guide and examples: ${COMMAND} <name>`,
  ].join('\n\n') + '\n';
}

function page(component: SomeComponent, guide: string | undefined, examples: Example[]): string {
  const sections = [`# ${component.name}`, component.summary];
  if (component.fence) sections.push('## Writing it', `Write it as a code fence in the language ${component.name}, \`\`\`${component.name}, which takes no attributes.`);
  else sections.push('## Attributes', attributeTable(component.name, component.attributes));
  const childTags = Object.entries(component.childTags ?? {});
  if (childTags.length > 0) {
    sections.push('## Child tags', `These tags are used only inside {% ${component.name} %}.`);
    for (const [tag, schema] of childTags) sections.push(`### ${tag}`, attributeTable(tag, schema));
  }
  if (guide !== undefined && guide.trim() !== '') sections.push(guide.trim());
  if (examples.length > 0) {
    sections.push('## Examples');
    for (const example of examples) {
      sections.push(`### ${example.name}`, fenced(example.text, 'markdoc'));
      for (const file of example.files) sections.push(`It uses the file ${file.path} in the note's folder:`, fenced(file.text, file.path.slice(file.path.lastIndexOf('.') + 1)));
    }
  }
  return `${sections.join('\n\n')}\n`;
}

function attributeTable(tag: string, schema: z.ZodObject): string {
  const attributes = attributeInfo(schema);
  if (attributes.length === 0) return `{% ${tag} %} takes no attributes.`;
  const rows = attributes.map((a) => {
    const required = a.required ? 'yes' : a.default === undefined ? 'no' : `no, default ${JSON.stringify(a.default)}`;
    return `| ${[a.name, a.type, required, a.description ?? ''].map(cell).join(' | ')} |`;
  });
  return ['| Attribute | Type | Required | Description |', '| --- | --- | --- | --- |', ...rows].join('\n');
}

/** A table cell: "|" would end the cell, and a line break would end the row. */
function cell(text: string): string {
  return text.replaceAll('|', '\\|').replace(/\s*\n\s*/g, ' ');
}

/** The text in a fence longer than any run of backticks inside it, since examples hold code fences of their own. */
function fenced(text: string, language: string): string {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = '`'.repeat(Math.max(3, longest + 1));
  return `${fence}${language}\n${text.replace(/\n$/, '')}\n${fence}`;
}
