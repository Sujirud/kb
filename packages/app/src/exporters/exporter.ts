import { z, type Doc, type Image } from '@kb/core';

/** What an exporter needs beside the document itself. */
export interface Surroundings {
  /** The bytes of each picture, by the name its block gives. */
  files: Map<string, Uint8Array<ArrayBuffer>>;
  /** The URL of a note, and of one of its headings by id, on the public website. */
  noteUrl(slug: string, id?: string): string;
  /** The day the document says it was exported. */
  date: Date;
}

/** How much of what an exporter loads has arrived, in bytes. */
export interface Progress {
  loaded: number;
  total: number;
}

/** An exported file as its pages look, to show before the reader downloads it. */
export interface Preview {
  pages: PreviewPage[];
  /** Lets go of the file; a page drawn before keeps its picture. */
  close(): void;
}

export interface PreviewPage {
  /** The size of the page, in any unit. */
  width: number;
  height: number;
  /** The page as a picture so many pixels wide. */
  draw(pixels: number): Promise<HTMLCanvasElement>;
}

/**
 * One file format that notes can be exported to, in a folder of its own beside this file. It knows documents and no
 * components, so a component works in every format, and every format shows every component.
 */
export interface Exporter<Options extends z.ZodObject = z.ZodObject> {
  /**
   * What the reader can choose: groups, each an object of options, every one with its default. The page makes a control
   * of each from its schema and its label in `labels`: an enum of up to four values, a whole number with a minimum and
   * a maximum, or a boolean.
   */
  options: Options;
  /**
   * Loads what `render` and `preview` need, which the page says while it waits. Rejects when some of it could not be
   * loaded, and tries that again when the reader asks for it.
   */
  load(progress: (progress: Progress) => void): Promise<void>;
  /** Whether a file can hold the picture in these bytes as it is. The app makes a PNG of any other, which every exporter reads. */
  reads(picture: Uint8Array): boolean;
  render(doc: Doc<Image>, options: z.output<Options>, around: Surroundings): Promise<Blob>;
  preview(file: Blob): Promise<Preview>;
}

/** Gives an exporter its types. */
export function defineExporter<Options extends z.ZodObject>(exporter: Exporter<Options>): Exporter<Options> {
  return exporter;
}

/** What readers see of a group or an option, in Thai. */
export interface Label {
  label: string;
  /** The name of each value of an enum. */
  values?: Record<string, string>;
  /** What a number counts, after it. */
  unit?: string;
}

/** The label of each group and option of an exporter, which `register` gives its schema. */
export const labels = z.registry<Label>();
