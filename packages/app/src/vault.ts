import { backlinksPath, CHANGES, filePath, NOTE_LIST, parse, SEARCH_INDEX, widgetPath, type KbNode, type Note, type NoteSummary, type SomeComponent } from '@kb/core';
import type { SearchIndex } from '@kb/core/search';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { loadViews, registry } from './components.tsx';

const base = import.meta.env.BASE_URL;

/**
 * The local server and the website answer the same paths, which core spells; the website is files written by kb site.
 * Only the local server sends change events, since the website changes only when it is built again.
 */
export const live = import.meta.env.MODE !== 'site';

async function get(url: string): Promise<Response> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  return res;
}

/** Each segment of a vault path as a URL holds it. */
const encodePath = (path: string) => path.split('/').map(encodeURIComponent).join('/');

/** The URL of a file under notes/. A changed file gets its revision in the URL, so the browser fetches it again. */
export function fileUrl(path: string, revision: number): string {
  const url = `${base}${filePath(encodePath(path))}`;
  return revision === 0 ? url : `${url}?v=${revision}`;
}

/** The URL of the document of a widget; see widgetPath. It changes with the revision of the HTML file, as fileUrl does. */
function widgetUrl(file: string, libraries: string[], revision: number): string {
  // Library names are only letters, digits, dots and dashes, which a URL holds as they are.
  const url = `${base}${widgetPath(encodePath(file), libraries)}`;
  return revision === 0 ? url : `${url}?v=${revision}`;
}

/**
 * The URLs of the files in the note's folder that the attributes of a component's tag name: `documentUrl` for an HTML
 * file as a widget's document, and `fileUrl` for any other as it is. Each throws for an attribute that names none.
 */
export function attributeUrls(component: SomeComponent, node: KbNode, revision: (path: string) => number) {
  const file = (attribute: string) => {
    const path = node.files?.[attribute];
    if (path === undefined) throw new Error(`The ${attribute} attribute names no file in the note's folder.`);
    return path;
  };
  return {
    documentUrl(attribute: string) {
      if (component.fence || component.files?.[attribute] !== 'document') throw new Error(`The ${attribute} attribute names no document.`);
      const path = file(attribute);
      return widgetUrl(path, node.libraries ?? [], revision(path));
    },
    fileUrl(attribute: string) {
      const path = file(attribute);
      return fileUrl(path, revision(path));
    },
  };
}

/** Every note with its frontmatter, sorted by path. */
export async function loadNoteList(): Promise<NoteSummary[]> {
  return (await get(`${base}${NOTE_LIST}`)).json();
}

/** The paths of the notes that link to the note, in the order a list shows them. */
export async function loadBacklinks(slug: string): Promise<string[]> {
  return (await get(`${base}${backlinksPath(encodeURIComponent(slug))}`)).json();
}

/** Core's search, which loads apart from the rest of the app, and the index it searches. */
export interface Search {
  core: typeof import('@kb/core/search');
  index: SearchIndex;
}

let search: { changes: number; loading: Promise<Search>; loaded?: Search } | undefined;

/**
 * Search, as of the given count of changes: loaded on first use, as most visits never search, and again after a
 * change, since the local server builds a new index for every change. A load that failed is tried again.
 */
export function loadSearch(changes: number): Promise<Search> {
  if (search?.changes !== changes) {
    const loading = Promise.all([import('@kb/core/search'), get(`${base}${SEARCH_INDEX}`).then((res) => res.text())])
      .then(([core, json]) => ({ core, index: core.loadIndex(json) }));
    const entry: typeof search = { changes, loading };
    loading.then(
      (loaded) => (entry.loaded = loaded),
      () => {
        if (search === entry) search = undefined;
      },
    );
    search = entry;
  }
  return search.loading;
}

/** Search as loadSearch gives it, once it has loaded, so a page that comes back shows results without waiting. */
export function loadedSearch(changes: number): Search | undefined {
  return search?.changes === changes ? search.loaded : undefined;
}

let read: { url: string; note: Promise<Note> } | undefined;

