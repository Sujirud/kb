import { linkIndex, titleOf, type Heading, type Note, type NoteSummary } from '@kb/core';
import { Fragment, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { CloseIcon, SettingsIcon, TocIcon } from './icons.tsx';
import { NoteBody } from './markdown.tsx';
import { NoteList } from './note-list.tsx';
import { useMedia, useRootPref } from './prefs.ts';
import { followLink, holdPlace, homeHref, scrollToHash, searchHref } from './router.ts';
import { BarTools } from './shell.tsx';
import { Stepper } from './stepper.tsx';
import { anchorOf, sections, type Folder } from './topics.ts';
import { loadBacklinks, loadNote, useChangeCount, useRevision } from './vault.ts';

/** Below this width the contents leave the side of the note and open as a sheet from the bottom. */
const SHEET = '(max-width: 1179px)';

/** The reader's text sizes in percent; public/prefs.js and styles.css list the same ones. */
const TEXT_SIZES = ['80', '90', '100', '110', '120'] as const;
type TextSize = (typeof TEXT_SIZES)[number];
/** Whether the contents sit beside the note on a wide screen; the sheet on narrower ones opens either way. */
type ContentsPlace = 'shown' | 'hidden';

/** The head comes from the note list at once; the body follows when the note file has loaded, and then its backlinks. */
export function NotePage({ tree, notes, summary: listed }: { tree: Folder; notes: NoteSummary[]; summary: NoteSummary }) {
  const loaded = useNote(listed.path);
  const note = loaded && 'note' in loaded ? loaded.note : undefined;
  const links = useMemo(() => linkIndex(notes), [notes]);
  const { summary, tags, draft } = listed.frontmatter;
  const contents = (note?.headings ?? []).filter((h) => h.level <= 3);
  const hasContents = contents.filter((h) => h.level === 2).length >= 2;

  const sheet = useMedia(SHEET);
  const [, setContentsPlace] = useRootPref<ContentsPlace>('toc', 'shown');
  const [sheetOpen, setSheetOpen] = useState(false);
  const settingsButton = useRef<HTMLButtonElement>(null);
  const sheetButton = useRef<HTMLButtonElement>(null);
  const sheetClose = useRef<HTMLButtonElement>(null);

  useEffect(() => setSheetOpen(false), [listed.slug, sheet]);

  // After every render, since a link to a heading of this note changes the URL and not the note.
  useEffect(() => {
    if (note) scrollToHash();
  });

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
    setContentsPlace('hidden');
    settingsButton.current?.focus();
  };

  const gridClass = !hasContents ? ' no-toc' : sheet && sheetOpen ? ' toc-sheet-open' : '';
  return (
    <div className={`note-grid${gridClass}`}>
      <BarTools>
        {hasContents && sheet && (
          <button className="icon-btn" type="button" ref={sheetButton} onClick={() => setSheetOpen(true)} aria-label="สารบัญ" data-tip="สารบัญ" data-tip-end="" aria-expanded={sheetOpen}>
            <TocIcon />
          </button>
        )}
        <Settings button={settingsButton} contentsBeside={hasContents && !sheet} />
      </BarTools>
      <main className="note" tabIndex={-1}>
        <header className="note-head">
          {listed.topics.length > 0 && <Crumbs tree={tree} names={listed.topics} />}
          <h1 className="note-title">
            {titleOf(listed)}
            {draft && <span className="badge badge-draft">draft</span>}
          </h1>
          {summary && <p className="summary">{summary}</p>}
          {tags.length > 0 && (
            <div className="meta">{tags.map((tag) => <a className="tag" key={tag} href={searchHref(tag)} onClick={followLink}>{tag}</a>)}</div>
          )}
        </header>
        {note && <NoteBody note={note} notes={links} />}
        {loaded && 'error' in loaded && <div className="prose"><p>โหลดเนื้อหาไม่สำเร็จ: {loaded.error}</p></div>}
        {note && <Backlinks slug={listed.slug} notes={notes} />}
      </main>
      {hasContents && (
        <Contents headings={contents} onHide={hideContents} onClose={closeSheet} closeButton={sheetClose} onPick={() => setSheetOpen(false)} />
      )}
      {sheet && sheetOpen && <div className="scrim" onClick={closeSheet} />}
    </div>
  );
}

/** The notes that link here, if any, loaded again on every change, since a change to any note can add or take one away. */
function Backlinks({ slug, notes }: { slug: string; notes: NoteSummary[] }) {
  const changes = useChangeCount();
  const [shown, setShown] = useState<{ slug: string; paths: string[] }>();
  const id = useId();
  useEffect(() => {
    let current = true;
    // A failed load keeps the list on screen; the next change tries again.
    loadBacklinks(slug).then((paths) => current && setShown({ slug, paths }), () => undefined);
    return () => {
      current = false;
    };
  }, [slug, changes]);
  const paths = shown?.slug === slug ? shown.paths : [];
  const list = paths.flatMap((path) => notes.find((n) => n.path === path) ?? []);
  if (list.length === 0) return null;
  return (
    <section className="backlinks" aria-labelledby={id}>
      <h2 id={id}>โน้ตที่ลิงก์มาที่นี่</h2>
      <NoteList notes={list} />
    </section>
  );
}

