import { titleOf, type NoteSummary } from '@kb/core';
import type { TextPiece } from '@kb/core/search';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { flushSync } from 'react-dom';
import { CloseIcon, SearchIcon } from './icons.tsx';
import { followLink, homeHref, isPlainClick, navigate, noteHref } from './router.ts';
import { loadedSearch, loadSearch, useChangeCount, type Search } from './vault.ts';

/** The search field on the screen, which "/" focuses, and whether it is the home page's. */
let onScreen: { input: HTMLInputElement; home: boolean } | undefined;

/**
 * Focuses the home page's search field, after going there from another page. The page changes before the focus,
 * within the reader's tap, as a phone opens its keyboard only for a focus that a tap or key press gives.
 */
function goToSearch(): void {
  if (!onScreen?.home) flushSync(() => navigate(homeHref()));
  onScreen?.input.focus();
}

/** For the search buttons, which are links to the home page so that one can still open in a new tab. */
export function openSearch(event: MouseEvent<HTMLAnchorElement>): void {
  if (!isPlainClick(event)) return;
  event.preventDefault();
  goToSearch();
}

/**
 * "/" focuses the search field on the screen, or the home page's, unless the reader is typing. The key under "/" on
 * an English keyboard types "ฝ" on a Thai one, so that key counts too.
 */
export function useSlashKey(): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const slash = event.key === '/' || (event.code === 'Slash' && !event.shiftKey);
      if (!slash || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented || typing(event.target)) return;
      event.preventDefault();
      if (onScreen) onScreen.input.focus();
      else goToSearch();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
}

function typing(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
}

interface FieldProps {
  value: string;
  onChange(value: string): void;
  /** The home page's field, which the search buttons go to and which shows the "/" key. */
  home: boolean;
  onFocus?(): void;
  onSubmit(input: HTMLInputElement): void;
}

/** A search field with its own clear button in place of the browser's, which not every browser draws. */
export function SearchField({ value, onChange, home, onFocus, onSubmit }: FieldProps) {
  const input = useRef<HTMLInputElement>(null);
  const register = useCallback((element: HTMLInputElement) => {
    input.current = element;
    onScreen = { input: element, home };
    return () => {
      if (onScreen?.input === element) onScreen = undefined;
    };
  }, [home]);
  const clear = () => {
    onChange('');
    input.current?.focus();
  };
  return (
    <form
      className={`field home-search${value === '' ? '' : ' has-value'}`}
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        if (input.current) onSubmit(input.current);
      }}
    >
      <SearchIcon />
      <input
        ref={register}
        type="search"
        name="q"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onFocus={onFocus}
        placeholder="ค้นหา เช่น handshake"
        aria-label="ค้นหาโน้ต"
        aria-keyshortcuts={home ? '/' : undefined}
        autoComplete="off"
      />
      <button className="icon-btn clear" type="button" onClick={clear} aria-label="ล้างคำค้น"><CloseIcon /></button>
      {home && <kbd aria-hidden="true">/</kbd>}
    </form>
  );
}

/** A note that a search found, with the words of the query marked in its title, summary and excerpt. */
interface Found {
  note: NoteSummary;
  title: TextPiece[];
  summary: TextPiece[];
  excerpt: TextPiece[];
}

type Searched = { loading: true } | { error: string } | { found: Found[] };

/**
 * The notes that match the query, from the note list, so drafts show as they do there. Search loads once
 * `wanted` turns true, which is before the first query, and again after a change; until it has loaded, the last
 * results stay.
 */
export function useSearch(query: string, notes: NoteSummary[], wanted: boolean): Searched {
  const changes = useChangeCount();
  const [loaded, setLoaded] = useState<Search | { error: string } | undefined>(() => loadedSearch(changes));
  // After a failure each new query tries again.
  const retry = loaded && 'error' in loaded ? query : '';
  useEffect(() => {
    if (!wanted) return;
    let current = true;
    loadSearch(changes).then(
      (search) => current && setLoaded(search),
      (error: unknown) => current && setLoaded({ error: String(error) }),
    );
    return () => {
      current = false;
    };
  }, [wanted, changes, retry]);

  return useMemo(() => {
    if (loaded === undefined) return { loading: true };
    if ('error' in loaded) return loaded;
    const { core, index } = loaded;
    const byPath = new Map(notes.map((note) => [note.path, note]));
    const found = core.search(index, query).flatMap((hit) => {
      const note = byPath.get(hit.path);
      if (note === undefined) return [];
      const title = core.highlight(titleOf(note), query);
      return [{ note, title, summary: core.highlight(note.frontmatter.summary, query), excerpt: core.excerpt(index, hit.path, query) }];
    });
    return { found };
  }, [loaded, notes, query]);
}

/** What the search did, for the live region that screen readers announce from. */
export function SearchStatus({ query, searched }: { query: string; searched: Searched }) {
  if ('loading' in searched) return <p className="loading-line"><span className="spin" aria-hidden="true" />กำลังเตรียมการค้นหา</p>;
  if ('error' in searched) return <p className="results-head">ค้นหาไม่ได้: {searched.error}</p>;
  if (searched.found.length === 0) {
    return (
      <div className="empty">
        <p className="empty-title">ไม่พบโน้ตที่ตรงกับ “{query}”</p>
        <p>ลองคำที่สั้นลง คำพ้องความหมาย หรือสะกดเป็นภาษาอังกฤษ</p>
      </div>
    );
  }
  return <p className="results-head"><span>พบ {searched.found.length} โน้ตสำหรับ “{query}”</span></p>;
}

export function SearchResults({ found }: { found: Found[] }) {
  return (
    <ul className="note-list result-list">
      {found.map(({ note, title, summary, excerpt }) => (
        <li key={note.path}>
          <a href={noteHref(note.slug)} onClick={followLink}>
            <span className="nl-title">
              <Marked pieces={title} />
              {note.frontmatter.draft && <span className="badge badge-draft">draft</span>}
            </span>
            {note.topics.length > 0 && (
              <span className="nl-where">
                {note.topics.map((name, i) => (
                  <Fragment key={i}>
                    {i > 0 && <span className="path-sep" aria-hidden="true">/</span>}
                    <span>{name}</span>
                  </Fragment>
                ))}
              </span>
            )}
            {summary.length > 0 && <span className="nl-sum"><Marked pieces={summary} /></span>}
            {excerpt.length > 0 && <span className="nl-snip"><Marked pieces={excerpt} /></span>}
          </a>
        </li>
      ))}
    </ul>
  );
}

function Marked({ pieces }: { pieces: TextPiece[] }) {
  return pieces.map((piece, i) => (piece.match ? <mark key={i}>{piece.text}</mark> : <Fragment key={i}>{piece.text}</Fragment>));
}
