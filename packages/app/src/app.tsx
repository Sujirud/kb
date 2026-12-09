import type { NoteSummary } from '@kb/core';
import { useEffect, useMemo, useState } from 'react';
import { Home } from './home.tsx';
import { Missing } from './missing.tsx';
import { NotePage } from './note-page.tsx';
import { useRoute } from './router.ts';
import { Shell } from './shell.tsx';
import { HOME_TITLE, MISSING_TITLE, noteTitle } from './titles.ts';
import { topicTree } from './topics.ts';
import { live, loadNoteList, watchNotes } from './vault.ts';

type Loaded = { notes: NoteSummary[]; version: number } | { error: string };

export function App() {
  const route = useRoute();
  const [loaded, setLoaded] = useState<Loaded>();

  useEffect(() => {
    let latest = 0;
    const load = async () => {
      const version = ++latest;
      try {
        const notes = await loadNoteList();
        if (version === latest) setLoaded({ notes, version });
      } catch (error) {
        // After the first load, a failed reload keeps the notes on screen; the next change tries again.
        if (version === latest) setLoaded((current) => (current && 'notes' in current ? current : { error: String(error) }));
      }
    };
    void load();
    return live ? watchNotes(() => void load()) : undefined;
  }, []);

  const notes = loaded && 'notes' in loaded ? loaded.notes : undefined;
  const tree = useMemo(() => topicTree(notes ?? []), [notes]);
  const note = route.page === 'note' ? notes?.find((n) => n.slug === route.slug) : undefined;
  const page = !notes ? undefined : route.page === 'home' ? 'home' : note ? 'note' : 'missing';

  useEffect(() => {
    if (page) document.title = page === 'home' ? HOME_TITLE : note ? noteTitle(note) : MISSING_TITLE;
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
  return (
    <Shell tree={tree} home={page === 'home'} current={note && { slug: note.slug, folders: note.path.split('/').slice(1, -2) }}>
      {page === 'home' ? <Home tree={tree} /> : note ? <NotePage tree={tree} summary={note} version={loaded.version} /> : <Missing />}
    </Shell>
  );
}
