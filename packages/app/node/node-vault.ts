import { readdir, readFile, rename, writeFile } from 'node:fs/promises';
import nodePath from 'node:path';
import type { Vault } from '@kb/core';

/** node:path, or path.win32 / path.posix to handle the other platform's paths. */
type PathApi = typeof nodePath.posix;

/** The only place that converts between OS paths and vault paths. */
export class NodeVault implements Vault {
  readonly root: string;
  readonly #path: PathApi;

  constructor(root: string, path: PathApi = nodePath) {
    this.#path = path;
    this.root = path.resolve(root);
  }

  toOsPath(vaultPath: string): string {
    const segments = vaultPath.split('/').filter((s) => s !== '');
    if (vaultPath.startsWith('/') || vaultPath.includes('\\') || segments.some((s) => s === '..' || s.includes(':'))) {
      throw new Error(`Not a vault path: ${vaultPath}`);
    }
    return this.#path.join(this.root, ...segments);
  }

  /** The vault path of an OS path, "" for the root itself, or undefined when it is outside the vault. */
  toVaultPath(osPath: string): string | undefined {
    const relative = this.#path.relative(this.root, this.#path.resolve(this.root, osPath));
    if (relative === '..' || relative.startsWith(`..${this.#path.sep}`) || this.#path.isAbsolute(relative)) return undefined;
    return relative.split(this.#path.sep).join('/');
  }

  async list(prefix: string): Promise<string[]> {
    let entries;
    try {
      entries = await readdir(this.toOsPath(prefix), { recursive: true, withFileTypes: true });
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw e;
    }
    return entries
      .filter((entry) => entry.isFile())
      .map((entry) => this.toVaultPath(this.#path.join(entry.parentPath, entry.name))!)
      .sort();
  }

  async read(path: string): Promise<string> {
    return readFile(this.toOsPath(path), 'utf8');
  }

  /** Replaces a file's text as UTF-8; a hidden file beside it takes the text first, so a crash never leaves half a note. */
  async write(path: string, text: string): Promise<void> {
    const target = this.toOsPath(path);
    const temporary = this.#path.join(this.#path.dirname(target), `.${this.#path.basename(target)}.kb-write`);
    await writeFile(temporary, text, 'utf8');
    await rename(temporary, target);
  }
}
