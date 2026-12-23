import { defineComponent, z } from '@kb/core';

/** The tallest a widget's frame grows, in pixels; a taller widget scrolls inside it. */
export const MAX_HEIGHT = 1600;

export default defineComponent({
  name: 'widget',
  category: 'interactive',
  summary: "An interactive figure, such as a chart with a slider, from an HTML file in the note's folder that runs in a sandbox.",
  attributes: z.object({
    src: z.string().regex(/\.html$/).describe("Path of the widget's HTML file from the note's folder, such as widgets/packet-loss.html"),
    libs: z
      .array(z.string().regex(/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/))
      .optional()
      .describe('Libraries from vendor/ that the script uses, such as ["d3"] for vendor/d3.js'),
    data: z.string().regex(/\.(csv|json)$/).optional().describe("Path of a CSV or JSON file from the note's folder for the widget to read"),
    height: z.int().min(40).max(MAX_HEIGHT).describe('About how tall the widget is, in pixels; the page keeps that much room while it loads'),
  }),
  files: { src: 'document', data: 'data', libs: 'libraries' },
  // Paper cannot run the script, so a widget needs text inside its tag or a picture from kb.onExport.
  checkFiles: ({ attributes, children }, { src }) =>
    children.length > 0 || /\bkb\.onExport\s*\(/.test(src ?? '')
      ? []
      : [{
          rule: 'no-print-form',
          message: `This widget has nothing to show on paper: the tag has no text inside, and ${attributes.src} never calls kb.onExport. ` +
            'Write what the widget shows between {% widget %} and {% /widget %}, or draw it with kb.onExport.',
        }],
  toDocument: ({ children }, context) => [
    context.drawing(),
    ...context.blocks(children),
    { type: 'link', label: 'เล่นแบบโต้ตอบได้ที่' },
  ],
  omittable: { label: 'Widget', hint: 'เป็นภาพ พร้อมลิงก์และ QR ไปหน้าเว็บ' },
  render: () => import('./Widget.tsx'),
});
