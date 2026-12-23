import { componentUses, documentSections, linkIndex, titleOf, z, type Note, type NoteSummary, type Omittable } from '@kb/core';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { registry, stops } from './components.tsx';
import { ErrorBox } from './error-box.tsx';
import { assemble, publicUrl } from './export.ts';
import type { Exporter, Preview, PreviewPage, Progress } from './exporters/exporter.ts';
import { FORMATS } from './exporters/index.ts';
import { ArrowLeftIcon, CloseIcon, DownloadIcon, SettingsIcon } from './icons.tsx';
import { Check, Group, OptionGroup } from './options-form.tsx';
import { useChoices, useMedia } from './prefs.ts';
import { followLink, noteHref } from './router.ts';
import { SkipLink, ThemeButton } from './shell.tsx';
import { readNote, useNote } from './vault.ts';

/** Below this width the options leave the side of the preview and open as a sheet from the bottom. */
const SHEET = '(max-width: 899px)';
/** How long a choice waits for the next one before the preview follows, in milliseconds; making a file holds up the page. */
const PAUSE = 150;

interface ExportPageProps {
  summary: NoteSummary;
  notes: NoteSummary[];
  /** One of FORMATS. */
  format: string;
}

/** Where a reader chooses what a file made from the note holds and how it looks, sees its pages, and downloads it. */
export function ExportPage({ summary, notes, format }: ExportPageProps) {
  const { label } = FORMATS[format];
  const bar = useRef<HTMLElement>(null);
  const { exporter, progress, ready, failed, retry } = useExporter(format);
  const loaded = useNote(summary.path, readNote);
  const title = `สร้าง ${label} ไม่สำเร็จ`;
  return (
    <>
      <SkipLink />
      <header className="bar export-bar" ref={bar}>
        <a className="text-btn bar-back" href={noteHref(summary.slug)} onClick={followLink}><ArrowLeftIcon /><span>{titleOf(summary)}</span></a>
        <h1 className="bar-title">ส่งออก {label}</h1>
        <span className="spacer" />
        <ThemeButton bar={bar} />
      </header>
      {failed ? (
        <Problem><ErrorBox title={title} message={`โหลดตัวสร้าง ${label} ไม่ครบ ตรวจการเชื่อมต่อแล้วลองใหม่`} /><Retry onClick={retry} /></Problem>
      ) : loaded && 'error' in loaded ? (
        <Problem><ErrorBox title={title} message={loaded.error} /></Problem>
      ) : exporter && loaded ? (
        <Choices note={loaded.note} notes={notes} format={format} exporter={exporter} progress={progress} ready={ready} />
      ) : (
        <main className="ex-preview" tabIndex={-1} />
      )}
    </>
  );
}

const Problem = ({ children }: { children: ReactNode }) => <main className="ex-preview" tabIndex={-1}><div className="ex-message">{children}</div></main>;
const Retry = ({ onClick }: { onClick: () => void }) => <button className="btn" type="button" onClick={onClick}>ลองใหม่</button>;

/** The exporter of a format, and how far it is with loading what it needs. */
function useExporter(format: string): { exporter?: Exporter; progress?: Progress; ready: boolean; failed: boolean; retry: () => void } {
  const [exporter, setExporter] = useState<Exporter>();
  const [progress, setProgress] = useState<Progress>();
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    setState('loading');
    setProgress(undefined);
    const load = async () => {
      const loaded = await FORMATS[format].load();
      if (current) setExporter(loaded);
      await loaded.load((next) => current && setProgress(next));
    };
    load().then(() => current && setState('ready'), () => current && setState('failed'));
    return () => {
      current = false;
    };
  }, [format, attempt]);
  return { exporter, progress, ready: state === 'ready', failed: state === 'failed', retry: () => setAttempt(attempt + 1) };
}

/** What a document leaves out in any note, by the names of components. The choice of sections lasts only as long as the page. */
const omitted = z.object({ components: z.array(z.string()).default([]), answers: z.boolean().default(false) });

/** What the reader chose: what the document includes, and the options of the exporter. */
interface Chosen {
  sections: string[];
  components: string[];
  answers: boolean;
  options: Record<string, unknown>;
}

interface ChoicesProps {
  note: Note;
  notes: NoteSummary[];
  format: string;
  exporter: Exporter;
  progress?: Progress;
  ready: boolean;
}

