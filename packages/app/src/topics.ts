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

/** The folders that hold notes directly, each a group of the home page list: this folder first, then depth first. */
export function sections(folder: Folder): Folder[] {
  return [...(folder.notes.length > 0 ? [folder] : []), ...folder.folders.flatMap(sections)];
}

/**
 * The id of a folder's heading in the home page list: its folder names from the top-level topic, such as
 * networking/transport. The root holds the notes outside every topic; folder names never contain "_".
 */
export function anchorOf(folder: Folder): string {
  return folder.path.length === 0 ? '_unsorted' : folder.path.join('/');
}
