import { useEffect, useState, type MouseEvent } from 'react';

const base = import.meta.env.BASE_URL;

export type Route = { page: 'home' } | { page: 'note'; slug: string } | { page: 'missing' };

/** Home is the base path, a note is <base><slug>/, and anything else is a missing page. */
function routeOf(pathname: string): Route {
  if (!pathname.startsWith(base)) return { page: 'missing' };
  const rest = pathname.slice(base.length);
  if (rest === '') return { page: 'home' };
  const match = /^([^/]+)\/?$/.exec(rest);
  return match ? { page: 'note', slug: decodeURIComponent(match[1]) } : { page: 'missing' };
}

export const homeHref = (hash = '') => `${base}${hash && `#${hash}`}`;
export const noteHref = (slug: string) => `${base}${encodeURIComponent(slug)}/`;

const listeners = new Set<() => void>();

// The first page waits for the notes before it can scroll to a #fragment in the address.
let pendingScroll: 'hash' | 'hash-or-top' | undefined = 'hash';

export function navigate(href: string): void {
  history.pushState(null, '', href);
  pendingScroll = 'hash-or-top';
  listeners.forEach((listener) => listener());
}

/** Call once the page is on screen: scrolls to the #fragment, or to the top after a click on a link. */
export function scrollAfterNavigation(): void {
  if (pendingScroll === undefined) return;
  const id = decodeURIComponent(location.hash.slice(1));
  const target = id === '' ? null : document.getElementById(id);
  if (target) target.scrollIntoView();
  else if (pendingScroll === 'hash-or-top') window.scrollTo(0, 0);
  pendingScroll = undefined;
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => routeOf(location.pathname));
  useEffect(() => {
    const update = () => setRoute(routeOf(location.pathname));
    listeners.add(update);
    window.addEventListener('popstate', update);
    return () => {
      listeners.delete(update);
      window.removeEventListener('popstate', update);
    };
  }, []);
  return route;
}

/** For links to pages of the app: a plain click changes the page without reloading it. */
export function followLink(event: MouseEvent<HTMLAnchorElement>): void {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  navigate(event.currentTarget.href);
}
