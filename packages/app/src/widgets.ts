import type { KbNode, SomeComponent } from '@kb/core';

/** The HTML files of the note that a use of a component runs as widget documents, by attribute. */
export function widgetFiles(component: SomeComponent, node: KbNode): Record<string, string> {
  return Object.fromEntries(
    Object.entries(component.files ?? {}).flatMap(([attribute, kind]) => {
      const path = node.files?.[attribute];
      return kind === 'file' && path?.endsWith('.html') ? [[attribute, path]] : [];
    }),
  );
}

/** The libraries a use of a component asks for: the names in its attributes of the "libraries" kind, in order. */
export function widgetLibraries(component: SomeComponent, node: KbNode): string[] {
  return Object.entries(component.files ?? {}).flatMap(([attribute, kind]) => {
    const names = node.attributes[attribute];
    return kind === 'libraries' && Array.isArray(names) ? names.filter((name) => typeof name === 'string') : [];
  });
}
