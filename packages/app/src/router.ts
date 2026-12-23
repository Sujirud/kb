import { useEffect, useState, type MouseEvent } from 'react';

const base = import.meta.env.BASE_URL;

/** The home page's query is what the reader searches for; with none it lists the notes by topic. */
type Route = { page: 'home'; query: string } | { page: 'note'; slug: string; format?: string } | { page: 'missing' };

/**
 * Home is the base path, with ?q= while it shows search results, a note is <base><slug>/, with ?export= and a file
 * format while the reader exports it, and anything else is a missing page.
 */
function routeOf({ pathname, search }: Location): Route {
  if (!pathname.startsWith(base)) return { page: 'missing' };
  const rest = pathname.slice(base.length);
  if (rest === '') return { page: 'home', query: new URLSearchParams(search).get('q') ?? '' };
  const slug = decoded(/^([^/]+)\/?$/.exec(rest)?.[1] ?? '');
  return slug ? { page: 'note', slug, format: new URLSearchParams(search).get('export') ?? undefined } : { page: 'missing' };
}

/** A broken escape such as %E0 throws in decodeURIComponent; it names no page and no heading. */
function decoded(text: string): string | undefined {
  try {
    return decodeURIComponent(text);
  } catch {
    return undefined;
  }
}

export const homeHref = (hash = '') => `${base}${hash && `#${hash}`}`;
export const noteHref = (slug: string) => `${base}${encodeURIComponent(slug)}/`;
export const exportHref = (slug: string, format: string) => `${noteHref(slug)}?${new URLSearchParams({ export: format })}`;
export const searchHref = (query: string) => (query === '' ? base : `${base}?${new URLSearchParams({ q: query })}`);

const listeners = new Set<() => void>();

// A #fragment can only be scrolled to once its page has loaded what it shows.
let hashPending = location.hash !== '';
/** Stops holding the reader's place, while it is held. */
let letGo: (() => void) | undefined;

export function navigate(href: string): void {
  history.pushState(null, '', href);
  letGo?.();
  hashPending = location.hash !== '';
  if (!hashPending) window.scrollTo(0, 0);
  listeners.forEach((listener) => listener());
}

/**
 * Puts the query in the home page's URL as the reader types, so a reload or the back button returns to the same
 * results; it replaces the entry, since each letter is not a page to go back to.
 */
export function setQuery(query: string): void {
  history.replaceState(null, '', searchHref(query));
  listeners.forEach((listener) => listener());
}

/** A page calls this once its content is on screen, so a link to one of its headings lands there. */
export function scrollToHash(): void {
  if (!hashPending) return;
  hashPending = false;
  const id = decoded(location.hash.slice(1));
  const target = id ? document.getElementById(id) : null;
  if (target === null) return;
  target.scrollIntoView();
  const top = target.getBoundingClientRect().top;
  holdPlace(target, () => {
    const moved = target.getBoundingClientRect().top - top;
    if (moved !== 0) window.scrollBy(0, moved);
  });
}

/**
 * Runs restore, which scrolls the anchor back to where the reader sees it, whenever the page changes size while it
 * settles, such as a widget that takes its height once its document has loaded, or again for a new text size; until
 * the reader scrolls, presses a key or touches the page, or another page shows. Browsers keep the place only for a
 * change above the top of the screen, and the anchor can be lower, or grow itself.
 */
export function holdPlace(anchor: Element, restore: () => void): void {
  letGo?.();
  const observer = new ResizeObserver(() => (anchor.isConnected ? restore() : letGo?.()));
  observer.observe(document.body);
  const endings = ['wheel', 'touchstart', 'keydown', 'pointerdown', 'popstate'];
  const stop = () => {
    observer.disconnect();
    for (const type of endings) window.removeEventListener(type, stop, true);
    letGo = undefined;
  };
  for (const type of endings) window.addEventListener(type, stop, { capture: true, passive: true });
  letGo = stop;
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => routeOf(location));
  useEffect(() => {
    const update = () => setRoute(routeOf(location));
    listeners.add(update);
    window.addEventListener('popstate', update);
    return () => {
      listeners.delete(update);
      window.removeEventListener('popstate', update);
    };
  }, []);
  return route;
}

/** Whether a click on a link is a plain one, which the app handles itself; any other opens the link as browsers do. */
export function isPlainClick(event: MouseEvent): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

/** For links to pages of the app: a plain click changes the page without reloading it. */
export function followLink(event: MouseEvent<HTMLAnchorElement>): void {
  if (!isPlainClick(event)) return;
  event.preventDefault();
  navigate(event.currentTarget.href);
}
