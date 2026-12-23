import { z, type Doc, type Inline } from '@kb/core';
import { encode } from 'uqr';
import { defineExporter, labels } from '../exporter.ts';
import { preview } from './preview.ts';
import template from './template.typ?raw';
import { compile, load } from './typst.ts';

const options = z.object({
  paper: z.object({
    /** By the names Typst has for them. */
    paper: z.enum(['a4', 'a5', 'us-letter']).default('a4').register(labels, { label: 'ขนาด', values: { a4: 'A4', a5: 'A5', 'us-letter': 'Letter' } }),
    direction: z.enum(['portrait', 'landscape']).default('portrait').register(labels, { label: 'แนว', values: { portrait: 'แนวตั้ง', landscape: 'แนวนอน' } }),
    margin: z.enum(['narrow', 'normal', 'wide']).default('normal').register(labels, { label: 'ระยะขอบ', values: { narrow: 'แคบ', normal: 'ปกติ', wide: 'กว้าง' } }),
    /** The height of the text, which every other size follows but those of the header and footer. */
    size: z.int().min(9).max(14).default(11).register(labels, { label: 'ขนาดตัวอักษร', unit: 'pt' }),
  }).prefault({}).register(labels, { label: 'กระดาษ' }),
  edges: z.object({
    title: z.boolean().default(true).register(labels, { label: 'ชื่อเรื่อง' }),
    source: z.boolean().default(true).register(labels, { label: 'ลิงก์ต้นทาง' }),
    date: z.boolean().default(true).register(labels, { label: 'วันที่ส่งออก' }),
    pages: z.boolean().default(true).register(labels, { label: 'เลขหน้า' }),
  }).prefault({}).register(labels, { label: 'หัวและท้ายกระดาษ' }),
});

const text = new TextEncoder();

export const pdf = defineExporter({
  options,
  load,
  preview,
  async render(doc, chosen, { files, noteUrl, date }) {
    const url = noteUrl(doc.slug);
    const qr = qrCode(url);
    const around = { ...chosen.paper, ...chosen.edges, url, qr: qr.size, exported: thaiDate(date) };
    const pdf = compile(
      template,
      new Map([
        // The note's text reaches the template only as data, so nothing in it can be read as Typst.
        ['/doc.json', text.encode(printable(doc, noteUrl))],
        ['/options.json', text.encode(JSON.stringify(around))],
        ['/qr', qr.pixels],
        ...[...files].map(([name, bytes]) => [`/files/${name}`, bytes] as const),
      ]),
    );
    return new Blob([pdf], { type: 'application/pdf' });
  },
});

/**
 * The document as JSON for the template. Every link has the whole URL it leads to, or null when paper cannot follow
 * it, and only the first reference to a footnote holds its text, since Typst numbers a footnote where its text is.
 */
function printable(doc: Doc<never>, noteUrl: (slug: string, id?: string) => string): string {
  const noted = new Set<string>();
  // The values come in the order of the text: the body, then the answers.
  return JSON.stringify(doc, (_, value: Inline | null) => {
    if (value?.type === 'link' && 'href' in value) return { type: 'link', url: absolute(value.href, noteUrl(doc.slug)), children: value.children };
    if (value?.type === 'note-link') return { type: 'link', url: noteUrl(value.slug, value.id), children: value.children };
    if (value?.type === 'footnote') {
      const { type, label, children } = value;
      if (noted.has(label)) return { type, label };
      noted.add(label);
      return { type, label, children };
    }
    return value;
  });
}

const FOLLOWED = ['http:', 'https:', 'mailto:', 'tel:'];

/** A link as it leads from the note's page on the website, or null for one that paper cannot follow. */
function absolute(href: string, url: string): string | null {
  const target = URL.parse(href, url);
  return target !== null && href !== '' && FOLLOWED.includes(target.protocol) ? target.href : null;
}

/** The date as Thai readers write it, such as 8 ธันวาคม 2569; browsers differ on what else they put around the year. */
function thaiDate(date: Date): string {
  const parts = new Intl.DateTimeFormat('th-TH-u-ca-buddhist-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' }).formatToParts(date);
  return ['day', 'month', 'year'].map((type) => parts.find((part) => part.type === type)!.value).join(' ');
}

/** Enough pixels for each square of a QR code that a reader of PDFs which smooths pictures leaves it sharp. */
const SQUARE = 8;

/** The QR code of a URL as the brightness of each pixel, row by row; as a drawing of squares, it would show seams between them. */
function qrCode(url: string): { size: number; pixels: Uint8Array } {
  const { data, size: squares } = encode(url, { ecc: 'M', border: 0 });
  const size = squares * SQUARE;
  const at = (i: number) => Math.floor(i / SQUARE);
  return { size, pixels: Uint8Array.from({ length: size * size }, (_, i) => (data[at(Math.floor(i / size))][at(i % size)] ? 0 : 255)) };
}
