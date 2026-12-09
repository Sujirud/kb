import { defineFence } from '@kb/core';

export default defineFence({
  name: 'mermaid',
  category: 'diagram',
  summary: 'A flowchart, sequence or other diagram in Mermaid syntax.',
  toDocument: ({ children }) => [{ type: 'mermaid', source: children }],
  // The check and the catalog never show a component, so a fixture needs no view.
  render: async () => ({ default: () => null }),
});
