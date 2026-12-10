import { titleOf, type NoteSummary } from '@kb/core';
import { followLink, noteHref } from './router.ts';

/** Notes as links with their title and summary, as the home page and a note's backlinks list them. */
export function NoteList({ notes }: { notes: NoteSummary[] }) {
  return (
    <ul className="note-list">
      {notes.map((note) => (
        <li key={note.slug}>
          <a href={noteHref(note.slug)} onClick={followLink}>
            <span className="nl-title">
              {titleOf(note)}
              {note.frontmatter.draft && <span className="badge badge-draft">draft</span>}
            </span>
            <span className="nl-sum">{note.frontmatter.summary}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
