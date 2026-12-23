import type { z } from '@kb/core';
import { useEffect, useState, useSyncExternalStore } from 'react';

/** A layout choice that React applies itself, kept across visits in localStorage when the browser allows it. */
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

/** Choices kept across visits as JSON; ones that no longer fit the schema give way to its defaults, which `{}` gives. */
export function useChoices<S extends z.ZodType>(key: string, schema: S): [z.output<S>, (value: z.output<S>) => void] {
  const [value, setValue] = useState<z.output<S>>(() => {
    try {
      return schema.parse(JSON.parse(localStorage.getItem(key) ?? '{}'));
    } catch {
      return schema.parse({});
    }
  });
  const set = (next: z.output<S>) => {
    setValue(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // The choices then last until the page closes.
    }
  };
  return [value, set];
}

const rootPrefChanged = new Set<() => void>();
const onRootPrefChange = (listener: () => void) => {
  rootPrefChanged.add(listener);
  return () => {
    rootPrefChanged.delete(listener);
  };
};

/** The value of a display preference now, for code outside React that must follow it. */
export function rootPref<T extends string>(name: string, fallback: T): T {
  return (document.documentElement.getAttribute(`data-${name}`) as T | null) ?? fallback;
}

/**
 * A display preference that CSS reads from a data attribute on <html>. public/prefs.js sets the saved value
 * before the first paint; this changes the attribute and the saved value together, and every component that
 * reads the preference renders the change.
 */
export function useRootPref<T extends string>(name: string, fallback: T): [T, (value: T) => void] {
  const root = document.documentElement;
  const value = useSyncExternalStore(onRootPrefChange, () => rootPref(name, fallback));
  const set = (next: T) => {
    root.setAttribute(`data-${name}`, next);
    for (const listener of rootPrefChanged) listener();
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
