import { describe, expect, test } from 'vitest';
import { createRegistry, defineFence, z } from '../src/index.ts';

const box = { name: 'box', category: 'text', summary: 'A box.', attributes: z.object({}), toDocument: () => [], render: async () => ({ default: null }) };

describe('createRegistry', () => {
  test('stops at a component that breaks a rule, naming its file', () => {
    expect(() => createRegistry({ box: { ...box, name: 'boxes' } })).toThrow('components/box/component.ts: name must be "box", the name of its folder.');
    expect(() => createRegistry({ box: { ...box, toDocument: undefined } })).toThrow('components/box/component.ts: toDocument must be a function.');
    expect(() => createRegistry({ box: { ...box, attributes: { title: z.string() } } })).toThrow(
      'components/box/component.ts: attributes must be a z.object({ ... }), even an empty one.',
    );
    expect(() => createRegistry({ box: { ...box, childTags: { quiz: z.object({}) } }, quiz: { ...box, name: 'quiz' } })).toThrow(
      'components/box/component.ts: child tag "quiz" has the name of a component.',
    );
    expect(() => createRegistry({ box: { ...box, files: { src: 'note' } } })).toThrow('components/box/component.ts: files names "src", which is not one of its attributes.');
    expect(() => createRegistry({ box: { ...box, searchAttributes: ['title'] } })).toThrow(
      'components/box/component.ts: searchAttributes names "title", which is not one of its attributes.',
    );
    expect(() => createRegistry({ box: { ...box, omittable: true } })).toThrow('components/box/component.ts: omittable must have a label, which readers see.');
  });

  test('keeps a code fence apart from tags, and stops at one that has a part only a tag has', () => {
    const chart = defineFence({ name: 'chart', category: 'diagram', summary: 'A chart.', toDocument: () => [], render: async () => ({ default: null }) });
    const registry = createRegistry({ box, chart });
    expect([...registry.tags.keys()]).toEqual(['box']);
    expect([...registry.fences.keys()]).toEqual(['chart']);
    expect(() => createRegistry({ chart: { ...chart, searchText: () => [] } })).toThrow(
      'components/chart/component.ts: a code fence has no searchText: that is for a component written as a tag.',
    );
    expect(() => createRegistry({ chart: { ...chart, attributes: z.object({}) } })).toThrow(
      'components/chart/component.ts: a code fence has no attributes: that is for a component written as a tag.',
    );
    expect(() => createRegistry({ box: { ...box, fence: 'yes' } })).toThrow(
      'components/box/component.ts: fence must be true; define a component written as a code fence with defineFence.',
    );
  });
});
