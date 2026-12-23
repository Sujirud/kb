import type { NoteSummary } from '@kb/core';
import { useEffect, useMemo, useState } from 'react';
import { ExportPage } from './export-page.tsx';
import { FORMATS } from './exporters/index.ts';
import { Home } from './home.tsx';
import { Missing } from './missing.tsx';
import { NotePage } from './note-page.tsx';
import { useRoute } from './router.ts';
import { Shell } from './shell.tsx';
import { exportTitle, HOME_TITLE, MISSING_TITLE, noteTitle } from './titles.ts';
import { topicTree } from './topics.ts';
import { live, loadNoteList, useChangeCount, watchNotes } from './vault.ts';

type Loaded = { notes: NoteSummary[] } | { error: string };

export function App() {
  const route = useRoute();
  const [loaded, setLoaded] = useState<Loaded>();
  const changes = useChangeCount();

  useEffect(() => (live ? watchNotes() : undefined), []);
  // Any change can add, move or rename a note, so every batch loads the list again.
  useEffect(() => {
    let current = true;
    loadNoteList().then(
      (notes) => current && setLoaded({ notes }),
      // After the first load, a failed reload keeps the notes on screen; the next change tries again.
      (error: unknown) => current && setLoaded((shown) => (shown && 'notes' in shown ? shown : { error: String(error) })),
    );
    return () => {
      current = false;
    };
  }, [changes]);

  const notes = loaded && 'notes' in loaded ? loaded.notes : undefined;
  const tree = useMemo(() => topicTree(notes ?? []), [notes]);
  const note = route.page === 'note' ? notes?.find((n) => n.slug === route.slug) : undefined;
  const format = route.page === 'note' && route.format !== undefined && Object.hasOwn(FORMATS, route.format) ? route.format : undefined;
  const page = !notes ? undefined : route.page === 'home' ? 'home' : note ? 'note' : 'missing';

  useEffect(() => {
    if (page) document.title = page === 'home' ? HOME_TITLE : !note ? MISSING_TITLE : format ? exportTitle(note, FORMATS[format].label) : noteTitle(note);
  });

  if (loaded && 'error' in loaded) {
    return (
      <main className="home">
        <h1 className="home-title">โหลดโน้ตไม่สำเร็จ</h1>
        <p className="home-sub">{loaded.error}</p>
      </main>
    );
  }
  if (!loaded) return null;
  if (note && format) return <ExportPage key={`${note.path} ${format}`} summary={note} notes={notes!} format={format} />;
  return (
    <Shell tree={tree} home={page === 'home'} current={note}>
      {route.page === 'home' ? <Home tree={tree} notes={notes!} query={route.query} /> : note ? <NotePage tree={tree} notes={notes!} summary={note} /> : <Missing />}
    </Shell>
  );
}
