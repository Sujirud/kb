import { defineFence } from '@kb/core';

export default defineFence({
  name: 'mermaid',
  category: 'diagram',
  summary: 'A flowchart, sequence diagram or other diagram in Mermaid syntax, drawn in the colours and font of the page.',
  toDocument: (_, context) => [context.drawing()],
  omittable: { label: 'แผนภาพ' },
  render: () => import('./Mermaid.tsx'),
});
