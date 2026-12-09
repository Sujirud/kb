import { defineComponent, z, type KbNode } from '@kb/core';

const isTag = (node: KbNode, name: string) => node.type === 'tag' && node.name === name;
const nodes = z.array(z.custom<KbNode>());

export default defineComponent({
  name: 'steps',
  category: 'structure',
  summary: 'Numbered steps of a procedure, each with a title and optional hints.',
  attributes: z.object({}),
  childTags: {
    step: z.object({
      title: z.string().max(60).describe('What the step does, in a few words'),
      minutes: z.int().min(1).max(600).optional().describe('About how long the step takes'),
    }),
    hint: z.object({}),
  },
  children: {
    extract: (node) =>
      node.children.filter((child) => isTag(child, 'step')).map((step) => ({
        title: step.attributes.title,
        minutes: step.attributes.minutes,
        body: step.children.filter((child) => !isTag(child, 'hint')),
        hints: step.children.filter((child) => isTag(child, 'hint')).flatMap((hint) => hint.children),
      })),
    schema: z.array(z.object({ title: z.string(), minutes: z.int().optional(), body: nodes, hints: nodes })).min(1, 'it needs at least one {% step %}'),
  },
  toDocument: ({ children }, context) => [
    {
      type: 'list',
      ordered: true,
      items: children.map((step) => [
        { type: 'paragraph', text: [{ type: 'strong', children: [{ type: 'text', text: step.minutes ? `${step.title} (${step.minutes} min)` : step.title }] }] },
        ...context.blocks(step.body),
        ...(step.hints.length > 0 ? [{ type: 'box' as const, tone: 'tip' as const, blocks: context.blocks(step.hints) }] : []),
      ]),
    },
  ],
  // The check and the catalog never show a component, so a fixture needs no view.
  render: async () => ({ default: () => null }),
});
