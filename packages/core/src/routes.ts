/**
 * The paths of the app, from the site's base path. The local server answers them and kb site writes them as files,
 * so the app fetches the same paths from both, and nothing else spells them. A note's page is <slug>/, so no note
 * can take the first segment of another path as its slug.
 */

/** What the app reads besides its pages: the paths below that start with api/. */
export const API = 'api';
/** The app's scripts and styles, where Vite writes them, and its fonts, from public/assets/fonts/. */
export const ASSETS = 'assets';
/** The libraries widgets load; see libraryPath. */
export const VENDOR = 'vendor';
/** The documents of widgets; see widgetPath. */
export const WIDGETS = 'widgets';
const MISSING = '404';

/** Slugs that would collide with another path of the app, on the website or on the local server. */
export const RESERVED_SLUGS = [MISSING, API, ASSETS, VENDOR, WIDGETS];
/** The reserved slugs as a sentence names them. */
export const RESERVED_LIST = `${RESERVED_SLUGS.slice(0, -1).join(', ')} and ${RESERVED_SLUGS.at(-1)}`;

/** The page for a path with no page, which GitHub Pages serves for every such path. */
export const MISSING_PAGE = `${MISSING}.html`;
/** The app's fonts, which tokens.css names from the root and Vite and widgetDocument each move under the base path. */
export const FONTS = `${ASSETS}/fonts/`;
/** Every note's path, slug, topics and frontmatter. */
export const NOTE_LIST = `${API}/notes.json`;
/** The search index of @kb/core/search, as JSON, which the app loads when the reader first searches. */
export const SEARCH_INDEX = `${API}/search.json`;
/** Batches of the vault paths that changed, as server-sent events, which only the local server sends. */
export const CHANGES = `${API}/events`;

const BACKLINKS = `${API}/backlinks/`;
const FILES = `${API}/files/`;

/** The paths of the notes that link to the note with this slug. */
export function backlinksPath(slug: string): string {
  return `${BACKLINKS}${slug}.json`;
}

/** The slug in a path that backlinksPath gives; undefined for any other path. */
export function readBacklinksPath(path: string): string | undefined {
  return path.startsWith(BACKLINKS) && path.endsWith('.json') ? path.slice(BACKLINKS.length, -'.json'.length) : undefined;
}

/** A file under notes/ as it is on disk, by its vault path. */
export function filePath(vaultPath: string): string {
  return `${FILES}${vaultPath}`;
}

/** The vault path in a path that filePath gives; undefined for any other path. */
export function readFilePath(path: string): string | undefined {
  return path.startsWith(FILES) ? path.slice(FILES.length) : undefined;
}

/**
 * The document of a widget: widgets/, then the vault path of its HTML file with each library it asks for after a
 * "+" before ".html", as in widgets/notes/net/tcp/widgets/loss+d3.html. Names under notes/ and names of libraries
 * hold no "+", so the path says both without a query, which a static website could not answer.
 */
export function widgetPath(file: string, libraries: string[]): string {
  return `${WIDGETS}/${file.slice(0, -'.html'.length)}${libraries.map((name) => `+${name}`).join('')}.html`;
}

/** The HTML file and the libraries in a path that widgetPath gives; undefined for any other path. */
export function readWidgetPath(path: string): { file: string; libraries: string[] } | undefined {
  const match = path.startsWith(`${WIDGETS}/`) ? /^(notes\/[^+]+?)((?:\+[^+/]+)*)\.html$/.exec(path.slice(WIDGETS.length + 1)) : null;
  return match === null ? undefined : { file: `${match[1]}.html`, libraries: match[2].split('+').slice(1) };
}

/** The file of the library with this name: one script right in vendor/, at the same path in the vault and on the site. */
export function libraryPath(name: string): string {
  return `${VENDOR}/${name}.js`;
}

/** The name of the library at a vault or site path; undefined for any other path. */
export function libraryName(path: string): string | undefined {
  const name = path.startsWith(`${VENDOR}/`) && path.endsWith('.js') ? path.slice(VENDOR.length + 1, -'.js'.length) : '';
  return name === '' || name.includes('/') ? undefined : name;
}
