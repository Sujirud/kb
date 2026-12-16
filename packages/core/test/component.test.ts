import { describe, expect, test } from 'vitest';
import { createRegistry, z } from '../src/index.ts';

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
  });
});
