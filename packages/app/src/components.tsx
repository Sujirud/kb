import { componentData, createRegistry, type KbNode, type SomeComponent, type ViewProps } from '@kb/core';
import { lazy, Suspense, type ComponentType, type LazyExoticComponent, type ReactNode } from 'react';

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

const views = new Map<SomeComponent, LazyExoticComponent<View>>();

function viewOf(component: SomeComponent): LazyExoticComponent<View> {
  let view = views.get(component);
  if (view === undefined) {
    view = lazy(() => component.render() as Promise<{ default: View }>);
    views.set(component, view);
  }
  return view;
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
  const View = viewOf(component);
  return (
    <Suspense fallback={null}>
      <View data={data} markdown={markdown} />
    </Suspense>
  );
}