function Choices({ note, notes, format, exporter, progress, ready }: ChoicesProps) {
  const { label } = FORMATS[format];
  const [sections, setSections] = useState<string[]>([]);
  const [omit, setOmit] = useChoices('kb-export', omitted);
  const [options, setOptions] = useChoices(`kb-export-${format}`, exporter.options);
  const chosen = useMemo(() => ({ sections, ...omit, options }), [sections, omit, options]);
  const { made, updating, retry } = useMade(note, notes, exporter, ready, chosen);
  const preview = made && 'preview' in made ? made.preview : undefined;

  const fileName = `${note.slug}.${format}`;
  const download = () => {
    if (!made || !('file' in made)) return;
    const link = document.createElement('a');
    // As bytes of no known type, which Safari on iPhone saves under this name; a PDF it would open in place of the page.
    link.href = URL.createObjectURL(new Blob([made.file], { type: 'application/octet-stream' }));
    link.download = fileName;
    link.click();
    // Safari reads the file only after the click is done.
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  };
  const downloadButton = (
    <button className="btn btn-primary" type="button" disabled={preview === undefined || updating} onClick={download}><DownloadIcon />ดาวน์โหลด {label}</button>
  );

  const narrow = useMedia(SHEET);
  const [sheetOpen, setSheetOpen] = useState(false);
  const sheetButton = useRef<HTMLButtonElement>(null);
  const sheetClose = useRef<HTMLButtonElement>(null);
  const closeSheet = () => setSheetOpen(false);
  useEffect(() => setSheetOpen(false), [narrow]);
  useEffect(() => {
    if (!sheetOpen) return;
    sheetClose.current?.focus();
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && closeSheet();
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      sheetButton.current?.focus();
    };
  }, [sheetOpen]);

  const [first, ...rest] = Object.entries(exporter.options.shape).map(([name, schema]) => (
    <OptionGroup key={name} schema={schema} value={options[name] as Record<string, unknown>} onChange={(value) => setOptions({ ...options, [name]: value })} />
  ));
  const reset = () => {
    setSections([]);
    setOmit(omitted.parse({}));
    setOptions(exporter.options.parse({}));
  };

  return (
    <div className={`export${sheetOpen ? ' ex-sheet-open' : ''}`}>
      <aside className="ex-panel" aria-label="ตัวเลือกการส่งออก">
        <div className="ex-sheet-head">
          <p className="kicker">ตัวเลือก</p>
          <button className="icon-btn" type="button" ref={sheetClose} onClick={closeSheet} aria-label="ปิดตัวเลือก"><CloseIcon /></button>
        </div>
        <div className="ex-scroll">
          {first}
          <Sections note={note} omitted={sections} onChange={setSections} />
          <Components note={note} omitted={omit} onChange={setOmit} />
          {rest}
          <button className="text-btn ex-reset" type="button" onClick={reset}>คืนค่าเริ่มต้น</button>
        </div>
        <div className="ex-actions">
          {downloadButton}
          <span className="ex-file">{fileName}{preview && ` · ${preview.pages.length} หน้า`}</span>
        </div>
      </aside>
      {sheetOpen && <div className="scrim" onClick={closeSheet} />}
      <main className="ex-preview" tabIndex={-1} inert={sheetOpen}>
        {made === undefined ? (
          <Loading label={label} progress={progress} />
        ) : 'error' in made ? (
          <div className="ex-message"><Failure note={note} title={`สร้าง ${label} ไม่สำเร็จ`} error={made.error} retry={retry} /></div>
        ) : (
          <>
            {/* The pages dim while a choice takes effect; this says so to readers who do not see them. */}
            <p className="spoken" role="status">{updating ? 'กำลังอัปเดตพรีวิว' : `พรีวิวพร้อมแล้ว ${made.preview.pages.length} หน้า`}</p>
            {made.preview.pages.map((page, i) => <Page key={i} page={page} updating={updating} label={`หน้า ${i + 1} จาก ${made.preview.pages.length}`} />)}
          </>
        )}
      </main>
      <div className="ex-bottom-bar" inert={sheetOpen}>
        <button className="btn" type="button" ref={sheetButton} onClick={() => setSheetOpen(true)} aria-expanded={sheetOpen}><SettingsIcon />ตัวเลือก</button>
        {downloadButton}
      </div>
    </div>
  );
}

type Made = { file: Blob; preview: Preview } | { error: unknown };

