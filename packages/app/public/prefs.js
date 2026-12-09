// Applies the reader's saved display preferences to <html> before the first paint, so a page never
// flashes the wrong theme. useRootPref in src/prefs.ts reads them from there and saves changes under the same keys.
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
}
