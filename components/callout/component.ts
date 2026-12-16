import { defineComponent, z } from '@kb/core';

/** Each type as readers name it: the heading of a box whose author gave no title. */
export const typeNames = { note: 'หมายเหตุ', tip: 'เคล็ดลับ', warning: 'คำเตือน' } as const;

export default defineComponent({
  name: 'callout',
  category: 'text',
  summary: 'A short note, tip or warning in a coloured box, set apart from the text around it.',
  attributes: z.object({
    type: z.enum(['note', 'tip', 'warning']).default('note').describe('note for an aside, tip for a rule of thumb, warning for a pitfall'),
    title: z.string().min(1).max(80).optional().describe('Plain-text heading of the box; without it, the box is headed with its type'),
  }),
  searchAttributes: ['title'],
  toDocument: ({ attributes, children }, context) => [
    {
      type: 'box',
      tone: attributes.type,
      title: [{ type: 'text', text: attributes.title ?? typeNames[attributes.type] }],
      blocks: context.blocks(children),
    },
  ],
  render: () => import('./Callout.tsx'),
});
