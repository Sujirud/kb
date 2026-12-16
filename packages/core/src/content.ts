import type { KbNode, Range } from './markdoc.ts';
import { z } from './zod.ts';

// Helpers for a component that reads structured content from its tag, with `children.extract` and `children.schema`.

/** Whether a node is the tag of the name, such as a {% question %} in a quiz. */
export function isTag(node: KbNode, name: string): boolean {
  return node.type === 'tag' && node.name === name;
}

/** Whether any of the nodes, or any node inside one, passes the test, such as a link inside an option. */
export function someNode(nodes: KbNode[], test: (node: KbNode) => boolean): boolean {
  return nodes.some((node) => test(node) || someNode(node.children, test));
}

/** Nodes of the note that the content passes on as they are, for the view to render. */
export const nodesSchema = z.array(z.custom<KbNode>());

/**
 * The places of nodes that belong nowhere in the content, for extract to give as `stray`: kb check reports a problem
 * at the `loc` of the part it is in, so each of them is reported at its own line.
 */
export function strayParts(nodes: KbNode[]): { loc: Range }[] {
  return nodes.map(({ loc }) => ({ loc }));
}

/**
 * Rejects every stray part with the message, which says what goes where. It comes first in its object, so kb check
 * reports a stray part before what is missing around it.
 */
export function straySchema(message: string) {
  return z.array(z.never({ error: message }));
}
