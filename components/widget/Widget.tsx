import { CsvError, parseCsv, z, type KbNode, type ViewProps } from '@kb/core';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { MAX_HEIGHT } from './component.ts';
import './widget.css';

interface Attributes {
  src: string;
  data?: string;
  height: number;
}

/** What the helper in a widget document posts; anything else in a message event is not from the helper. */
const message = z.discriminatedUnion('type', [
  z.object({ kb: z.literal(1), type: z.literal('ready') }),
  z.object({ kb: z.literal(1), type: z.literal('height'), height: z.number().nonnegative() }),
  z.object({ kb: z.literal(1), type: z.literal('error'), message: z.string(), line: z.int().positive().optional() }),
]);

interface Problem {
  message: string;
  line?: number;
}

/** The widget's data file as the widget gets it, or why it cannot be read. */
type Read = { data: unknown } | { problem: Problem };

/**
 * The widget's document in a sandboxed frame, with the text inside the tag as its caption, or an error box when its
 * data file cannot be read.
 */
export default function Widget({ data, theme, markdown, documentUrl, fileUrl, errorBox }: ViewProps<Attributes, KbNode[], ReactNode>) {
  const { src, height } = data.attributes;
  const url = documentUrl('src');
  const read = useRead(data.attributes.data === undefined ? undefined : fileUrl('data'), data.attributes.data);
  if (read !== undefined && 'problem' in read) {
    return errorBox({ title: 'อ่านข้อมูลของ widget ไม่ได้', message: read.problem.message, line: read.problem.line, file: 'data' });
  }
  return (
    // A changed file loads a new document, which starts over.
    <WidgetDocument
      key={url}
      url={url}
      name={src.split('/').pop()!.slice(0, -'.html'.length)}
      declaredHeight={height}
      theme={theme}
      read={read}
      waiting={data.attributes.data !== undefined && read === undefined}
      caption={data.children.length > 0 ? markdown(data.children) : undefined}
      errorBox={errorBox}
    />
  );
}

interface DocumentProps extends Pick<ViewProps<Attributes, KbNode[], ReactNode>, 'theme' | 'errorBox'> {
  url: string;
  name: string;
  declaredHeight: number;
  read?: Read;
  /** Whether the widget has data that is not read yet, which it gets before its first theme. */
  waiting: boolean;
  caption?: ReactNode;
}

/** What the document has reported: that its script has run, its height once it has drawn, and its first error. */
interface Reported {
  ready?: boolean;
  height?: number;
  problem?: Problem;
}

/**
 * One document of the widget. Until the helper first reports the height, a loading box covers the frame at the
 * height the tag declares. The frame stays shown under it, because Chromium skips the layout of a hidden frame and
 * the helper would then never measure. Once the widget's script has run, the document gets the data, then the theme
 * and the note's text size, and each again when it changes; it draws and reports its height after the first theme,
 * so the reader never sees it in another theme.
 */
function WidgetDocument({ url, name, declaredHeight, theme, read, waiting, caption, errorBox }: DocumentProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [reported, setReported] = useState<Reported>({});
  const [fontSize, setFontSize] = useState<number>();
  // A widget that failed shows an error box in place of its frame, so new data loads a new document to draw it.
  const [readShown, setReadShown] = useState(read);
  if (read !== readShown) {
    setReadShown(read);
    if (reported.problem) setReported({});
  }

  // Before the frame starts loading, so the document's first message is not missed.
  useLayoutEffect(() => {
    const listen = (event: MessageEvent) => {
      // Only this frame's document may size it or report its errors.
      if (event.source === null || event.source !== frame.current?.contentWindow) return;
      const parsed = message.safeParse(event.data);
      if (!parsed.success) return;
      const posted = parsed.data;
      setReported((shown) => {
        if (posted.type === 'ready') return { ...shown, ready: true };
        if (posted.type === 'height') return { ...shown, height: Math.min(Math.ceil(posted.height), MAX_HEIGHT) };
        return shown.problem ? shown : { ...shown, problem: { message: posted.message, line: posted.line } };
      });
    };
    addEventListener('message', listen);
    return () => removeEventListener('message', listen);
  }, []);

  useEffect(() => {
    if (reported.ready && read !== undefined && 'data' in read) post(frame, { type: 'data', data: read.data });
  }, [reported.ready, read]);
  useEffect(() => {
    if (reported.ready && !waiting && fontSize !== undefined) post(frame, { type: 'theme', mode: theme, fontSize });
  }, [reported.ready, waiting, theme, fontSize]);

  // A box 1em wide changes size whenever the text around the widget does, for any reason: the reader's text size,
  // or the smaller text of a phone. WebKit gives sizes such as 19.799999px, which the widget gets as 19.8.
  const measureText = useCallback((box: HTMLSpanElement) => {
    const observer = new ResizeObserver(() => setFontSize(Math.round(parseFloat(getComputedStyle(box).fontSize) * 100) / 100));
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  const { height, problem } = reported;
  if (problem) return errorBox({ title: 'widget ทำงานผิดพลาด', message: problem.message, line: problem.line, file: 'src' });
  return (
    <figure className="widget">
      <div className={`figure-box wide widget-frame${height === undefined ? ' is-loading' : ''}`}>
        <span className="widget-em" ref={measureText} aria-hidden="true" />
        <iframe ref={frame} src={url} sandbox="allow-scripts" title={`widget ${name}`} style={{ height: height ?? declaredHeight }} />
        {height === undefined && (
          <div className="widget-loading" role="status">
            <span className="spin" />
            กำลังโหลด widget
          </div>
        )}
      </div>
      {caption !== undefined && <figcaption>{caption}</figcaption>}
    </figure>
  );
}

/** The document's origin is opaque, so a message to it can only name any origin. */
function post(frame: RefObject<HTMLIFrameElement | null>, value: Record<string, unknown>): void {
  frame.current?.contentWindow?.postMessage({ kb: 1, ...value }, '*');
}

/**
 * The data file as last read. Its URL changes when the file does, and the file is read again; the widget keeps its
 * data until the new read is done.
 */
function useRead(url: string | undefined, file: string | undefined): Read | undefined {
  const [read, setRead] = useState<Read>();
  useEffect(() => {
    if (url === undefined || file === undefined) return;
    let current = true;
    void readData(url, file).then((result) => current && setRead(result));
    return () => {
      current = false;
    };
  }, [url, file]);
  return url === undefined ? undefined : read;
}

/** A CSV file as an array of objects keyed by its header row, and a JSON file as what it holds. */
async function readData(url: string, file: string): Promise<Read> {
  try {
    const response = await fetch(url);
    if (response.status === 404) return { problem: { message: `There is no file ${file} in the note's folder.` } };
    if (!response.ok) return { problem: { message: `${response.status} ${response.statusText} for ${file}` } };
    const text = await response.text();
    return { data: file.endsWith('.csv') ? parseCsv(text) : JSON.parse(text) };
  } catch (error) {
    return { problem: { message: error instanceof Error ? error.message : String(error), line: error instanceof CsvError ? error.line : undefined } };
  }
}
