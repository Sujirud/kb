import { titleOf, type NoteSummary } from '@kb/core';
import { Fragment, useEffect } from 'react';
import { followLink, noteHref, scrollToHash } from './router.ts';
import { sections, type Folder } from './topics.ts';

/** Notes outside every topic folder. Topic ids are folder names, which never contain "_". */
const UNSORTED_ID = '_unsorted';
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
              <TopicCard key={topic.name} id={topic.name} name={topic.name} details={[`${topic.count} โน้ต`, ...topic.folders.map((f) => f.name)]} />
            ))}
            {tree.notes.length > 0 && <TopicCard id={UNSORTED_ID} name={UNSORTED} details={[`${tree.notes.length} โน้ต`]} />}
          </ul>
          {topics.map((topic) => (
            <section key={topic.name} className="topic" aria-labelledby={topic.name}>
              <TopicHead id={topic.name} name={topic.name} count={topic.count} />
              {sections(topic).map(({ path, notes }) => (
                <Fragment key={path.join('/')}>
                  {path.length > 0 && <SubHead topic={topic.name} path={path} />}
                  <NoteList notes={notes} />
                </Fragment>
              ))}
            </section>
          ))}
          {tree.notes.length > 0 && (
            <section className="topic" aria-labelledby={UNSORTED_ID}>
              <TopicHead id={UNSORTED_ID} name={UNSORTED} count={tree.notes.length} />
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
function SubHead({ topic, path }: { topic: string; path: string[] }) {
  return (
    <h3 className="sub-head" id={[topic, ...path].join('/')}>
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
