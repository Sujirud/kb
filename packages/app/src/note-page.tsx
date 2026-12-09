import type { Heading, Note, NoteSummary } from '@kb/core';
import { Fragment, useEffect, useId, useRef, useState, type RefObject } from 'react';
import { CloseIcon, SettingsIcon, TocIcon } from './icons.tsx';
import { NoteBody } from './markdown.tsx';
import { useMedia, usePref } from './prefs.ts';
import { followLink, homeHref, scrollToHash } from './router.ts';
import { BarTools } from './shell.tsx';
import { sections, type Folder } from './topics.ts';
import { loadNote } from './vault.ts';

/** Below this width the contents leave the side of the note and open as a sheet from the bottom. */
const SHEET = '(max-width: 1179px)';

/** The head comes from the note list at once; the body follows when the note file has loaded. */
export function NotePage({ tree, summary: listed, version }: { tree: Folder; summary: NoteSummary; version: number }) {
  const loaded = useNote(listed.path, version);
  const note = loaded && 'note' in loaded ? loaded.note : undefined;
  const names = listed.path.split('/').slice(1, -2);
  const { title, summary, tags, draft } = listed.frontmatter;
  // A # heading in the body renders as h2, so it counts as one here too.
  const contents = (note?.headings ?? []).filter((h) => h.level <= 3).map((h) => ({ ...h, level: Math.max(2, h.level) }));
  const hasContents = contents.filter((h) => h.level === 2).length >= 2;

  const sheet = useMedia(SHEET);
  const [hidden, setHidden] = usePref('kb-toc-hidden');
  const [sheetOpen, setSheetOpen] = useState(false);
  const settingsButton = useRef<HTMLButtonElement>(null);
  const sheetButton = useRef<HTMLButtonElement>(null);
  const sheetClose = useRef<HTMLButtonElement>(null);

  useEffect(() => setSheetOpen(false), [listed.slug, sheet]);

  useEffect(() => {
    if (note) scrollToHash();
  }, [note]);

  useEffect(() => {
    if (!sheetOpen) return;
    sheetClose.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setSheetOpen(false);
      sheetButton.current?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [sheetOpen]);

  const closeSheet = () => {
    setSheetOpen(false);
    sheetButton.current?.focus();
  };
  const hideContents = () => {
    setHidden(true);
    settingsButton.current?.focus();
  };

  const gridClass = !hasContents ? ' no-toc' : sheet ? (sheetOpen ? ' toc-sheet-open' : '') : hidden ? ' toc-closed' : '';
  return (
    <div className={`note-grid${gridClass}`}>
      {hasContents && (
        <BarTools>
          {sheet ? (
            <button className="icon-btn" type="button" ref={sheetButton} onClick={() => setSheetOpen(true)} aria-label="สารบัญ" data-tip="สารบัญ" data-tip-end="" aria-expanded={sheetOpen}>
              <TocIcon />
            </button>
          ) : (
            <Settings button={settingsButton} contentsShown={!hidden} setContentsShown={(shown) => setHidden(!shown)} />
          )}
        </BarTools>
      )}
      <main className="note" tabIndex={-1}>
        <header className="note-head">
          {names.length > 0 && <Crumbs tree={tree} names={names} />}
          <h1 className="note-title">
            {title || listed.slug}
            {draft && <span className="badge badge-draft">draft</span>}
          </h1>
          {summary && <p className="summary">{summary}</p>}
          {tags.length > 0 && (
            <div className="meta">{tags.map((tag) => <span className="tag" key={tag}>{tag}</span>)}</div>
          )}
        </header>
        <div className="prose">
          {note && <NoteBody body={note.body} path={note.path} version={version} />}
          {loaded && 'error' in loaded && <p>โหลดเนื้อหาไม่สำเร็จ: {loaded.error}</p>}
        </div>
      </main>
      {hasContents && (
        <Contents headings={contents} onHide={hideContents} onClose={closeSheet} closeButton={sheetClose} onPick={() => setSheetOpen(false)} />
      )}
      {sheet && sheetOpen && <div className="scrim" onClick={closeSheet} />}
    </div>
  );
}

/** The parsed note at that path; on a reload the previous version stays until the new one is ready. */
function useNote(path: string, version: number): { note: Note } | { error: string } | undefined {
  const [state, setState] = useState<{ path: string; result: { note: Note } | { error: string } }>();
  useEffect(() => {
    let current = true;
    loadNote(path, version).then(
      (note) => current && setState({ path, result: { note } }),
      // A failed reload keeps the note on screen; a note that is gone leaves the list on the next change.
      (error: unknown) => current && setState((shown) => (shown?.path === path && 'note' in shown.result ? shown : { path, result: { error: String(error) } })),
    );
    return () => {
      current = false;
    };
  }, [path, version]);
  return state?.path === path ? state.result : undefined;
}

/** Each folder links to its place in the home page list: its own heading, or the first one under it. */
function Crumbs({ tree, names }: { tree: Folder; names: string[] }) {
  const folders: Folder[] = [];
  let folder = tree;
  for (const name of names) {
    const child = folder.folders.find((f) => f.name === name);
    if (!child) break;
    folders.push(child);
    folder = child;
  }
  const target = (f: Folder) => (f.path.length === 1 ? f.name : [...f.path, ...sections(f)[0].path].join('/'));
  return (
    <nav className="crumbs" aria-label="หัวข้อ">
      {folders.map((f, i) => (
        <Fragment key={f.name}>
          {i > 0 && <span className="path-sep" aria-hidden="true">/</span>}
          <a href={homeHref(target(f))} onClick={followLink}>{f.name}</a>
        </Fragment>
      ))}
    </nav>
  );
}

interface ContentsProps {
  headings: Heading[];
  onHide: () => void;
  onClose: () => void;
  closeButton: RefObject<HTMLButtonElement | null>;
  onPick: () => void;
}

function Contents({ headings, onHide, onClose, closeButton, onPick }: ContentsProps) {
  const active = useReading(headings.map((h) => h.id));
  return (
    <nav className="toc" aria-label="สารบัญ">
      <div className="toc-head">
        <p className="kicker">สารบัญ</p>
        <button className="text-btn" type="button" onClick={onHide}>ซ่อน</button>
      </div>
      <div className="toc-sheet-head">
        <p className="kicker">สารบัญ</p>
        <button className="icon-btn" type="button" ref={closeButton} onClick={onClose} aria-label="ปิดสารบัญ"><CloseIcon /></button>
      </div>
      <ul>
        {headings.map((h) => (
          <li key={h.id} className={h.level === 3 ? 'toc-h3' : undefined}>
            <a href={`#${encodeURIComponent(h.id)}`} onClick={onPick} aria-current={h.id === active ? 'location' : undefined}>{h.text}</a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** The heading the reader is at: the last one to pass into the top 30% of the window, at first the first one. */
function useReading(ids: string[]): string | undefined {
  const [active, setActive] = useState(ids[0]);
  const key = ids.join('\n');
  useEffect(() => {
    setActive(key.split('\n')[0]);
    const observer = new IntersectionObserver(
      (entries) => entries.forEach((entry) => entry.isIntersecting && setActive(entry.target.id)),
      { rootMargin: '0px 0px -70% 0px' },
    );
    for (const id of key.split('\n')) {
      const heading = document.getElementById(id);
      if (heading) observer.observe(heading);
    }
    return () => observer.disconnect();
  }, [key]);
  return active;
}

interface SettingsProps {
  button: RefObject<HTMLButtonElement | null>;
  contentsShown: boolean;
  setContentsShown: (shown: boolean) => void;
}

/** Display settings: a switch applies at once, so the popover has no save button. */
function Settings({ button, contentsShown, setContentsShown }: SettingsProps) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  // A generated id has characters heading ids never contain, so it cannot match a heading in the note.
  const label = useId();
  useEffect(() => {
    if (!open) return;
    wrap.current?.querySelector<HTMLElement>('.switch')?.focus({ preventScroll: true });
    const onClick = (event: MouseEvent) => {
      if (!wrap.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, button]);
  return (
    <div className="pop-wrap" ref={wrap}>
      <button className="icon-btn" type="button" ref={button} onClick={() => setOpen(!open)} aria-haspopup="dialog" aria-expanded={open} aria-label="ตั้งค่าการแสดงผล" data-tip="ตั้งค่าการแสดงผล" data-tip-end="">
        <SettingsIcon />
      </button>
      {open && (
        <div className="popover" role="dialog" aria-label="ตั้งค่าการแสดงผล">
          <p className="pop-title">การแสดงผล</p>
          {/* The whole row toggles; a click on the switch reaches the row too. */}
          <div className="set-row" onClick={() => setContentsShown(!contentsShown)}>
            <span id={label}>
              <span className="set-title">สารบัญ</span>
              <span className="set-hint">แสดงข้างเนื้อหา</span>
            </span>
            <button className="switch" type="button" role="switch" aria-checked={contentsShown} aria-labelledby={label}><span /></button>
          </div>
        </div>
      )}
    </div>
  );
}
