import { titleOf, type NoteSummary } from '@kb/core';
import type { ReactNode } from 'react';
import { followLink, noteHref } from './router.ts';

/** Marks a note that the public website leaves out, wherever the app names the note. */
export function DraftBadge() {
  return <span className="badge badge-draft">draft</span>;
}

/** Notes as links with their title and summary, as the home page and a note's backlinks list them. */
export function NoteList({ notes }: { notes: NoteSummary[] }) {
  return <ul className="note-list">{notes.map((note) => <NoteListItem key={note.path} note={note} />)}</ul>;
}

interface ItemProps {
  note: NoteSummary;
  /** The title and summary as they show, which a search result marks where it found the query's words. */
  title?: ReactNode;
  summary?: ReactNode;
  /** What a search result adds: the topics the note sits in, under its title, and an excerpt of its body. */
  where?: ReactNode;
  excerpt?: ReactNode;
}

/** A note in a list of notes, as a link with its title and summary. */
export function NoteListItem({ note, title = titleOf(note), summary = note.frontmatter.summary, where, excerpt }: ItemProps) {
  return (
    <li>
      <a href={noteHref(note.slug)} onClick={followLink}>
        <span className="nl-title">
          {title}
          {note.frontmatter.draft && <DraftBadge />}
        </span>
        {where !== undefined && <span className="nl-where">{where}</span>}
        <span className="nl-sum">{summary}</span>
        {excerpt !== undefined && <span className="nl-snip">{excerpt}</span>}
      </a>
    </li>
  );
}
