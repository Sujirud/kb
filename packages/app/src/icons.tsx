// Icons are decorative: the button around each one carries the name.
const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

export const SidebarIcon = () => (
  <svg viewBox="0 0 24 24" {...stroke} aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" /></svg>
);
export const MenuIcon = () => (
  <svg viewBox="0 0 24 24" {...stroke} aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
);
export const CloseIcon = () => (
  <svg viewBox="0 0 24 24" {...stroke} aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
);
export const SearchIcon = () => (
  <svg viewBox="0 0 24 24" {...stroke} aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
);
export const TocIcon = () => (
  <svg viewBox="0 0 24 24" {...stroke} aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" /></svg>
);
export const SettingsIcon = () => (
  <svg viewBox="0 0 24 24" {...stroke} aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></svg>
);
export const MoonIcon = () => (
  <svg viewBox="0 0 24 24" {...stroke} aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5Z" /></svg>
);
export const SunIcon = () => (
  <svg viewBox="0 0 24 24" {...stroke} aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
);
export const ArrowLeftIcon = () => (
  <svg viewBox="0 0 24 24" {...stroke} aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6" /></svg>
);
export const MoreIcon = () => (
  <svg viewBox="0 0 24 24" {...stroke} strokeWidth={4} aria-hidden="true"><path d="M5 12h.01M12 12h.01M19 12h.01" /></svg>
);
export const DownloadIcon = () => (
  <svg viewBox="0 0 24 24" {...stroke} aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></svg>
);
export const FileIcon = () => (
  <svg viewBox="0 0 24 24" {...stroke} aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5" /></svg>
);
export const BackIcon = () => (
  <svg viewBox="0 0 24 24" {...stroke} aria-hidden="true"><path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></svg>
);
export const ResetIcon = () => (
  <svg viewBox="0 0 24 24" {...stroke} aria-hidden="true"><path d="M4 4v5h5M4.6 9A8.5 8.5 0 1 1 3.5 13" /></svg>
);
export const ErrorIcon = () => (
  <svg viewBox="0 0 24 24" {...stroke} aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v6M12 16.5h.01" /></svg>
);
export const ChevronIcon = () => (
  <svg className="chev" viewBox="0 0 24 24" {...stroke} aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
);
