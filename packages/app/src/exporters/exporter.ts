import type { Doc, z } from '@kb/core';

/** What an exporter needs beside the document itself. */
export interface Surroundings {
  /** The bytes of each picture, by the name its block gives. */
  files: Map<string, Uint8Array<ArrayBuffer>>;
  /** The URL of a note, and of one of its headings by id, on the public website. */
  noteUrl(slug: string, id?: string): string;
  /** The day the document says it was exported. */
  date: Date;
}

/**
 * One file format that notes can be exported to, in a folder of its own beside this file. It knows documents and no
 * components, so a component works in every format, and every format shows every component.
 */
export interface Exporter<Options> {
  /** What the reader can choose, each with its default. */
  options: z.ZodType<Options>;
  render(doc: Doc<never>, options: Options, around: Surroundings): Promise<Blob>;
}
