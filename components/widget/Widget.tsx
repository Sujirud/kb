import { z, type KbNode, type ViewProps } from '@kb/core';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { MAX_HEIGHT } from './component.ts';
import './widget.css';

interface Attributes {
  src: string;
  height: number;
}

/** What the helper in a widget document posts; anything else in a message event is not from the helper. */
const message = z.discriminatedUnion('type', [
  z.object({ kb: z.literal(1), type: z.literal('height'), height: z.number().nonnegative() }),
  z.object({ kb: z.literal(1), type: z.literal('error'), message: z.string(), line: z.int().positive().optional() }),
]);

/** What a widget's document has reported: its height, once its fonts have loaded, and its first error. */
interface Reported {
  url: string;
  height?: number;
  problem?: { message: string; line?: number };
}

/**
 * The widget's document in a sandboxed frame, with the text inside the tag as its caption. Until the helper first
 * reports the height, a loading box covers the frame at the height the tag declares. The frame stays shown under
 * it, because Chromium skips the layout of a hidden frame and the helper would then never measure.
 */
export default function Widget({ data, markdown, documentUrl, errorBox }: ViewProps<Attributes, KbNode[], ReactNode>) {
  const url = documentUrl('src');
  const frame = useRef<HTMLIFrameElement>(null);
  // A changed file loads a new document, which starts over.
  const [reported, setReported] = useState<Reported>({ url });
  const { height, problem }: Reported = reported.url === url ? reported : { url };

  useEffect(() => {
    const listen = (event: MessageEvent) => {
      // Only this frame's document may size it or report its errors.
      if (event.source === null || event.source !== frame.current?.contentWindow) return;
      const parsed = message.safeParse(event.data);
      if (!parsed.success) return;
      const posted = parsed.data;
      setReported((shown) => {
        const current = shown.url === url ? shown : { url };
        if (posted.type === 'height') return { ...current, height: Math.min(Math.ceil(posted.height), MAX_HEIGHT) };
        return current.problem ? current : { ...current, problem: { message: posted.message, line: posted.line } };
      });
    };
    addEventListener('message', listen);
    return () => removeEventListener('message', listen);
  }, [url]);

  if (problem) return errorBox({ title: 'widget ทำงานผิดพลาด', message: problem.message, line: problem.line, file: 'src' });
  const name = data.attributes.src.split('/').pop()!.slice(0, -'.html'.length);
  return (
    <figure className="widget">
      <div className={`figure-box wide widget-frame${height === undefined ? ' is-loading' : ''}`}>
        {/* A new frame for each document, so a message the last one posted late is not taken for this one's. */}
        <iframe key={url} ref={frame} src={url} sandbox="allow-scripts" title={`widget ${name}`} style={{ height: height ?? data.attributes.height }} />
        {height === undefined && (
          <div className="widget-loading" role="status">
            <span className="spin" />
            กำลังโหลด widget
          </div>
        )}
      </div>
      {data.children.length > 0 && <figcaption>{markdown(data.children)}</figcaption>}
    </figure>
  );
}
