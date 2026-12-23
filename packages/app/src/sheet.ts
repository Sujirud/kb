import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

/**
 * A panel that slides over the page from a side, such as the contents on a phone. Focus goes to the button in it that
 * closes it, and `close`, which Escape calls too, gives it back to the button that opened it. `setOpen(false)` moves no
 * focus, for a reader who goes somewhere from the panel.
 */
export function useSheet() {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const closer = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => {
    // The page under the panel may take no focus until the panel is gone.
    flushSync(() => setOpen(false));
    opener.current?.focus();
  }, []);
  useEffect(() => {
    if (!open) return;
    closer.current?.focus();
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && close();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, close]);
  return { open, setOpen, close, opener, closer };
}
