import { titleOf, type NoteSummary } from '@kb/core';
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { ChevronIcon, CloseIcon, MenuIcon, MoonIcon, SearchIcon, SidebarIcon, SunIcon } from './icons.tsx';
import { DraftBadge } from './note-list.tsx';
import { useMedia, usePref, useRootPref } from './prefs.ts';
import { followLink, homeHref, noteHref } from './router.ts';
import { openSearch, useSlashKey } from './search.tsx';
import type { Folder } from './topics.ts';

/** Below this width the sidebar is a drawer over the page. */
const NARROW = '(max-width: 899px)';

interface ShellProps {
  tree: Folder;
  /** The note on screen, whose topic folders the sidebar opens. */
  current?: NoteSummary;
  /** The home page has the logo as its heading, so the bar leaves it out. */
  home: boolean;
  children: ReactNode;
}

const Slots = createContext<{ tools: HTMLElement | null; end: HTMLElement | null }>({ tools: null, end: null });

/** Puts a page's own buttons in the top bar, before the theme button, or at its end. */
export function BarTools({ end = false, children }: { end?: boolean; children: ReactNode }) {
  const slots = useContext(Slots);
  const slot = end ? slots.end : slots.tools;
  return slot && createPortal(children, slot);
}

/**
 * The sidebar with every note, the top bar, and the page in between.
 * It stays mounted from page to page, so the folders the reader opened and the sidebar's scroll stay put.
 */
