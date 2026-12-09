import { titleOf, type NoteSummary } from '@kb/core';
import { Fragment, useEffect } from 'react';
import { followLink, noteHref, scrollToHash } from './router.ts';
import { anchorOf, sections, type Folder } from './topics.ts';

/** The group of notes outside every topic folder. */
const UNSORTED = 'ยังไม่จัดหัวข้อ';

export function Home({ tree }: { tree: Folder }) {
  const topics = tree.folders;
  useEffect(scrollToHash);
  return (
    <main className="home" tabIndex={-1}>
      <h1 className="home-title"><span className="logo logo-lg">kb<b aria-hidden="true">.</b></span></h1>
      {tree.count === 0 ? (
        <div className="empty">
          <p className="empty-title">ยังไม่มีโน้ต</p>
          <p>เพิ่มไฟล์ใน notes/ แล้วหน้านี้จะอัปเดตเอง</p>
        </div>
      ) : (
        <>
          <p className="home-sub">{tree.count} โน้ตใน {topics.length} หัวข้อ</p>
          <ul className="topic-grid" aria-label="ภาพรวมหัวข้อ">
            {topics.map((topic) => (
              <TopicCard key={topic.name} id={anchorOf(topic)} name={topic.name} details={[`${topic.count} โน้ต`, ...topic.folders.map((f) => f.name)]} />
            ))}
            {tree.notes.length > 0 && <TopicCard id={anchorOf(tree)} name={UNSORTED} details={[`${tree.notes.length} โน้ต`]} />}
          </ul>
          {topics.map((topic) => (
            <section key={topic.name} className="topic" aria-labelledby={anchorOf(topic)}>
              <TopicHead id={anchorOf(topic)} name={topic.name} count={topic.count} />
              {sections(topic).map((folder) => (
                <Fragment key={anchorOf(folder)}>
                  {folder !== topic && <SubHead folder={folder} />}
                  <NoteList notes={folder.notes} />
                </Fragment>
              ))}
            </section>
          ))}
          {tree.notes.length > 0 && (
            <section className="topic" aria-labelledby={anchorOf(tree)}>
              <TopicHead id={anchorOf(tree)} name={UNSORTED} count={tree.notes.length} />
              <NoteList notes={tree.notes} />
            </section>
          )}
        </>
      )}
    </main>
  );
}

function TopicCard({ id, name, details }: { id: string; name: string; details: string[] }) {
  return (
    <li>
      <a className="topic-card" href={`#${id}`}>
        <span className="tc-name">{name}</span>
        <span className="tc-subs">{details.join(' · ')}</span>
      </a>
    </li>
  );
}

function TopicHead({ id, name, count }: { id: string; name: string; count: number }) {
  return (
    <h2 className="topic-head" id={id}>
      <span className="hl">{name}</span>
      <span className="count">{count} โน้ต</span>
    </h2>
  );
}

/** The folder path below the topic; parent folders come first in a quieter colour. */
function SubHead({ folder }: { folder: Folder }) {
  const path = folder.path.slice(1);
  return (
    <h3 className="sub-head" id={anchorOf(folder)}>
      {path.slice(0, -1).map((name) => (
        <Fragment key={name}>
          <span className="path-up">{name}</span>
          <span className="path-sep" aria-hidden="true">/</span>
        </Fragment>
      ))}
      <span>{path[path.length - 1]}</span>
    </h3>
  );
}

function NoteList({ notes }: { notes: NoteSummary[] }) {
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
