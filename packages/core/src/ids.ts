import { z } from './zod.ts';

/**
 * The schema of an attribute that marks a tag for good, such as a question's id: six lowercase letters and digits,
 * unique across the knowledge base. A tag schema whose attribute is this schema itself gets one written by kb fmt when
 * it is missing, and kb check reports one that is missing or that another tag has too. It never changes once written,
 * so anything kept about a tag apart from its note can key on it, however the tag's words change or its note moves.
 */
export const idSchema = z
  .string()
  .regex(/^[a-z0-9]{6}$/)
  .describe('Marks it for good across the knowledge base; leave it out of a new one, for kb fmt to write, and never change it');

/** An id as a tag carries it, where it is written in a note. */
export interface IdReference {
  id: string;
  line: number;
  col: number;
}

/** The attribute of a tag's schema that holds its id, if it has one. */
export function idAttribute(schema: z.ZodObject): string | undefined {
  return Object.entries(schema.shape).find(([, attribute]) => attribute === idSchema)?.[0];
}

const LETTERS = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** A new id that is not in `taken`, which then holds it too. */
export function newId(taken: Set<string>): string {
  // 36^6 ids leave a collision with a few thousand taken ones unlikely, so this rarely draws twice.
  for (;;) {
    const id = Array.from({ length: 6 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');
    if (taken.has(id)) continue;
    taken.add(id);
    return id;
  }
}
