import { loadVault, type Note } from '@kb/core';
import { useEffect, useMemo, useState } from 'react';
import { Home } from './home.tsx';
import { Missing } from './missing.tsx';
import { NotePage } from './note-page.tsx';
import { scrollAfterNavigation, useRoute } from './router.ts';
import { Shell } from './shell.tsx';
import { topicTree } from './topics.ts';
import { httpVault, watchNotes } from './vault.ts';

type Loaded = { notes: Note[]; version: number } | { error: string };

export function App() {
  const route = useRoute();
  const [loaded, setLoaded] = useState<Loaded>();

  useEffect(() => {
    let latest = 0;
    const load = async () => {
      const version = ++latest;
      try {
        const { notes } = await loadVault(httpVault);
        if (version === latest) setLoaded({ notes, version });
      } catch (error) {
        // After the first load, a failed reload keeps the notes on screen; the next change tries again.
        if (version === latest) setLoaded((current) => (current && 'notes' in current ? current : { error: String(error) }));
      }
    };
    void load();
    return watchNotes(() => void load());
  }, []);

  const notes = loaded && 'notes' in loaded ? loaded.notes : undefined;
  const tree = useMemo(() => topicTree(notes ?? []), [notes]);
  const note = route.page === 'note' ? notes?.find((n) => n.slug === route.slug) : undefined;
  const page = !notes ? undefined : route.page === 'home' ? 'home' : note ? 'note' : 'missing';

  useEffect(() => {
    if (!page) return;
    document.title = page === 'home' ? 'kb' : page === 'note' ? `${note?.frontmatter.title || note?.slug} · kb` : 'ไม่พบหน้านี้ · kb';
    scrollAfterNavigation();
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
      {page === 'home' ? <Home tree={tree} /> : note ? <NotePage tree={tree} note={note} version={loaded.version} /> : <Missing />}
    </Shell>
  );
}
