import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from 'vitest';

const root = path.resolve(import.meta.dirname, '../../..');

async function filesIn(folder: string, extensions: string[]): Promise<string[]> {
  const names = await readdir(path.join(root, folder), { recursive: true });
  return names.filter((name) => extensions.includes(path.extname(name))).map((name) => path.join(root, folder, name));
}

async function textOf(files: string[]): Promise<string> {
  return (await Promise.all(files.map((file) => readFile(file, 'utf8')))).join('\n');
}

// A var() naming a property nothing defines makes the whole declaration invalid, so the colour or size silently
// falls back to the inherited one and the slip shows only on screen, in some states and one theme.
test('every custom property the app, a component or a widget uses is defined in a stylesheet or set by a view', async () => {
  const folders = ['packages/app/src', 'packages/app/widget', 'components'];
  const styles = await textOf((await Promise.all(folders.map((folder) => filesIn(folder, ['.css', '.html'])))).flat());
  const views = await textOf((await Promise.all(folders.map((folder) => filesIn(folder, ['.tsx', '.ts'])))).flat());
  const used = new Set([...styles.matchAll(/var\(\s*(--[\w-]+)/g)].map((match) => match[1]));
  const defined = new Set([
    ...[...styles.matchAll(/(--[\w-]+)\s*:/g)].map((match) => match[1]),
    ...[...views.matchAll(/['"](--[\w-]+)['"]/g)].map((match) => match[1]),
  ]);
  expect(used.size).toBeGreaterThan(0);
  expect([...used].filter((name) => !defined.has(name))).toEqual([]);
});
