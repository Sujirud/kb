// Applies the reader's saved display preferences to <html> before the first paint, so a page never
// flashes the wrong theme or jumps to another text size. useRootPref in src/prefs.ts reads them from
// there and saves changes under the same keys.
{
  const saved = (name, values, fallback) => {
    try {
      const value = localStorage.getItem(`kb-${name}`);
      if (values.includes(value)) return value;
    } catch {
      // Storage can be blocked; the default applies.
    }
    return fallback;
  };
  const prefer = (name, values, fallback) => document.documentElement.setAttribute(`data-${name}`, saved(name, values, fallback));

  prefer('theme', ['light', 'dark'], matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  // The reader's text size in percent; styles.css and TEXT_SIZES in src/note-page.tsx list the same ones.
  prefer('text-size', ['90', '100', '110', '125', '140'], '100');
  // Whether the contents sit beside a note on a wide screen.
  prefer('toc', ['shown', 'hidden'], 'shown');
}
