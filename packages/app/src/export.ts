import { buildDocument, componentOf, fillPictures, type Doc, type DocBlock, type DocumentOptions, type Drawing, type Image, type KbNode, type LinkIndex, type Note, type Picture } from '@kb/core';
import { drawPicture, failed, livePictures, registry } from './components.tsx';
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

/**
 * A note as an exporter takes it: the document, and the bytes of its pictures by the names the document gives them.
 * What a component cannot draw becomes a box that says so, as on the page, so the rest of the note is still exported.
 */
export async function assemble(note: Note, notes: LinkIndex, options?: DocumentOptions): Promise<{ doc: Doc<never>; files: Map<string, Uint8Array<ArrayBuffer>> }> {
  const files = new Map<string, Uint8Array<ArrayBuffer>>();
  let drawn = 0;

  async function read(image: Image): Promise<DocBlock<never>[]> {
    const response = await fetch(fileUrl(image.file, revisionOf(image.file)));
    // Readers get the alt text of a picture that is not there, as in a browser.
    if (response.status === 404) return image.alt === '' ? [] : [{ type: 'paragraph', text: [{ type: 'text', text: image.alt }] }];
    if (!response.ok) throw new Error(`${response.status} ${response.statusText} for ${image.file}`);
    files.set(image.file, new Uint8Array(await response.arrayBuffer()));
    return [image];
  }

  async function draw({ node }: Drawing): Promise<DocBlock<never>[]> {
    const name = `drawings/${++drawn}`;
    try {
      const picture = await pictureOf(node);
      if (picture === undefined) return [];
      const { extension, bytes } = decoded(picture.image);
      files.set(`${name}.${extension}`, bytes);
      return [{ type: 'image', file: `${name}.${extension}`, alt: '', textSize: picture.textSize }];
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return [{ type: 'box', tone: 'warning', title: [{ type: 'text', text: failed(componentOf(registry, node)!) }], blocks: [{ type: 'code', text: message }] }];
    }
  }

  const doc = await fillPictures(buildDocument(note, registry, notes, options), (block) => (block.type === 'image' ? read(block) : draw(block)));
  return { doc, files };
}

const PNG = 'data:image/png;base64,';

/** The bytes of a component's picture, which is an <svg> element as text or a PNG data URL. */
function decoded(image: string): { extension: 'svg' | 'png'; bytes: Uint8Array<ArrayBuffer> } {
  if (image.startsWith(PNG)) return { extension: 'png', bytes: Uint8Array.from(atob(image.slice(PNG.length)), (c) => c.charCodeAt(0)) };
  // An exporter reads the text as XML, which knows fewer names than HTML, such as no &nbsp;.
  const parsed = new DOMParser().parseFromString(image, 'image/svg+xml');
  const problem = parsed.querySelector('parsererror');
  if (problem !== null) throw new Error(`The picture is not valid SVG: ${problem.textContent}`);
  return { extension: 'svg', bytes: new TextEncoder().encode(image) };
}
