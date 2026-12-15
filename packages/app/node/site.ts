import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  backlinks,
  backlinksPath,
  componentUses,
  filePath,
  isHidden,
  libraryName,
  listNotes,
  listUncheckedNotes,
  MISSING_PAGE,
  NOTE_LIST,
  parse,
  SEARCH_INDEX,
  VENDOR,
  widgetPath,
  type NoteSummary,
  type Registry,
} from '@kb/core';
import { buildIndex } from '@kb/core/search';
import { HOME_TITLE, MISSING_TITLE, noteTitle } from '../src/titles.ts';
import { widgetFiles, widgetLibraries } from '../src/widgets.ts';
import { buildApp, REPO_ROOT } from './build.ts';
import { loadRegistry } from './components.ts';
import { escapeHtml } from './html.ts';
import type { NodeVault } from './node-vault.ts';
import { APP_CSP } from './server.ts';
import { widgetDocument } from './widget.ts';

export interface SiteOptions {
  vault: NodeVault;
  /** Emptied first, so it must hold nothing else. */
  outDir: string;
  /** The URL path the site is served under, with "/" at both ends: "/kb/" for a GitHub Pages project, "/" for a domain of its own. */
  base: string;
}

/**
 * Writes the public website and returns the notes on it, which are all notes but drafts.
 *
 * Each note gets <base><slug>/index.html, the app with that note's title and summary in the head, so a shared
 * link opens on the note and shows its title before any script runs. 404.html is what GitHub Pages serves for
 * every other path. The note list, the search index, each note's backlinks, note files, widget documents and widget
 * libraries go at the paths the local server answers, which core spells.
 */
export async function buildSite({ vault, outDir, base }: SiteOptions): Promise<NoteSummary[]> {
  await buildApp({ outDir, base });
  // The components the app was just built with, which say where the widgets in a note are.
  const registry = await loadRegistry(REPO_ROOT);
  const shell = await readFile(path.join(outDir, 'index.html'), 'utf8');
  const isPublished = (note: NoteSummary) => !note.frontmatter.draft;
  // The list as the local server gives it, and the same notes read whole for the search index and backlinks.
  const notes = (await listNotes(vault)).filter(isPublished);
  const published = (await listUncheckedNotes(vault)).filter(isPublished);

  /** The file at a path of the site, in a folder made for it. */
  const target = async (sitePath: string) => {
    const file = path.join(outDir, ...sitePath.split('/'));
    await mkdir(path.dirname(file), { recursive: true });
    return file;
  };

  await writeFile(await target('index.html'), page(shell, HOME_TITLE));
  await writeFile(await target(MISSING_PAGE), page(shell, MISSING_TITLE));
  await writeFile(await target(NOTE_LIST), JSON.stringify(notes));
  // Built from published notes only, so a draft's words never reach the website.
  await writeFile(await target(SEARCH_INDEX), JSON.stringify(buildIndex(published, registry)));
  for (const note of published) {
    // Only published notes link here, so a draft's links never show on the website.
    const paths = backlinks(note, published).map((n) => n.path);
    await writeFile(await target(backlinksPath(note.slug)), JSON.stringify(paths));
  }
  for (const note of notes) {
    // kb check reserves the names the site uses itself, so a slug never lands on another path of the app.
    await mkdir(path.join(outDir, note.slug));
    await writeFile(path.join(outDir, note.slug, 'index.html'), page(shell, noteTitle(note), note.frontmatter.summary));
    const folder = path.posix.dirname(note.path);
    for (const file of await vault.list(folder)) {
      if (!isHidden(file)) await copyFile(vault.toOsPath(file), await target(filePath(file)));
    }
    await writeWidgets(vault, registry, note, outDir, base);
  }
  // A library is at the same path in the vault and on the site.
  for (const file of await vault.list(VENDOR)) {
    if (libraryName(file) !== undefined) await copyFile(vault.toOsPath(file), await target(file));
  }
  return notes;
}

/** The document of each widget in the note, with the libraries that use of it asks for. */
async function writeWidgets(vault: NodeVault, registry: Registry, note: NoteSummary, outDir: string, base: string): Promise<void> {
  const { body } = parse(note.path, await vault.read(note.path), registry);
  for (const { node, component } of componentUses(body, registry)) {
    const libraries = widgetLibraries(component, node);
    for (const file of Object.values(widgetFiles(component, node))) {
      const text = await vault.read(file).catch((error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT') return undefined;
        throw error;
      });
      const target = path.join(outDir, ...widgetPath(file, libraries).split('/'));
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, await widgetDocument(base, libraries, file, text));
    }
  }
}

/** GitHub Pages cannot send headers, so the policy the local server sends as a header goes in a meta tag before any script. */
function page(shell: string, title: string, description?: string): string {
  const csp = `<meta http-equiv="Content-Security-Policy" content="${escapeHtml(APP_CSP)}">`;
  const head = `<title>${escapeHtml(title)}</title>${description ? `\n<meta name="description" content="${escapeHtml(description)}">` : ''}`;
  return shell.replace('<meta charset="utf-8">', `<meta charset="utf-8">\n${csp}`).replace(/<title>.*<\/title>/, () => head);
}
