import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** The repository that holds packages/ and the components the app is built with; the app is built into packages/app/dist. */
export const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url));

// Everything the built app is made from, relative to the repository root.
const SOURCES = [
  'package.json',
  'package-lock.json',
  'packages/core/src',
  'packages/app/src',
  'packages/app/public',
  'packages/app/index.html',
  'packages/app/vite.config.ts',
  'components',
];
const BUILT = 'packages/app/dist/index.html';

/** True when there is no build yet, or a source file changed after it. */
export async function buildIsStale(root = REPO_ROOT): Promise<boolean> {
  const built = await modified(path.join(root, BUILT));
  if (built === undefined) return true;
  for (const source of SOURCES) {
    if ((await newest(path.join(root, source))) > built) return true;
  }
  return false;
}

/**
 * Builds the app for kb serve into packages/app/dist or, given a site, into its folder for pages under its base path.
 * A site is built in "site" mode, which leaves out what only the local server answers.
 */
export async function buildApp(site?: { outDir: string; base: string }): Promise<void> {
  // Vite takes NODE_ENV from the environment, and under a test runner (NODE_ENV=test) it would ship React's development build.
  process.env.NODE_ENV = 'production';
  // Imported here, so commands that never build do not load Vite.
  const { build } = await import('vite');
  await build({
    root: path.join(REPO_ROOT, 'packages/app'),
    logLevel: 'warn',
    ...(site && { base: site.base, mode: 'site', build: { outDir: site.outDir, emptyOutDir: true } }),
  });
}

async function modified(file: string): Promise<number | undefined> {
  try {
    return (await stat(file)).mtimeMs;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}

async function newest(source: string): Promise<number> {
  const info = await stat(source).catch(() => undefined);
  if (info === undefined) return 0;
  if (!info.isDirectory()) return info.mtimeMs;
  // Folder times count too: deleting a file changes only its folder.
  const entries = await readdir(source, { recursive: true });
  const times = await Promise.all(entries.map(async (entry) => (await stat(path.join(source, entry))).mtimeMs));
  return Math.max(info.mtimeMs, ...times);
}
