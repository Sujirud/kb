import { componentData, createRegistry, type KbNode, type SomeComponent, type ViewProps } from '@kb/core';
import type { ComponentType, ReactNode } from 'react';

/**
 * Every component in components/ of this repository, found by the build, so a new folder needs no list to edit:
 * kb serve builds the app again when components/ changes. Views load only when a note uses their tag.
 */
export const registry = createRegistry(
  Object.fromEntries(
    Object.entries(import.meta.glob('../../../components/*/component.ts', { eager: true, import: 'default' })).map(([file, definition]) => [
      file.split('/').at(-2)!,
      definition,
    ]),
  ),
);

type View = ComponentType<ViewProps<Record<string, unknown>, unknown, ReactNode>>;

const views = new Map<SomeComponent, View>();

/**
 * Loads the views of the components a note uses. The note waits for them, so it appears whole: a view that came
 * later would push the text below it down, after a link to a heading has already scrolled to it.
 */
export async function loadViews(body: KbNode): Promise<void> {
  const used = new Set<SomeComponent>();
  const visit = (node: KbNode) => {
    const component = node.type === 'tag' && node.name !== undefined ? registry.components.get(node.name) : undefined;
    if (component && !views.has(component)) used.add(component);
    node.children.forEach(visit);
  };
  visit(body);
  await Promise.all([...used].map(async (component) => views.set(component, (await component.render()).default as View)));
}

/** A component's tag, shown by the component's view. */
export function ComponentTag({ component, node, markdown }: { component: SomeComponent; node: KbNode; markdown: (nodes: KbNode[]) => ReactNode }) {
  let data;
  try {
    data = componentData(component, node);
  } catch {
    // Attributes or content the schemas reject show the tag's content as it is, as for a tag no component defines.
    return <>{markdown(node.children)}</>;
  }
  const View = views.get(component);
  if (View === undefined) throw new Error(`The view of ${component.name} was not loaded before its note was shown.`);
  return <View data={data} markdown={markdown} />;
}
