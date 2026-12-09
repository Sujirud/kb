// Runs before the first paint, so a page in dark mode never flashes light. The app keeps the same key.
{
  let theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  try {
    const saved = localStorage.getItem('kb-theme');
    if (saved === 'light' || saved === 'dark') theme = saved;
  } catch {
    // Storage can be blocked; the system setting still applies.
  }
  document.documentElement.dataset.theme = theme;
}
