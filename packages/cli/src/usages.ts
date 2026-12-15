import { closest, componentUses, loadVault, titleOf } from '@kb/core';
import { openRegistry } from './components.ts';
import type { Output } from './output.ts';
import { openVault } from './vault.ts';

/** Lists every use of a component in the notes, by path and the line its tag or code fence starts on, with the note's title. */
export async function usages(args: string[], out: Output, err: Output): Promise<number> {
  if (args.length !== 1) {
    err.write('Give one component, as in: npx --no kb usages callout\n');
    return 2;
  }
  const vault = openVault(process.cwd(), err);
  if (vault === undefined) return 2;
  const registry = await openRegistry(vault.root, err);
  if (registry === undefined) return 2;

  const [name] = args;
  if (!registry.components.has(name)) {
    const parents = registry.parents.get(name);
    const suggestion = closest(name, registry.components.keys());
    const mean = parents !== undefined
      ? ` {% ${name} %} goes inside ${parents.join(' or ')}; list the uses of that instead.`
      : suggestion === undefined ? '' : ` Did you mean "${suggestion}"?`;
    err.write(`No component is named "${name}".${mean}\n  See: npx --no kb catalog\n`);
    return 2;
  }
  const model = await loadVault(vault, registry);
  const uses = model.notes.flatMap((note) =>
    componentUses(note.body, registry)
      .filter(({ component }) => component.name === name)
      .map(({ node }) => `${note.path}:${node.loc.start}  ${titleOf(note)}`),
  );
  out.write(uses.length === 0 ? `No note uses ${name}.\n` : `${uses.join('\n')}\n`);
  return 0;
}
