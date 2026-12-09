import { componentData, componentOf, createRegistry, type Issue, type KbNode, type SomeComponent, type ViewProps } from '@kb/core';
import { Component, createContext, useContext, type ComponentType, type ReactNode } from 'react';
import { ErrorBox } from './error-box.tsx';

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
    const component = componentOf(registry, node);
    if (component && !views.has(component)) used.add(component);
    node.children.forEach(visit);
  };
  visit(body);
  await Promise.all([...used].map(async (component) => views.set(component, (await component.render()).default as View)));
}

/** The note whose body is showing: its path and issues place an error box. */
export const NoteFile = createContext<{ path: string; issues: Issue[] }>({ path: '', issues: [] });

interface TagProps {
  component: SomeComponent;
  node: KbNode;
  markdown: (nodes: KbNode[]) => ReactNode;
}

/** A component's tag or fence, shown by the component's view, or by an error box when it cannot be. */
export function ComponentTag(props: TagProps) {
  const { path } = useContext(NoteFile);
  return (
    <Boundary node={props.node} title={failed(props.component)} where={`${path}:${props.node.loc.start}`}>
      <ComponentView {...props} />
    </Boundary>
  );
}

const failed = (component: SomeComponent) => `องค์ประกอบ ${component.name} แสดงไม่ได้`;

function ComponentView({ component, node, markdown }: TagProps) {
  const { path, issues } = useContext(NoteFile);
  let data;
  try {
    data = componentData(component, node);
  } catch (error) {
    // kb check reported why at the tag or inside it, in the words an author fixes it by.
    const issue = issues.find((i) => i.severity === 'error' && i.line >= node.loc.start && i.line <= node.loc.end);
    if (issue === undefined) throw error;
    const message = issue.hint === undefined ? issue.message : `${issue.message}\n${issue.hint}`;
    return <ErrorBox title={failed(component)} message={message} where={`${path}:${issue.line}:${issue.col}`} />;
  }
  const View = views.get(component);
  if (View === undefined) throw new Error(`The view of ${component.name} was not loaded before its note was shown.`);
  return <View data={data} markdown={markdown} />;
}

/** Shows an error box in place of a component that throws, so the rest of the note still shows. */
class Boundary extends Component<{ node: KbNode; title: string; where: string; children: ReactNode }, { node?: KbNode; message?: string }> {
  state: { node?: KbNode; message?: string } = {};

  static getDerivedStateFromError(error: unknown) {
    return { message: error instanceof Error ? error.message : String(error) };
  }

  // The nodes of another version of the note may show without an error, so they start without one.
  static getDerivedStateFromProps(props: { node: KbNode }, state: { node?: KbNode }) {
    return props.node === state.node ? null : { node: props.node, message: undefined };
  }

  render() {
    const { message } = this.state;
    if (message === undefined) return this.props.children;
    return <ErrorBox title={this.props.title} message={message} where={this.props.where} />;
  }
}
