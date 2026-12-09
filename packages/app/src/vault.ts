import { normalizeText, parse, type Note, type NoteSummary } from '@kb/core';

const base = import.meta.env.BASE_URL;

/**
 * The local server and the website answer the same paths below; the website is files written by kb site.
 * Only the local server sends change events, since the website changes only when it is built again.
 */
export const live = import.meta.env.MODE !== 'site';

async function get(url: string): Promise<Response> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  return res;
}

/** The URL of a file under notes/. The version changes with every reload, so a changed file is fetched again. */
export function fileUrl(path: string, version: number): string {
  return `${base}api/files/${path.split('/').map(encodeURIComponent).join('/')}?v=${version}`;
}

/** Every note with its frontmatter, sorted by path. */
export async function loadNoteList(): Promise<NoteSummary[]> {
  return (await get(`${base}api/notes.json`)).json();
}

export async function loadNote(path: string, version: number): Promise<Note> {
  return parse(path, normalizeText(await (await get(fileUrl(path, version))).text()));
}

/** Calls onChange whenever files under notes/ change; returns a function that stops listening. */
export function watchNotes(onChange: () => void): () => void {
  const events = new EventSource(`${base}api/events`);
  events.addEventListener('change', onChange);
  return () => events.close();
}
