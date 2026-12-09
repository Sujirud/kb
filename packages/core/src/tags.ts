import type { Registry } from './component.ts';
import { error, type Issue } from './issue.ts';
import type { KbNode } from './markdoc.ts';
import { closest } from './suggest.ts';

const CATALOG = 'npx --no kb catalog';

/**
 * Reports each tag that no component defines, and each child tag outside the component it belongs to.
 * A child tag counts as inside anywhere within its component, as an explain inside a question inside a quiz.
 */
export function tagIssues(path: string, text: string, body: KbNode, registry: Registry): Issue[] {
  const lines = text.split('\n');
  const issues: Issue[] = [];
  const visit = (node: KbNode, inside: string[]): void => {
    let within = inside;
    if (node.type === 'tag' && node.name !== undefined) {
      const name = node.name;
      const report = (rule: string, message: string, hint: string) => {
        issues.push(error(path, node.loc.start, column(lines[node.loc.start - 1] ?? '', name), rule, message, hint));
      };
      const parents = registry.parents.get(name) ?? [];
      if (registry.components.has(name)) {
        within = [...inside, name];
      } else if (parents.some((parent) => inside.includes(parent))) {
        // A child tag of the component around it.
      } else if (parents.length > 0) {
        const list = parents.map((parent) => `{% ${parent} %}`).join(' or ');
        report('component/misplaced-tag', `{% ${name} %} is used only inside ${list}.`, `See: ${CATALOG} ${parents[0]}`);
      } else {
        const around = inside.at(-1);
        const allowed = inside.flatMap((c) => Object.keys(registry.components.get(c)?.childTags ?? {}));
        const suggestion = closest(name, [...registry.components.keys(), ...allowed]);
        const message = suggestion ? `Unknown tag "${name}". Did you mean "${suggestion}"?` : `Unknown tag "${name}".`;
        // Inside a component, its own page lists the child tags that may go here.
        report('component/unknown-tag', message, around ? `See: ${CATALOG} ${around}` : `See: ${CATALOG}`);
      }
    }
    for (const child of node.children) visit(child, within);
  };
  visit(body, []);
  return issues;
}

/** Where the tag opens on its line, 1-based. */
function column(line: string, name: string): number {
  const at = line.search(new RegExp(`\\{%\\s*${name}(?![\\w-])`));
  return (at >= 0 ? at : Math.max(0, line.indexOf('{%'))) + 1;
}
