import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { keepPictures } from './export.ts';
import { FORMATS } from './exporters/index.ts';
import { ArrowLeftIcon, ChevronIcon, DownloadIcon, FileIcon, MoreIcon } from './icons.tsx';
import { usePopover } from './popover.ts';
import { exportHref, isPlainClick, navigate } from './router.ts';

/** What the reader can do with the note: export it, as one of the formats in a menu of its own. */
export function MoreMenu({ slug }: { slug: string }) {
  const button = useRef<HTMLButtonElement>(null);
  const { open, setOpen, wrap } = usePopover(button);
  const [formatsOpen, setFormatsOpen] = useState(false);
  const formats = useRef<HTMLDivElement>(null);
  const exportItem = useRef<HTMLButtonElement>(null);
  // A pointer over the row opens the formats too, and moves no focus.
  const focusFormats = useRef(false);
  useEffect(() => setFormatsOpen(false), [open]);
  useEffect(() => {
    if (formatsOpen && focusFormats.current) formats.current?.querySelector<HTMLElement>('a')?.focus({ preventScroll: true });
    focusFormats.current = false;
  });

  const enterFormats = () => {
    focusFormats.current = true;
    setFormatsOpen(true);
    // Opened by the pointer already, it renders nothing new.
    formats.current?.querySelector<HTMLElement>('a')?.focus({ preventScroll: true });
  };
  const leaveFormats = () => {
    setFormatsOpen(false);
    // On a phone the row is hidden while the formats take its place.
    requestAnimationFrame(() => exportItem.current?.focus({ preventScroll: true }));
  };
  const onKey = (event: KeyboardEvent) => {
    const inFormats = formats.current?.contains(event.target as Node) ?? false;
    if (event.key === 'ArrowRight' && !inFormats) enterFormats();
    else if (event.key === 'ArrowLeft' && inFormats) leaveFormats();
    else if (inFormats && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      const rows = [...formats.current!.querySelectorAll('a')];
      const at = rows.indexOf(event.target as HTMLAnchorElement) + (event.key === 'ArrowDown' ? 1 : -1);
      rows.at(at % rows.length)?.focus();
    } else return;
    event.preventDefault();
  };
  const pick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainClick(event)) return;
    event.preventDefault();
    const { href } = event.currentTarget;
    void keepPictures().then(() => navigate(href));
  };

  return (
    <div className="pop-wrap" ref={wrap}>
      <button className="icon-btn" type="button" ref={button} onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open} aria-label="การทำงานอื่น" data-tip="การทำงานอื่น" data-tip-end="">
        <MoreIcon />
      </button>
      {open && (
        <div className={`popover menu${formatsOpen ? ' sub-open' : ''}`} role="menu" aria-label="การทำงานอื่น" onKeyDown={onKey}>
          <button className="menu-item" type="button" role="menuitem" ref={exportItem} aria-haspopup="menu" aria-expanded={formatsOpen} onClick={enterFormats} onPointerEnter={(event) => event.pointerType === 'mouse' && setFormatsOpen(true)}>
            <DownloadIcon />ส่งออก<ChevronIcon />
          </button>
          {formatsOpen && (
            <div className="popover menu submenu" role="menu" aria-label="ส่งออกเป็น" ref={formats}>
              <div className="menu-back">
                <button className="menu-item" type="button" role="menuitem" onClick={leaveFormats}><ArrowLeftIcon />ส่งออก</button>
              </div>
              <p className="pop-title">ส่งออกเป็น</p>
              {Object.entries(FORMATS).map(([format, { label }]) => (
                <a className="menu-item" role="menuitem" key={format} href={exportHref(slug, format)} onClick={pick}><FileIcon />{label}</a>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
