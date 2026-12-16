import { defineComponent, z } from '@kb/core';

// A box of the fixture's own, whose rule over two attributes, that a warning needs a title, shows how kb check words
// a refine over several attributes.
export default defineComponent({
  name: 'infobox',
  category: 'text',
  summary: 'A boxed note, tip or warning set apart from the text around it.',
  attributes: z
    .object({
      type: z.enum(['note', 'tip', 'warning']).default('note').describe('How strongly the box stands out'),
      title: z.string().max(80).optional().describe('Heading at the top of the box'),
    })
    .refine((a) => a.type !== 'warning' || a.title !== undefined, 'a warning needs a title'),
  toDocument: ({ attributes, children }, context) => [
    { type: 'box', tone: attributes.type, ...(attributes.title && { title: [{ type: 'text', text: attributes.title }] }), blocks: context.blocks(children) },
  ],
  // The check and the catalog never show a component, so a fixture needs no view.
  render: async () => ({ default: () => null }),
});