/** The file for what the reader chose, made again when they choose something else or the note changes; the last one stays until then. */
function useMade(note: Note, notes: NoteSummary[], exporter: Exporter, ready: boolean, chosen: Chosen): { made?: Made; updating: boolean; retry: () => void } {
  const links = useMemo(() => linkIndex(notes), [notes]);
  const [date] = useState(() => new Date());
  const [made, setMade] = useState<Made>();
  const [updating, setUpdating] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const started = useRef(false);

  useEffect(() => {
    if (!ready) return;
    let current = true;
    const make = async (): Promise<Made> => {
      const { sections, components, answers, options } = chosen;
      const { doc, files } = await assemble(note, links, { omitSections: sections, omitComponents: components, omitAnswers: answers });
      const file = await exporter.render(doc, options, { files, noteUrl: publicUrl, date });
      return { file, preview: await exporter.preview(file) };
    };
    const timer = setTimeout(() => {
      make().catch((error: unknown) => ({ error })).then((next) => {
        if (current) {
          setMade(next);
          setUpdating(false);
        } else if ('preview' in next) next.preview.close();
      });
    }, started.current ? PAUSE : 0);
    started.current = true;
    setUpdating(true);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [note, links, exporter, ready, chosen, date, attempt]);

  useEffect(() => () => {
    if (made && 'preview' in made) made.preview.close();
  }, [made]);
  return { made, updating, retry: () => setAttempt(attempt + 1) };
}

/** Why no file could be made: what kb check reports about a component that cannot be shown, which only the note's writer can mend, or the error. */
function Failure({ note, title, error, retry }: { note: Note; title: string; error: unknown; retry: () => void }) {
  const issue = note.issues.find(stops);
  if (issue) return <ErrorBox title={title} message={`${issue.message}\n${issue.hint}`} where={`${note.path}:${issue.line}:${issue.col}`} />;
  return <><ErrorBox title={title} message={error instanceof Error ? error.message : String(error)} /><Retry onClick={retry} /></>;
}

function Loading({ label, progress }: { label: string; progress?: Progress }) {
  const mb = (bytes: number) => (bytes / 1e6).toFixed(1);
  const percent = progress ? Math.round((progress.loaded / progress.total) * 100) : 0;
  return (
    <div className="ex-message ex-loading">
      <p className="empty-title" role="status">กำลังเตรียมตัวสร้าง {label}</p>
      <div className="progress" role="progressbar" aria-label="ความคืบหน้า" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><span style={{ width: `${percent}%` }} /></div>
      <p>{progress ? `โหลดแล้ว ${mb(progress.loaded)} จาก ${mb(progress.total)} MB ครั้งต่อไปจะเร็วขึ้น` : 'กำลังเริ่มโหลด'}</p>
    </div>
  );
}

/** The list with the value in it or not. */
const toggled = (list: string[], value: string, included: boolean) => (included ? [...new Set([...list, value])] : list.filter((v) => v !== value));

function Sections({ note, omitted, onChange }: { note: Note; omitted: string[]; onChange: (omitted: string[]) => void }) {
  const sections = useMemo(() => documentSections(note), [note]);
  if (sections.length === 0) return null;
  return (
    <Group label="หัวข้อที่จะรวม">
      <div className="group-tools">
        <button className="text-btn" type="button" onClick={() => onChange([])}>เลือกทั้งหมด</button>
        <button className="text-btn" type="button" onClick={() => onChange(sections.map(({ id }) => id))}>ไม่เลือกเลย</button>
      </div>
      {sections.map(({ id, text }) => (
        <Check key={id} label={text} checked={!omitted.includes(id)} onChange={(included) => onChange(toggled(omitted, id, !included))} />
      ))}
    </Group>
  );
}

type Omitted = z.output<typeof omitted>;

/** The components of the note that a document can leave out, in the order it first uses them, and the answers of those that ask questions. */
function Components({ note, omitted, onChange }: { note: Note; omitted: Omitted; onChange: (omitted: Omitted) => void }) {
  const used = useMemo(() => {
    const components = new Set(componentUses(note.body, registry).map(({ component }) => component));
    return [...components].flatMap(({ name, omittable }) => (omittable ? [{ name, ...omittable }] : []));
  }, [note]);
  if (used.length === 0) return null;
  return (
    <Group label="องค์ประกอบ">
      {used.map(({ name, label, hint, answers }: Omittable & { name: string }) => {
        const included = !omitted.components.includes(name);
        return (
          <div key={name}>
            <Check label={label} hint={hint} checked={included} onChange={(on) => onChange({ ...omitted, components: toggled(omitted.components, name, !on) })} />
            {answers && (
              <Check sub label="เฉลยท้ายเอกสาร" hint={included ? undefined : `เปิด${label}ก่อน`} checked={included && !omitted.answers} disabled={!included} onChange={(on) => onChange({ ...omitted, answers: !on })} />
            )}
          </div>
        );
      })}
    </Group>
  );
}

/**
 * A page of the file. It is drawn while it is on the screen or near it, since a phone cannot hold the pictures of every
 * page of a long note, and the page it shows stays, dimmed, until the one that takes its place is drawn.
 */
function Page({ page, updating, label }: { page: PreviewPage; updating: boolean; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [width, setWidth] = useState(0);
  const [drawn, setDrawn] = useState<{ page: PreviewPage; canvas: HTMLCanvasElement }>();

  useEffect(() => {
    const visible = new IntersectionObserver((entries) => setNear(entries.at(-1)!.isIntersecting), { rootMargin: '100% 0px' });
    const sized = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    visible.observe(box.current!);
    sized.observe(box.current!);
    return () => {
      visible.disconnect();
      sized.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!near) return setDrawn(undefined);
    if (width === 0) return;
    let current = true;
    page.draw(Math.round(width * devicePixelRatio)).then(
      (canvas) => current && setDrawn({ page, canvas }),
      // The file was closed, as another takes its place.
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [page, near, width]);

  const canvas = drawn?.canvas;
  useEffect(() => box.current!.replaceChildren(...(canvas ? [canvas] : [])), [canvas]);

  const shown = drawn?.page ?? page;
  const old = updating || (drawn !== undefined && drawn.page !== page);
  return <div className={`ex-page${old ? ' is-old' : ''}`} ref={box} role="img" aria-label={label} style={{ aspectRatio: `${shown.width} / ${shown.height}` }} />;
}
