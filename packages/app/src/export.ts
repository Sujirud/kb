import { buildDocument, componentOf, fillPictures, PAGE, type Doc, type DocBlock, type DocumentOptions, type Drawing, type Image, type ImageFile, type KbNode, type LinkIndex, type Note, type Picture } from '@kb/core';
import { drawPicture, failed, livePictures, problemOf, registry } from './components.tsx';
import type { Exporter } from './exporters/exporter.ts';
import { attributeUrls, fileUrl, revisionOf } from './vault.ts';

/** The address of the public website, which a document leads to wherever it was exported. */
const SITE = import.meta.env.SITE_URL as string;

/** The URL of a note, and of one of its headings by id, on the public website. */
export function publicUrl(slug: string, id?: string): string {
  return new URL(`${encodeURIComponent(slug)}/${id === undefined ? '' : `#${encodeURIComponent(id)}`}`, SITE).href;
}

/** The picture of each use drawn so far, with its files as they were, so a new choice of paper draws none again. */
let pictures = new WeakMap<KbNode, { files: string; picture: Promise<Picture | undefined> }>();

const filesOf = (node: KbNode) => Object.values(node.files ?? {}).map((path) => fileUrl(path, revisionOf(path))).join(' ');

/** Draws what the reader has changed on the page, such as a widget they play with, as it is now, for the documents that follow. */
export async function keepPictures(): Promise<void> {
  pictures = new WeakMap();
  await Promise.all([...livePictures].map(async ([node, draw]) => {
    const files = filesOf(node);
    const picture = await draw();
    if (picture !== undefined) pictures.set(node, { files, picture: Promise.resolve(picture) });
  }));
}

/** The picture of a component's tag or fence, drawn once for as long as its files stay the same. */
function pictureOf(node: KbNode): Promise<Picture | undefined> {
  const files = filesOf(node);
  const drawn = pictures.get(node);
  if (drawn?.files === files) return drawn.picture;
  const component = componentOf(registry, node)!;
  const picture = drawPicture(component, node, attributeUrls(component, node, revisionOf));
  pictures.set(node, { files, picture });
  // One that failed, as a widget that took too long, may do better next time.
  picture.catch(() => pictures.delete(node));
  return picture;
}

type Bytes = Uint8Array<ArrayBuffer>;

/**
 * A note as an exporter takes it: the document, and the bytes of its pictures by the names the document gives them.
 * What cannot be shown becomes what the page has in its place, the alt text of a picture and a box that says what is
 * wrong with a component, so the rest of the note is still exported.
 */
export async function assemble(note: Note, notes: LinkIndex, { reads }: Exporter, options?: DocumentOptions): Promise<{ doc: Doc<Image>; files: Map<string, Bytes> }> {
  const files = new Map<string, Bytes>();
  let drawn = 0;

  async function read({ file, alt }: ImageFile): Promise<DocBlock<Image>[]> {
    const url = fileUrl(file, revisionOf(file));
    const response = await fetch(url);
    if (!response.ok && response.status !== 404) throw new Error(`${response.status} ${response.statusText} for ${file}`);
    const shown = response.ok ? await show(url) : undefined;
    const original = new Uint8Array(await response.arrayBuffer());
    const bytes = shown && (reads(original) ? original : await redraw(shown.image));
    if (!shown || !bytes) return alt === '' ? [] : [{ type: 'paragraph', text: [{ type: 'text', text: alt }] }];
    files.set(file, bytes);
    return [{ type: 'image', file, alt, width: shown.width / PAGE.text, height: shown.height / PAGE.text, drawn: false }];
  }

  async function draw({ node }: Drawing): Promise<DocBlock<Image>[]> {
    const file = `drawings/${++drawn}`;
    try {
      const picture = await pictureOf(node);
      if (picture === undefined) return [];
      const { bytes, width, height } = await decode(picture.image);
      if (!reads(bytes)) throw new Error('The picture cannot be read.');
      files.set(file, bytes);
      return [{ type: 'image', file, alt: '', width: width / picture.textSize, height: height / picture.textSize, drawn: true }];
    } catch (error) {
      const problem = problemOf(node, note);
      const message = problem ? `${problem.message}\n${problem.where}` : error instanceof Error ? error.message : String(error);
      return [{ type: 'box', tone: 'warning', title: [{ type: 'text', text: failed(componentOf(registry, node)!) }], blocks: [{ type: 'code', text: message }] }];
    }
  }

  const doc = await fillPictures(buildDocument(note, registry, notes, options), (place) => (place.type === 'image' ? read(place) : draw(place)));
  return { doc, files };
}

/** A picture from the note's folder as the page shows it, with its size there in pixels, or undefined for one that the browser cannot show. */
async function show(url: string): Promise<{ image: HTMLImageElement; width: number; height: number } | undefined> {
  const image = document.createElement('img');
  image.src = url;
  try {
    await image.decode();
  } catch {
    return undefined;
  }
  // An SVG that gives no size is as wide as the room it has, which here is more than any paper.
  const room = document.createElement('div');
  room.style.cssText = 'position: fixed; width: 10000px; visibility: hidden';
  room.append(image);
  document.body.append(room);
  const { width, height } = image.getBoundingClientRect();
  room.remove();
  return width > 0 && height > 0 ? { image, width, height } : undefined;
}

/** The picture as a PNG, or undefined when it is larger than the browser can draw. */
async function redraw(image: HTMLImageElement): Promise<Bytes | undefined> {
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  canvas.getContext('2d')!.drawImage(image, 0, 0);
  const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve));
  return png === null ? undefined : new Uint8Array(await png.arrayBuffer());
}

const PNG = 'data:image/png;base64,';

/** The bytes of a component's picture and its size in pixels, as Picture describes them. */
async function decode(image: string): Promise<{ bytes: Bytes; width: number; height: number }> {
  if (image.startsWith(PNG)) {
    const bytes = Uint8Array.from(atob(image.slice(PNG.length)), (c) => c.charCodeAt(0));
    const { width, height } = await createImageBitmap(new Blob([bytes]));
    return { bytes, width, height };
  }
  // Read as a page reads it, since an exporter reads XML, which knows no &nbsp; and wants the namespace of an <svg>.
  const template = document.createElement('template');
  template.innerHTML = image;
  const svg = template.content.querySelector('svg')!;
  const pixels = (side: string) => Number(svg.getAttribute(side)?.replace('px', ''));
  const { viewBox: { baseVal: box } } = svg;
  const width = pixels('width') || box.width || PAGE.frame;
  const height = pixels('height') || (box.height * width) / box.width;
  if (!height) throw new Error('The <svg> element needs a viewBox, or a height in pixels.');
  svg.setAttribute('width', String(width));
  svg.setAttribute('height', String(height));
  return { bytes: new TextEncoder().encode(new XMLSerializer().serializeToString(svg)), width, height };
}
