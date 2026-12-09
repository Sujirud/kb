import { titleOf, type NoteSummary } from '@kb/core';

/** A topic folder under notes/. The root has the name "" and holds the top-level topics. */
export interface Folder {
  name: string;
  /** Folder names from the top-level topic down to this one. */
  path: string[];
  folders: Folder[];
  notes: NoteSummary[];
  /** Notes inside, at any depth. */
  count: number;
}

/** A folder that holds notes directly, listed under its top-level topic. */
export interface Section {
  /** Folder names below the top-level topic; empty for the topic itself. */
  path: string[];
  notes: NoteSummary[];
}

const byTitle = new Intl.Collator('th');

/** The topic folders of notes/: folders sorted by name, notes by title in Thai order. */
export function topicTree(notes: NoteSummary[]): Folder {
  const root: Folder = { name: '', path: [], folders: [], notes: [], count: 0 };
  for (const note of notes) {
    let folder = root;
    folder.count++;
    for (const name of note.topics) {
      let child = folder.folders.find((f) => f.name === name);
      if (!child) {
        child = { name, path: [...folder.path, name], folders: [], notes: [], count: 0 };
        folder.folders.push(child);
      }
      folder = child;
      folder.count++;
    }
    folder.notes.push(note);
  }
  sort(root);
  return root;
}

function sort(folder: Folder): void {
  folder.folders.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  folder.notes.sort((a, b) => byTitle.compare(titleOf(a), titleOf(b)));
  folder.folders.forEach(sort);
}

/** The folders under a top-level topic that hold notes directly, the topic first, then depth first. */
export function sections(topic: Folder): Section[] {
  const walk = (folder: Folder, path: string[]): Section[] => [
    ...(folder.notes.length > 0 ? [{ path, notes: folder.notes }] : []),
    ...folder.folders.flatMap((child) => walk(child, [...path, child.name])),
  ];
  return walk(topic, []);
}
