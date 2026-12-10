import { defineComponent, z } from '@kb/core';

export default defineComponent({
  name: 'widget',
  category: 'interactive',
  summary: 'An interactive figure from an HTML file in the note folder.',
  attributes: z.object({
    src: z.string().regex(/\.html$/).describe('Path of the HTML file'),
    libs: z.array(z.string()).optional().describe('Libraries from vendor/'),
    data: z.string().optional().describe('Path of a data file'),
    height: z.int().describe('Height in pixels'),
  }),
  files: { src: 'note', data: 'note', libs: 'libraries' },
  checkFiles: ({ attributes, children }, { src }) =>
    children.length > 0 || src.includes('kb.onExport(')
      ? []
      : [{ rule: 'no-print-form', message: `This widget has nothing to show on paper: the tag has no text inside, and ${attributes.src} never calls kb.onExport.` }],
  toDocument: () => [],
  // The check and the catalog never show a component, so a fixture needs no view.
  render: async () => ({ default: () => null }),
});
