import type { KbNode, SomeComponent } from '@kb/core';

/**
 * Where the document of a widget is, from the site's base path: widgets/, then the vault path of its HTML file with
 * each library it asks for after a "+" before ".html", as in widgets/notes/net/tcp/widgets/loss+d3.html. Names under
 * notes/ and names of libraries hold no "+", so the path says both without a query, which a static website could
 * not answer.
 */
export function widgetPath(file: string, libraries: string[]): string {
  return `widgets/${file.slice(0, -'.html'.length)}${libraries.map((name) => `+${name}`).join('')}.html`;
}

/** The HTML file and the libraries of a widget document's path from the base; undefined for any other path. */
export function readWidgetPath(path: string): { file: string; libraries: string[] } | undefined {
  const match = /^widgets\/(notes\/[^+]+?)((?:\+[^+/]+)*)\.html$/.exec(path);
  return match === null ? undefined : { file: `${match[1]}.html`, libraries: match[2].split('+').slice(1) };
}

/** The HTML files of the note that a use of a component runs as widget documents, by attribute. */
export function widgetFiles(component: SomeComponent, node: KbNode): Record<string, string> {
  return Object.fromEntries(
    Object.entries(component.files ?? {}).flatMap(([attribute, kind]) => {
      const path = node.files?.[attribute];
      return kind === 'note' && path?.endsWith('.html') ? [[attribute, path]] : [];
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
