import { defineComponent, idSchema, isTag, nodesSchema, someNode, strayParts, straySchema, z, type KbNode } from '@kb/core';

/** What readers call them. */
export const LABEL = 'แฟลชการ์ด';

export interface Card {
  /** Missing only until kb fmt writes it, which kb check asks for. */
  id?: string;
  /** What the reader sees first: the text of the paragraph before the card's {% back %}. */
  front: KbNode[];
  /** What the reader sees once they turn the card: the text of the paragraph in its {% back %}. */
  back: KbNode[];
}

/** A card: what comes before its {% back %} as its front, and the back's content. Anything after the back is `stray`. */
function readCard(card: KbNode) {
  const at = card.children.findIndex((node) => isTag(node, 'back'));
  const { id } = card.attributes;
  return {
    id: typeof id === 'string' ? id : undefined,
    front: at === -1 ? card.children : card.children.slice(0, at),
    back: at === -1 ? [] : card.children[at].children,
    loc: card.loc,
    stray: strayParts(at === -1 ? [] : card.children.slice(at + 1)),
  };
}

// The text a side may hold: a paragraph, with emphasis, inline code and line breaks.
const TEXT = new Set(['paragraph', 'text', 'softbreak', 'hardbreak', 'strong', 'em', 's', 'code']);

/**
 * A side of a card is one paragraph of text, read as its inline content: a card is ruled for lines of text, an
 * exported document puts each side in a cell of a table, and the whole card is a button, which can hold no link.
 */
const side = (message: string) =>
  nodesSchema
    .refine((nodes) => nodes.length === 1 && nodes[0].type === 'paragraph', message)
    .refine((nodes) => !someNode(nodes, (node) => !TEXT.has(node.type)), 'a side of a {% card %} holds only text, with emphasis or inline code: the whole card turns at a tap, so it holds no link, picture or footnote')
    .transform(([paragraph]) => paragraph.children);

const cardSchema = z
  .object({
    stray: straySchema('a {% card %} holds its front, then one {% back %}, and nothing after it'),
    id: z.string().optional(),
    front: side('each {% card %} starts with its front, one paragraph of text before its {% back %}'),
    back: side('each {% card %} ends with a {% back %} that holds one paragraph of text, the answer to its front'),
  })
  .transform(({ stray, ...card }): Card => card);

export default defineComponent({
  name: 'flashcards',
  category: 'review',
  summary: 'Cards with a question or a term on the front and its answer on the back, for recalling facts at the end of a section; readers turn one card at a time.',
  attributes: z.object({}),
  childTags: {
    card: z.object({ id: idSchema }),
    back: z.object({}),
  },
  children: {
    extract: (flashcards) => ({
      stray: strayParts(flashcards.children.filter((node) => !isTag(node, 'card'))),
      cards: flashcards.children.filter((node) => isTag(node, 'card')).map(readCard),
    }),
    schema: z
      .object({
        stray: straySchema('everything in a {% flashcards %} goes inside a {% card %}'),
        cards: z.array(cardSchema).min(1, 'it needs at least one {% card %}'),
      })
      .transform(({ cards }) => cards),
  },
  toDocument: ({ children }, context) => [
    { type: 'cards', label: LABEL, cards: children.map((card) => ({ front: context.inline(card.front), back: context.inline(card.back) })) },
  ],
  // Search finds a card by its front, and never by its back, which answers it.
  searchText: (cards) => cards.map((card) => card.front),
  omittable: { label: LABEL },
  render: () => import('./Flashcards.tsx'),
});