export function Shell({ tree, current, home, children }: ShellProps) {
  const narrow = useMedia(NARROW);
  const [hidden, setHidden] = usePref('kb-sidebar-hidden');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [tools, setTools] = useState<HTMLElement | null>(null);
  const [end, setEnd] = useState<HTMLElement | null>(null);
  const slots = useMemo(() => ({ tools, end }), [tools, end]);
  const bar = useRef<HTMLElement>(null);
  const barButton = useRef<HTMLButtonElement>(null);
  const sidebarButton = useRef<HTMLButtonElement>(null);
  const sidebar = useRef<HTMLElement>(null);
  // The button that hides or shows the sidebar disappears, so focus moves to the one that takes its place.
  const focusAfterToggle = useRef<HTMLButtonElement | null>(null);
  useSlashKey();

  useEffect(() => setDrawerOpen(false), [current?.slug]);

  useEffect(() => {
    focusAfterToggle.current?.focus();
    focusAfterToggle.current = null;
  }, [hidden]);

  useEffect(() => {
    if (!drawerOpen) return;
    sidebarButton.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setDrawerOpen(false);
      barButton.current?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  useLayoutEffect(() => {
    sidebar.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest' });
  }, [current?.slug]);

  const sidebarShown = narrow ? drawerOpen : !hidden;
  const closeDrawer = () => {
    setDrawerOpen(false);
    barButton.current?.focus();
  };
  const showSidebar = () => {
    if (narrow) return setDrawerOpen(true);
    focusAfterToggle.current = sidebarButton.current;
    setHidden(false);
  };
  const hideSidebar = () => {
    if (narrow) return closeDrawer();
    focusAfterToggle.current = barButton.current;
    setHidden(true);
  };
  const barLabel = narrow ? 'เปิดรายการโน้ต' : 'แสดงแถบข้าง';
  const search = (event: MouseEvent<HTMLAnchorElement>) => {
    openSearch(event);
    // The drawer would cover the field on the home page; a click that opens a new tab leaves it open.
    if (event.defaultPrevented) setDrawerOpen(false);
  };

  return (
    <div className={`app${sidebarShown ? '' : ' sb-closed'}${narrow && drawerOpen ? ' sb-open' : ''}`}>
      <SkipLink />
      <aside className="sidebar" aria-label="รายการโน้ต" ref={sidebar}>
        <div className="sb-head">
          <a className="logo" href={homeHref()} onClick={followLink} aria-label="kb หน้าแรก">kb<b>.</b></a>
          <button className="icon-btn" type="button" ref={sidebarButton} onClick={hideSidebar} aria-label={narrow ? 'ปิดรายการโน้ต' : 'ซ่อนแถบข้าง'}>
            {narrow ? <CloseIcon /> : <SidebarIcon />}
          </button>
        </div>
        <a className="sb-search" href={homeHref()} onClick={search} aria-keyshortcuts="/"><SearchIcon /><span>ค้นหา</span><kbd aria-hidden="true">/</kbd></a>
        <Tree tree={tree} current={current} />
      </aside>
      {narrow && drawerOpen && <div className="scrim" onClick={closeDrawer} />}
      <div className="main">
        <header className="bar" ref={bar}>
          {!sidebarShown || narrow ? (
            <button className="icon-btn" type="button" ref={barButton} onClick={showSidebar} aria-label={barLabel} data-tip={barLabel} data-tip-start="" aria-expanded={sidebarShown}>
              {narrow ? <MenuIcon /> : <SidebarIcon />}
            </button>
          ) : null}
          {!home && (!sidebarShown || narrow) && <a className="logo" href={homeHref()} onClick={followLink} aria-label="kb หน้าแรก">kb<b>.</b></a>}
          <span className="spacer" />
          {narrow && <a className="icon-btn" href={homeHref()} onClick={search} aria-label="ค้นหา" data-tip="ค้นหา" data-tip-end=""><SearchIcon /></a>}
          <span className="bar-tools" ref={setTools} />
          <ThemeButton bar={bar} />
          <span className="bar-tools" ref={setEnd} />
        </header>
        <Slots.Provider value={slots}>{children}</Slots.Provider>
      </div>
    </div>
  );
}

/** The first stop of the Tab key on every page. */
export function SkipLink() {
  return <a className="skip-link" href="#" onClick={skipToMain}>ข้ามไปที่เนื้อหา</a>;
}

// Focuses the page's main element without a #fragment, which could match a heading id in a note.
function skipToMain(event: MouseEvent<HTMLAnchorElement>): void {
  event.preventDefault();
  document.querySelector('main')?.focus();
}

function Tree({ tree, current }: { tree: Folder; current?: NoteSummary }) {
  return (
    <nav className="tree" aria-label="โน้ตทั้งหมด">
      <p className="kicker">หัวข้อ</p>
      {tree.folders.map((folder) => <FolderItem key={folder.name} folder={folder} current={current} />)}
      {tree.notes.length > 0 && (
        <ul className="tree-root">{tree.notes.map((note) => <NoteItem key={note.path} note={note} current={current} />)}</ul>
      )}
    </nav>
  );
}

function FolderItem({ folder, current }: { folder: Folder; current?: NoteSummary }) {
  const details = useRef<HTMLDetailsElement>(null);
  const holdsCurrent = current !== undefined && folder.path.every((name, i) => current.topics[i] === name);
  // Opened here rather than through the open prop, so folders the reader opened stay open on the next page.
  useLayoutEffect(() => {
    if (holdsCurrent && details.current) details.current.open = true;
  }, [holdsCurrent]);
  return (
    <details ref={details}>
      <summary>
        <ChevronIcon />
        <span className="tree-name">{folder.name}</span>
        <span className="count">{folder.count}</span>
      </summary>
      <ul>
        {folder.folders.map((child) => <li key={child.name}><FolderItem folder={child} current={current} /></li>)}
        {folder.notes.map((note) => <NoteItem key={note.path} note={note} current={current} />)}
      </ul>
    </details>
  );
}

function NoteItem({ note, current }: { note: NoteSummary; current?: NoteSummary }) {
  return (
    <li>
      <a href={noteHref(note.slug)} onClick={followLink} aria-current={note.slug === current?.slug ? 'page' : undefined}>
        {titleOf(note)}
        {note.frontmatter.draft && <DraftBadge />}
      </a>
    </li>
  );
}

export function ThemeButton({ bar }: { bar: RefObject<HTMLElement | null> }) {
  const [theme, setTheme] = useRootPref<'light' | 'dark'>('theme', 'light');
  const dark = theme === 'dark';
  const toggle = (event: MouseEvent<HTMLButtonElement>) => {
    setTheme(dark ? 'light' : 'dark');
    if (bar.current) retintStatusBar(bar.current, event.currentTarget);
  };
  return (
    <button className="icon-btn" type="button" onClick={toggle} aria-label={dark ? 'เปลี่ยนเป็นโหมดสว่าง' : 'เปลี่ยนเป็นโหมดมืด'} data-tip={dark ? 'โหมดสว่าง' : 'โหมดมืด'} data-tip-end="">
      {dark ? <SunIcon /> : <MoonIcon />}
    </button>
  );
}

/**
 * Safari on iOS colours the status bar from a fixed bar at the top of the screen as that bar appears, and keeps
 * the colour while the bar stays, so after a theme change the bar leaves the page for one frame and Safari takes
 * its new colour as it comes back. Leaving takes focus from the button in the bar, which gets it back.
 */
function retintStatusBar(bar: HTMLElement, button: HTMLButtonElement): void {
  const focused = document.activeElement === button;
  bar.style.display = 'none';
  // The first frame draws the page without the bar, the second with it.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    bar.style.display = '';
    if (focused) button.focus({ preventScroll: true });
  }));
}
