import { useEffect, useState } from 'react';

/** A choice the reader made, kept across visits in localStorage when the browser allows it. */
export function usePref(key: string): [boolean, (value: boolean) => void] {
  const [value, setValue] = useState(() => {
    try {
      return localStorage.getItem(key) === 'true';
    } catch {
      return false;
    }
  });
  const set = (next: boolean) => {
    setValue(next);
    try {
      localStorage.setItem(key, String(next));
    } catch {
      // The choice then lasts until the page closes.
    }
  };
  return [value, set];
}

/**
 * A display preference that CSS reads from a data attribute on <html>. public/prefs.js sets the saved value
 * before the first paint; this keeps the attribute and the saved value in step after a change.
 */
export function useRootPref<T extends string>(name: string, fallback: T): [T, (value: T) => void] {
  const root = document.documentElement;
  const [value, setValue] = useState(() => (root.getAttribute(`data-${name}`) as T | null) ?? fallback);
  const set = (next: T) => {
    root.setAttribute(`data-${name}`, next);
    setValue(next);
    try {
      localStorage.setItem(`kb-${name}`, next);
    } catch {
      // The choice then lasts until the page closes.
    }
  };
  return [value, set];
}

export function useMedia(query: string): boolean {
  const [matches, setMatches] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const list = matchMedia(query);
    const update = () => setMatches(list.matches);
    list.addEventListener('change', update);
    return () => list.removeEventListener('change', update);
  }, [query]);
  return matches;
}
