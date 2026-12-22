import { buildDocument, componentOf, fillPictures, type Doc, type DocBlock, type DocumentOptions, type Drawing, type Image, type LinkIndex, type Note } from '@kb/core';
import { drawPicture, failed, registry } from './components.tsx';
import { attributeUrls, fileUrl, revisionOf } from './vault.ts';

/** The address of the public website, which a document leads to wherever it was exported. */
const SITE = import.meta.env.SITE_URL as string;

/** The URL of a note, and of one of its headings by id, on the public website. */
export function publicUrl(slug: string, id?: string): string {
  return new URL(`${encodeURIComponent(slug)}/${id === undefined ? '' : `#${encodeURIComponent(id)}`}`, SITE).href;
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
    const component = componentOf(registry, node)!;
    const name = `drawings/${++drawn}`;
    try {
      const picture = await drawPicture(component, node, attributeUrls(component, node, revisionOf));
      if (picture === undefined) return [];
      const { extension, bytes } = decoded(picture.image);
      files.set(`${name}.${extension}`, bytes);
      return [{ type: 'image', file: `${name}.${extension}`, alt: '', textSize: picture.textSize }];
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return [{ type: 'box', tone: 'warning', title: [{ type: 'text', text: failed(component) }], blocks: [{ type: 'code', text: message }] }];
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
