import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { backlinks, componentUses, isHidden, listLinkedNotes, parse, type NoteSummary, type Registry } from '@kb/core';
import { HOME_TITLE, MISSING_TITLE, noteTitle } from '../src/titles.ts';
import { widgetFiles, widgetLibraries, widgetPath } from '../src/widgets.ts';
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
 * every other path. Under api/, widgets/ and vendor/ go the note list, each note's backlinks, note files, widget
 * documents and widget libraries at the paths the local server answers.
 */
export async function buildSite({ vault, outDir, base }: SiteOptions): Promise<NoteSummary[]> {
  await buildApp({ outDir, base });
  // The components the app was just built with, which say where the widgets in a note are.
  const registry = await loadRegistry(REPO_ROOT);
  const shell = await readFile(path.join(outDir, 'index.html'), 'utf8');
  const linked = (await listLinkedNotes(vault)).filter((note) => !note.frontmatter.draft);
  const notes: NoteSummary[] = linked.map(({ links, ...note }) => note);

  await writeFile(path.join(outDir, 'index.html'), page(shell, HOME_TITLE));
  await writeFile(path.join(outDir, '404.html'), page(shell, MISSING_TITLE));
  await mkdir(path.join(outDir, 'api', 'backlinks'), { recursive: true });
  await writeFile(path.join(outDir, 'api', 'notes.json'), JSON.stringify(notes));
  for (const note of linked) {
    // Only published notes link here, so a draft's links never show on the website.
    const paths = backlinks(note, linked).map((n) => n.path);
    await writeFile(path.join(outDir, 'api', 'backlinks', `${note.slug}.json`), JSON.stringify(paths));
  }
  for (const note of notes) {
    // kb check reserves the names the site uses itself, so a slug never lands on assets/ or api/.
    await mkdir(path.join(outDir, note.slug));
    await writeFile(path.join(outDir, note.slug, 'index.html'), page(shell, noteTitle(note), note.frontmatter.summary));
    const folder = path.posix.dirname(note.path);
    for (const file of await vault.list(folder)) {
      if (isHidden(file)) continue;
      const target = path.join(outDir, 'api', 'files', ...file.split('/'));
      await mkdir(path.dirname(target), { recursive: true });
      await copyFile(vault.toOsPath(file), target);
    }
    await writeWidgets(vault, registry, note, outDir, base);
  }
  const libraries = (await vault.list('vendor')).filter((file) => /^vendor\/[^/]+\.js$/.test(file));
  if (libraries.length > 0) await mkdir(path.join(outDir, 'vendor'));
  for (const file of libraries) await copyFile(vault.toOsPath(file), path.join(outDir, file));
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