/** The parsed note at that path, loaded again when its file changes; the shown note stays until the new one is ready. */
function useNote(path: string): { note: Note } | { error: string } | undefined {
  const revision = useRevision(path);
  const [state, setState] = useState<{ path: string; result: { note: Note } | { error: string } }>();
  useEffect(() => {
    let current = true;
    loadNote(path, revision).then(
      (note) => current && setState({ path, result: { note } }),
      // A failed reload keeps the note on screen; a note that is gone leaves the list on the next change.
      (error: unknown) => current && setState((shown) => (shown?.path === path && 'note' in shown.result ? shown : { path, result: { error: String(error) } })),
    );
    return () => {
      current = false;
    };
  }, [path, revision]);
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
  // A folder below the topic that holds no note directly has no heading of its own, so it leads to the first one under it.
  const target = (f: Folder) => anchorOf(f.path.length === 1 ? f : sections(f)[0]);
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
  /** Whether this note has contents that can sit beside it, so the box offers to hide them. */
  contentsBeside: boolean;
}

/**
 * Display settings. Every change applies at once and the popover stays open, so the reader sees the note
 * change behind it, and there is no save button.
 */
function Settings({ button, contentsBeside }: SettingsProps) {
  const [open, setOpen] = useState(false);
  const [textSize, setTextSize] = useRootPref<TextSize>('text-size', '100');
  const [contentsPlace, setContentsPlace] = useRootPref<ContentsPlace>('toc', 'shown');
  const wrap = useRef<HTMLDivElement>(null);
  // Generated ids have characters heading ids never contain, so they cannot match a heading in the note.
  const sizeLabel = useId();
  const contentsLabel = useId();
  const size = TEXT_SIZES.indexOf(textSize);
  const restorePlace = useRef<() => void>(undefined);
  const step = (by: -1 | 1) => {
    restorePlace.current = readingPlace();
    setTextSize(TEXT_SIZES[size + by]);
  };
  // Scroll back only after React has rendered the new size: when the page scrolled before the popover
  // re-rendered, Safari on iOS went on showing the old value.
  useLayoutEffect(() => {
    restorePlace.current?.();
    restorePlace.current = undefined;
  }, [textSize]);
  useEffect(() => {
    if (!open) return;
    wrap.current?.querySelector<HTMLElement>('.popover button')?.focus({ preventScroll: true });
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
          <div className="set-row">
            <span className="set-title" id={sizeLabel}>ขนาดตัวอักษร</span>
            <Stepper labelledBy={sizeLabel} value={`${textSize}%`} canDecrease={size > 0} canIncrease={size < TEXT_SIZES.length - 1} onStep={step} decreaseLabel="ลดขนาดตัวอักษร" increaseLabel="เพิ่มขนาดตัวอักษร" />
          </div>
          {contentsBeside && (
            // The whole row toggles; a click on the switch reaches the row too.
            <div className="set-row set-switch" onClick={() => setContentsPlace(contentsPlace === 'shown' ? 'hidden' : 'shown')}>
              <span id={contentsLabel}>
                <span className="set-title">สารบัญ</span>
                <span className="set-hint">แสดงข้างเนื้อหา</span>
              </span>
              <button className="switch" type="button" role="switch" aria-checked={contentsPlace === 'shown'} aria-labelledby={contentsLabel}><span /></button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Notes where the reader is, before the note's text changes size, and returns what scrolls back there after and
 * holds that place while the page settles, such as a widget that takes its new height a moment later.
 * The anchor is the innermost box in the note column that reaches below the top bar, whatever element draws
 * it, and the same fraction of it stays at the bar's edge, so the reader keeps their place even inside a long
 * paragraph.
 */
function readingPlace(): () => void {
  const edge = document.querySelector('.bar')?.getBoundingClientRect().bottom ?? 0;
  const column = document.querySelector('main.note');
  if (!column) return () => {};
  let anchor: Element = column;
  for (;;) {
    // Inline boxes flow inside the box that holds them, and a box that is not drawn has no height.
    const inner = [...anchor.children].find((child) => child.getBoundingClientRect().bottom > edge && getComputedStyle(child).display !== 'inline');
    if (!inner) break;
    anchor = inner;
  }
  const before = anchor.getBoundingClientRect();
  const fraction = Math.max(0, (edge - before.top) / before.height);
  const restore = () => {
    const after = anchor.getBoundingClientRect();
    window.scrollBy({ top: after.top + fraction * after.height - (before.top + fraction * before.height), behavior: 'instant' });
  };
  return () => {
    restore();
    holdPlace(anchor, restore);
  };
}
