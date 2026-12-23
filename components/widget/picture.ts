import type { KbNode, Picture, PictureProps } from '@kb/core';
import { message, post, readData, type Attributes } from './document.ts';

/**
 * The frame and the text of a note on a computer, in pixels. Every device draws the picture at this size, so that it
 * is as tall everywhere and the pages of a document break at the same places.
 */
const WIDTH = 770;
const TEXT = 18;
const PAPER_THEME = { type: 'theme', mode: 'light', fontSize: TEXT };
/** How long a widget may take to load and draw, and to draw again for paper, in milliseconds. */
const PATIENCE = 15_000;
const REDRAW = 1_000;

/**
 * A frame at the size of paper, which is on the screen but cannot be seen: Chromium neither loads nor lays out a frame
 * that is off it.
 */
const UNSEEN = { position: 'fixed', top: '0', left: '0', width: `${WIDTH}px`, opacity: '0', 'pointer-events': 'none', 'z-index': '-1' };

/**
 * The picture the widget gives through kb.onExport as it first shows, or undefined for a widget that gives none. Its
 * document runs in a frame of its own. Throws the first error of the widget, or of reading its data.
 */
export async function picture({ data, documentUrl, fileUrl }: PictureProps<Attributes, KbNode[]>): Promise<Picture | undefined> {
  const { data: file, height } = data.attributes;
  const read = file === undefined ? undefined : await readData(fileUrl('data'), file);
  if (read !== undefined && 'problem' in read) throw new Error(read.problem.message);

  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  for (const [property, value] of Object.entries(UNSEEN)) frame.style.setProperty(property, value);
  frame.style.height = `${height}px`;
  frame.style.border = '0';
  frame.src = documentUrl('src');
  try {
    return await answer(frame, PATIENCE, () => document.body.append(frame), () => {
      if (read !== undefined) post(frame.contentWindow, { type: 'data', data: read.data });
      post(frame.contentWindow, PAPER_THEME);
    });
  } finally {
    frame.remove();
  }
}

/**
 * The picture of the widget in a frame of the page, as the reader has it, or undefined when it gives none in time. The
 * frame only looks elsewhere meanwhile, since one that moves in the page loads its document again. The widget is left
 * in the theme of paper.
 */
export async function pictureNow(frame: HTMLIFrameElement): Promise<Picture | undefined> {
  // The page keeps its length while the frame is out of it.
  const box = frame.parentElement!;
  box.style.height = `${box.offsetHeight}px`;
  for (const [property, value] of Object.entries(UNSEEN)) frame.style.setProperty(property, value);
  // A box around the note can hold what is fixed inside it, so the corner of the screen is found and not assumed.
  const { left, top } = frame.getBoundingClientRect();
  frame.style.translate = `${-left}px ${-top}px`;
  try {
    return await answer(frame, REDRAW, () => {
      post(frame.contentWindow, PAPER_THEME);
      post(frame.contentWindow, { type: 'export', width: WIDTH });
    });
  } catch {
    return undefined;
  } finally {
    box.style.height = '';
    frame.style.translate = '';
    for (const property of Object.keys(UNSEEN)) frame.style.removeProperty(property);
  }
}

/** The picture the document in the frame answers with, once `start` has it going; `ready` answers a document whose script has run. */
async function answer(frame: HTMLIFrameElement, patience: number, start: () => void, ready?: () => void): Promise<Picture | undefined> {
  const stop = new AbortController();
  try {
    const image = await new Promise<string | null>((resolve, reject) => {
      const listen = (event: MessageEvent) => {
        if (event.source === null || event.source !== frame.contentWindow) return;
        const posted = message.safeParse(event.data).data;
        if (posted?.type === 'ready') ready?.();
        // The helper gives the height once the widget has its data, its theme and its fonts, so it is ready to draw.
        if (posted?.type === 'height' && ready !== undefined) post(frame.contentWindow, { type: 'export', width: WIDTH });
        if (posted?.type === 'export') resolve(posted.image);
        if (posted?.type === 'error') reject(new Error(posted.message));
      };
      addEventListener('message', listen, { signal: stop.signal });
      const timer = setTimeout(() => reject(new Error(`The widget drew nothing in ${patience / 1000} seconds.`)), patience);
      stop.signal.addEventListener('abort', () => clearTimeout(timer));
      start();
    });
    return image === null ? undefined : { image, textSize: TEXT };
  } finally {
    stop.abort();
  }
}
