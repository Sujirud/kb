import type { ComponentData, Picture, PictureProps, Theme, ViewProps } from '@kb/core';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { draw, drawnFor, type Drawing, type Failure } from './draw.ts';
import './mermaid.css';
import { drawForPaper } from './paper.ts';

/** Draws a note's diagrams before it shows: a diagram drawn later would push the text below it down. */
export async function prepare(uses: ComponentData<Record<string, never>, string>[], theme: Theme): Promise<void> {
  await Promise.all(uses.map((use) => draw(use.children, theme)));
}

export function picture({ data }: PictureProps<Record<string, never>, string>): Promise<Picture> {
  return drawForPaper(data.children);
}

export default function Mermaid({ data, theme, errorBox }: ViewProps<Record<string, never>, string, ReactNode>) {
  const result = useDrawing(data.children, theme);
  if (result === undefined) return null;
  if (!('svg' in result)) return errorBox({ title: 'แผนภาพแสดงไม่ได้', message: result.message, line: result.line });
  return <Figure drawing={result} />;
}

/** The diagram drawn for the theme; while another theme's drawing is redrawn, the one shown before stays. */
function useDrawing(source: string, theme: Theme): Drawing | Failure | undefined {
  const ready = drawnFor(source, theme);
  const [shown, setShown] = useState(ready);
  useEffect(() => {
    if (ready !== undefined) return;
    let current = true;
    void draw(source, theme).then((result) => current && setShown(result));
    return () => {
      current = false;
    };
  }, [source, theme, ready]);
  return ready ?? shown;
}

function Figure({ drawing }: { drawing: Drawing }) {
  const scroller = useRef<HTMLDivElement>(null);
  const hint = useRef<HTMLParagraphElement>(null);
  // Set on the elements, not through state: a layout effect's state would show a frame later, after a link to a
  // heading below has already scrolled there.
  const measure = () => {
    const box = scroller.current;
    if (box === null || hint.current === null) return;
    // A pixel of rounding either way is not something to scroll to.
    const over = box.scrollWidth > box.clientWidth + 1;
    box.classList.toggle('is-over', over);
    box.classList.toggle('at-start', box.scrollLeft < 1);
    box.classList.toggle('at-end', box.scrollLeft + box.clientWidth > box.scrollWidth - 1);
    hint.current.hidden = !over;
    if (over) {
      box.setAttribute('role', 'region');
      box.setAttribute('aria-label', 'แผนภาพ เลื่อนด้านข้างได้');
      box.tabIndex = 0;
    } else {
      box.removeAttribute('role');
      box.removeAttribute('aria-label');
      box.removeAttribute('tabindex');
    }
  };
  useLayoutEffect(() => {
    const box = scroller.current!;
    measure();
    // The frame's width and the reader's text size both change how much of the diagram fits.
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    observer.observe(box.firstElementChild!);
    return () => observer.disconnect();
  }, [drawing]);
  const size = { '--dg-w': drawing.width, '--dg-h': drawing.height } as CSSProperties;
  return (
    <figure className="diagram figure-box wide">
      <div ref={scroller} className="dg-scroll" style={size} onScroll={measure} dangerouslySetInnerHTML={{ __html: drawing.svg }} />
      <p ref={hint} className="dg-hint" hidden>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M5 12h14M15 8l4 4-4 4M9 8l-4 4 4 4" />
        </svg>
        เลื่อนดูแผนภาพด้านข้าง
      </p>
    </figure>
  );
}
