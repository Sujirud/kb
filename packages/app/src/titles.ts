import type { NoteSummary } from '@kb/core';

// The app sets these as it changes pages, and kb site writes them into each page, so a shared link shows the same title.
export const HOME_TITLE = 'kb';
export const MISSING_TITLE = 'ไม่พบหน้านี้ · kb';
export const noteTitle = (note: NoteSummary) => `${note.frontmatter.title || note.slug} · kb`;
