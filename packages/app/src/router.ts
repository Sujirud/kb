import { useEffect, useState, type MouseEvent } from 'react';

const base = import.meta.env.BASE_URL;

export type Route = { page: 'home' } | { page: 'note'; slug: string } | { page: 'missing' };

/** Home is the base path, a note is <base><slug>/, and anything else is a missing page. */
function routeOf(pathname: string): Route {
  if (!pathname.startsWith(base)) return { page: 'missing' };
  const rest = pathname.slice(base.length);
  if (rest === '') return { page: 'home' };
  const slug = decoded(/^([^/]+)\/?$/.exec(rest)?.[1] ?? '');
  return slug ? { page: 'note', slug } : { page: 'missing' };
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

const listeners = new Set<() => void>();

// A #fragment can only be scrolled to once its page has loaded what it shows.
let hashPending = location.hash !== '';

function navigate(href: string): void {
  history.pushState(null, '', href);
  hashPending = location.hash !== '';
  if (!hashPending) window.scrollTo(0, 0);
  listeners.forEach((listener) => listener());
}

/** A page calls this once its content is on screen, so a link to one of its headings lands there. */
export function scrollToHash(): void {
  if (!hashPending) return;
  hashPending = false;
  const id = decoded(location.hash.slice(1));
  if (id) document.getElementById(id)?.scrollIntoView();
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
