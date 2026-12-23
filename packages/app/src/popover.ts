import { useEffect, useRef, useState, type RefObject } from 'react';

/**
 * A box that a button opens, inside an element that holds both: focus goes to the first thing in it, a click anywhere
 * else closes it, and so does Escape, which gives focus back to the button.
 */
export function usePopover(button: RefObject<HTMLElement | null>): { open: boolean; setOpen: (open: boolean) => void; wrap: RefObject<HTMLDivElement | null> } {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    wrap.current?.querySelector<HTMLElement>('.popover button')?.focus({ preventScroll: true });
    const onClick = (event: MouseEvent) => {
      // By its path, since what was clicked may have left the page already, as a row that gives way to another menu does.
      if (!event.composedPath().includes(wrap.current!)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, button]);
  return { open, setOpen, wrap };
}
