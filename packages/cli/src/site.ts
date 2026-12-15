import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { buildSite } from '@kb/app/node';
import { API, MISSING_PAGE } from '@kb/core';
import type { Output } from './output.ts';
import { openVault } from './vault.ts';

const USAGE = 'Usage: npx --no kb site [--base <path>] [--out <folder>]\n';

/** Where actions/upload-pages-artifact looks by default, inside the vault. */
const DEFAULT_OUT = '_site';

export async function site(args: string[], out: Output, err: Output): Promise<number> {
  let options: { base?: string; out?: string };
  try {
    options = parseArgs({ args, options: { base: { type: 'string' }, out: { type: 'string' } } }).values;
  } catch {
    err.write(USAGE);
    return 2;
  }
  const base = basePath(options.base ?? '/');
  if (base === undefined) {
    err.write(`--base must be a URL path such as /kb/, not "${options.base}".\n`);
    return 2;
  }
  const vault = openVault(process.cwd(), err);
  if (vault === undefined) return 2;
  const outDir = options.out === undefined ? path.join(vault.root, DEFAULT_OUT) : path.resolve(options.out);
  // The folder is emptied first, so a mistyped --out must not reach the vault or anything else.
  if (vault.toVaultPath(outDir)?.split('/')[0] === 'notes' || !(await holdsOnlyASite(outDir))) {
    err.write(`${outDir} holds files that are not a site kb wrote, and kb site empties its folder first. Pick another folder with --out.\n`);
    return 1;
  }
  const notes = await buildSite({ vault, outDir, base });
  out.write(`Wrote ${notes.length} ${notes.length === 1 ? 'note' : 'notes'} to ${outDir}, for pages under ${base}\n`);
  return 0;
}

/** "kb", "/kb" and "/kb/" all mean /kb/, and "" means the root, as actions/configure-pages gives it for a domain of its own. */
function basePath(value: string): string | undefined {
  const trimmed = value.replace(/^\/+|\/+$/g, '');
  if (trimmed === '') return '/';
  return trimmed.split('/').every((segment) => /^[\w~-][\w.~-]*$/.test(segment)) ? `/${trimmed}/` : undefined;
}

/** True when the folder is missing, empty, or has what kb site writes at its top. */
async function holdsOnlyASite(dir: string): Promise<boolean> {
  try {
    const entries = await readdir(dir);
    return entries.length === 0 || (entries.includes(MISSING_PAGE) && entries.includes(API));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return true;
    throw error;
  }
}
