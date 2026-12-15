import { loadVault, titleOf } from '@kb/core';
import { openRegistry } from './components.ts';
import type { Output } from './output.ts';
import { openVault } from './vault.ts';

/**
 * Lists the notes that show widgets, by path, each with the widget documents it runs: their paths, sizes and the
 * libraries they load, so an author can find a widget like the one they need and see how it is built.
 */
export async function widgets(args: string[], out: Output, err: Output): Promise<number> {
  if (args.length > 0) {
    err.write('kb widgets takes no arguments: npx --no kb widgets\n');
    return 2;
  }
  const vault = openVault(process.cwd(), err);
  if (vault === undefined) return 2;
  const registry = await openRegistry(vault.root, err);
  if (registry === undefined) return 2;

  const model = await loadVault(vault, registry);
  const existing = new Set(model.files);
  const lines: string[] = [];
  for (const note of model.notes) {
    // A document that several tags run is one widget, which loads every library any of them asks for.
    const documents = new Map<string, string[]>();
    for (const file of note.files) {
      if (file.kind !== 'document') continue;
      const libraries = documents.get(file.path) ?? [];
      documents.set(file.path, [...libraries, ...file.libraries.filter((name) => !libraries.includes(name))]);
    }
    if (documents.size === 0) continue;
    lines.push(`${note.path}  ${titleOf(note)}`);
    for (const [path, libraries] of [...documents].sort(([a], [b]) => (a < b ? -1 : 1))) {
      const size = existing.has(path) ? bytes(Buffer.byteLength(await vault.read(path))) : 'no file';
      lines.push(`  ${[path, size, ...(libraries.length === 0 ? [] : [libraries.join(', ')])].join('  ')}`);
    }
  }
  out.write(lines.length === 0 ? 'No note shows a widget.\n' : `${lines.join('\n')}\n`);
  return 0;
}

function bytes(size: number): string {
  return size < 1024 ? `${size} B` : `${(size / 1024).toFixed(1)} KB`;
}
