import { DataError, parseData, z } from '@kb/core';

/** The attributes of the tag that a widget's document is made and drawn from. */
export interface Attributes {
  src: string;
  data?: string;
  height: number;
}

/** What the helper in a widget document posts; anything else in a message event is not from the helper. */
export const message = z.discriminatedUnion('type', [
  z.object({ kb: z.literal(1), type: z.literal('ready') }),
  z.object({ kb: z.literal(1), type: z.literal('height'), height: z.number().nonnegative() }),
  z.object({ kb: z.literal(1), type: z.literal('export'), image: z.string().nullable() }),
  z.object({ kb: z.literal(1), type: z.literal('error'), message: z.string(), line: z.int().positive().optional() }),
]);

export interface Problem {
  message: string;
  line?: number;
}

/** The widget's data file as the widget gets it, or why it cannot be read. */
export type Read = { data: unknown } | { problem: Problem };

/** The document's origin is opaque, so a message to it can only name any origin. */
export function post(document: Window | null | undefined, value: Record<string, unknown>): void {
  document?.postMessage({ kb: 1, ...value }, '*');
}

/** A CSV file as an array of objects keyed by its header row, and a JSON file as what it holds. */
export async function readData(url: string, file: string): Promise<Read> {
  try {
    const response = await fetch(url);
    if (response.status === 404) return { problem: { message: `There is no file ${file} in the note's folder.` } };
    if (!response.ok) return { problem: { message: `${response.status} ${response.statusText} for ${file}` } };
    const text = await response.text();
    return { data: parseData(file, text) };
  } catch (error) {
    return { problem: { message: error instanceof Error ? error.message : String(error), line: error instanceof DataError ? error.line : undefined } };
  }
}