/** The note, parsed. The last one read stays the same object until its file changes, so its pages share its nodes. */
export function readNote(path: string, revision: number): Promise<Note> {
  const url = fileUrl(path, revision);
  if (read?.url !== url) {
    const entry = { url, note: get(url).then(async (res) => parse(path, await res.text(), registry)) };
    entry.note.catch(() => {
      if (read === entry) read = undefined;
    });
    read = entry;
  }
  return read.note;
}

/** A note, ready to show: parsed, and with the views of the components it uses loaded. */
export async function loadNote(path: string, revision: number): Promise<Note> {
  const note = await readNote(path, revision);
  await loadViews(note.body);
  return note;
}

/** Each vault path that changed since the page opened, file or folder, with the number of the last batch it was in. */
const changedIn = new Map<string, number>();
let batches = 0;
const changeListeners = new Set<() => void>();
const onChange = (listener: () => void) => {
  changeListeners.add(listener);
  return () => {
    changeListeners.delete(listener);
  };
};

function record(paths: string[]): void {
  batches++;
  for (const path of paths) changedIn.set(path, batches);
  for (const listener of changeListeners) listener();
}

/** The last batch that changed the file or a folder above it, since a moved or deleted folder comes as one path; 0 for none. */
export function revisionOf(path: string): number {
  let revision = 0;
  for (let end = path.length; end > 0; end = path.lastIndexOf('/', end - 1)) {
    revision = Math.max(revision, changedIn.get(path.slice(0, end)) ?? 0);
  }
  return revision;
}

/** The revision of a file under notes/, for what shows the file: it moves only when the file changes. */
export function useRevision(path: string): number {
  return useSyncExternalStore(onChange, () => revisionOf(path));
}

/** The revision of each file, as useRevision gives it, for what shows files that change apart. */
export function useRevisions(paths: string[]): number[] {
  // The snapshot must stay the same value while nothing changes, so the revisions travel as one string.
  const revisions = useSyncExternalStore(onChange, () => paths.map(revisionOf).join(' '));
  return revisions === '' ? [] : revisions.split(' ').map(Number);
}

/**
 * The note at that path as `load` gives it, loaded again when its file changes; the shown note stays until the new one
 * is ready.
 */
export function useNote(path: string, load: typeof readNote): { note: Note } | { error: string } | undefined {
  const revision = useRevision(path);
  const [state, setState] = useState<{ path: string; result: { note: Note } | { error: string } }>();
  useEffect(() => {
    let current = true;
    load(path, revision).then(
      (note) => current && setState({ path, result: { note } }),
      // A failed reload keeps the note on screen; a note that is gone leaves the list on the next change.
      (error: unknown) => current && setState((shown) => (shown?.path === path && 'note' in shown.result ? shown : { path, result: { error: String(error) } })),
    );
    return () => {
      current = false;
    };
  }, [path, revision, load]);
  return state?.path === path ? state.result : undefined;
}

/** How many batches of changes have arrived, for what depends on every note, such as the note list. */
export function useChangeCount(): number {
  return useSyncExternalStore(onChange, () => batches);
}

/**
 * Follows changes to files under notes/ for useRevision and useChangeCount; returns a function that stops.
 *
 * Browsers open at most six connections to one server across all tabs, and an event stream holds one for good,
 * so six open tabs would leave none for loading pages. One tab at a time holds a lock and the stream, and passes
 * each change on to the other tabs; when it closes, the lock and the stream move to another tab.
 */
export function watchNotes(): () => void {
  const others = new BroadcastChannel('kb-changes');
  others.addEventListener('message', (message: MessageEvent<string[]>) => record(message.data));
  const stop = new AbortController();
  navigator.locks
    .request('kb-changes', { signal: stop.signal }, () => new Promise<void>((release) => {
      const events = new EventSource(`${base}${CHANGES}`);
      events.addEventListener('change', (event) => {
        const paths = JSON.parse(event.data) as string[];
        record(paths);
        others.postMessage(paths);
      });
      stop.signal.addEventListener('abort', () => {
        events.close();
        release();
      });
    }))
    // Stopping while another tab holds the lock rejects the wait for it.
    .catch(() => undefined);
  return () => {
    stop.abort();
    others.close();
  };
}
