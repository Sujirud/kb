import { defineComponent, idSchema, z } from '@kb/core';

export default defineComponent({
  name: 'poll',
  category: 'review',
  summary: 'Questions, each marked with an id.',
  attributes: z.object({}),
  childTags: { ask: z.object({ id: idSchema }) },
  toDocument: () => [],
  // The check never shows a component, so a fixture needs no view.
  render: async () => ({ default: () => null }),
});
