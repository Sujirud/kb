import type { KbNode, Picture, PictureProps } from '@kb/core';
import { message, post, readData, type Attributes } from './document.ts';

/**
 * The frame and the text of a note on a computer, in pixels. Every device draws the picture at this size, so that it
 * is as tall everywhere and the pages of a document break at the same places.
 */
const WIDTH = 770;
const TEXT = 18;
/** How long a widget may take to load and draw, in milliseconds. */
const PATIENCE = 15_000;

/**
 * The picture the widget gives through kb.onExport as it first shows, or undefined for a widget that gives none. Its
 * document runs in a frame of its own, which is on the screen but cannot be seen, because Chromium neither loads nor
 * lays out a frame that is off it. Throws the first error of the widget, or of reading its data.
 */
export async function picture({ data, documentUrl, fileUrl }: PictureProps<Attributes, KbNode[]>): Promise<Picture | undefined> {
  const { data: file, height } = data.attributes;
  const read = file === undefined ? undefined : await readData(fileUrl('data'), file);
  if (read !== undefined && 'problem' in read) throw new Error(read.problem.message);

  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.cssText = `position: fixed; top: 0; left: 0; width: ${WIDTH}px; height: ${height}px; border: 0; opacity: 0; pointer-events: none; z-index: -1;`;
  frame.src = documentUrl('src');

  const stop = new AbortController();
  try {
    const image = await new Promise<string | null>((resolve, reject) => {
      const listen = (event: MessageEvent) => {
        if (event.source === null || event.source !== frame.contentWindow) return;
        const posted = message.safeParse(event.data).data;
        if (posted?.type === 'ready') {
          if (read !== undefined) post(frame.contentWindow, { type: 'data', data: read.data });
          post(frame.contentWindow, { type: 'theme', mode: 'light', fontSize: TEXT });
        }
        // The helper gives the height once the widget has its data, its theme and its fonts, so it is ready to draw.
        if (posted?.type === 'height') post(frame.contentWindow, { type: 'export' });
        if (posted?.type === 'export') resolve(posted.image);
        if (posted?.type === 'error') reject(new Error(posted.message));
      };
      addEventListener('message', listen, { signal: stop.signal });
      const timer = setTimeout(() => reject(new Error(`The widget drew nothing in ${PATIENCE / 1000} seconds.`)), PATIENCE);
      stop.signal.addEventListener('abort', () => clearTimeout(timer));
      document.body.append(frame);
    });
    return image === null ? undefined : { image, textSize: TEXT };
  } finally {
    stop.abort();
    frame.remove();
  }
}
