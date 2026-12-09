import { normalizeText, type Vault } from '@kb/core';

const base = import.meta.env.BASE_URL;

async function get(url: string): Promise<Response> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  return res;
}

const encodePath = (path: string) => path.split('/').map(encodeURIComponent).join('/');

/** The notes as the local server shows them. */
export const httpVault: Vault = {
  async list(prefix) {
    return (await get(`${base}api/list?prefix=${encodeURIComponent(prefix)}`)).json();
  },
  async read(path) {
    return normalizeText(await (await get(`${base}api/files/${encodePath(path)}`)).text());
  },
};

/** The URL of a file under notes/. The version changes with every reload, so a changed image is fetched again. */
export function fileUrl(path: string, version: number): string {
  return `${base}api/files/${encodePath(path)}?v=${version}`;
}

/** Calls onChange whenever files under notes/ change; returns a function that stops listening. */
export function watchNotes(onChange: () => void): () => void {
  const events = new EventSource(`${base}api/events`);
  events.addEventListener('change', onChange);
  return () => events.close();
}
