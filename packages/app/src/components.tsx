import {
  componentData,
  componentUses,
  createRegistry,
  inNoteFolder,
  type ComponentData,
  type KbNode,
  type Note,
  type Picture,
  type PictureProps,
  type SomeComponent,
  type Theme,
  type ViewProps,
} from '@kb/core';
import { Component, createContext, useCallback, useContext, type ComponentType, type ReactNode } from 'react';
import { ErrorBox } from './error-box.tsx';
import { rootPref, useRootPref } from './prefs.ts';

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

/**
 * What a component's render() loads: the view, and optionally `prepare`, which readies what the view shows for
 * the given uses of the component, such as diagrams to draw, before the note shows, and `picture`, which draws a use
 * for an exported document, or gives nothing when that use has no picture.
 */
interface ViewModule {
  default: ComponentType<ViewProps<Record<string, unknown>, unknown, ReactNode>>;
  prepare?(uses: ComponentData<Record<string, unknown>, unknown>[], theme: Theme): Promise<void>;
  picture?(props: PictureProps<Record<string, unknown>, unknown>): Promise<Picture | undefined>;
}

const views = new Map<SomeComponent, ViewModule>();
/** Why the view of a component could not be loaded or prepared for the note showing. */
const unloaded = new Map<SomeComponent, unknown>();

async function loadView(component: SomeComponent): Promise<ViewModule> {
  let view = views.get(component);
  if (view === undefined) {
    view = (await component.render()) as ViewModule;
    views.set(component, view);
  }
  return view;
}

/**
 * Loads the views of the components a note uses, and what each prepares. The note waits for them, so it appears
 * whole: a view that came later would push the text below it down, after a link to a heading has already scrolled
 * to it.
 */
export async function loadViews(body: KbNode): Promise<void> {
  const used = new Map<SomeComponent, ComponentData<Record<string, unknown>, unknown>[]>();
  for (const { component, node } of componentUses(body, registry)) {
    const uses = used.get(component) ?? [];
    used.set(component, uses);
    try {
      uses.push(componentData(component, node));
    } catch {
      // A use the schemas reject shows an error box, with nothing to prepare.
    }
  }
  const theme = rootPref<Theme>('theme', 'light');
  await Promise.all(
    [...used].map(async ([component, uses]) => {
      unloaded.delete(component);
      try {
        const view = await loadView(component);
        await view.prepare?.(uses, theme);
      } catch (error) {
        // Each use shows the error in its place, and the rest of the note still shows; a part of the app that an
        // open page asks for may be gone once the site is published again.
        unloaded.set(component, error);
      }
    }),
  );
}

/** The picture of a component's tag or fence for an exported document; undefined when it has none. Throws why it cannot be drawn. */
export async function drawPicture(component: SomeComponent, node: KbNode, urls: Pick<PictureProps, 'documentUrl' | 'fileUrl'>): Promise<Picture | undefined> {
  const { picture } = await loadView(component);
  if (picture === undefined) throw new Error(`The view of ${component.name} exports no picture, which its toDocument asks for.`);
  return picture({ data: componentData(component, node), ...urls });
}

/** How each use on the page that its reader can change draws itself as it is now; see ViewProps.livePicture. */
export const livePictures = new Map<KbNode, () => Promise<Picture | undefined>>();

/** The note whose body is showing: its path and issues place an error box. */
export const NoteFile = createContext<Pick<Note, 'path' | 'issues'>>({ path: '', issues: [] });

interface TagProps {
  component: SomeComponent;
  node: KbNode;
  markdown: (nodes: KbNode[]) => ReactNode;
  documentUrl: (attribute: string) => string;
  fileUrl: (attribute: string) => string;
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

/** The title of what stands in place of a component that cannot be shown. */
export const failed = (component: SomeComponent) => `องค์ประกอบ ${component.name} แสดงไม่ได้`;
const STOPS = /^(component|tag|file)\//;

/**
 * Why a component's tag or fence cannot be shown, and where, when kb check reports it at the tag or inside it, in the
 * words an author fixes it by. Only an error about the tag, its attributes or its files stops a component; one about a
 * link or a footnote inside it does not.
 */
export function problemOf(node: KbNode, { path, issues }: Pick<Note, 'path' | 'issues'>): { message: string; where: string } | undefined {
  const issue = issues.find(({ severity, rule, line }) => severity === 'error' && STOPS.test(rule) && line >= node.loc.start && line <= node.loc.end);
  return issue && { message: `${issue.message}\n${issue.hint}`, where: `${path}:${issue.line}:${issue.col}` };
}

function ComponentView({ component, node, markdown, documentUrl, fileUrl }: TagProps) {
  const noteFile = useContext(NoteFile);
  const [theme] = useRootPref<Theme>('theme', 'light');
  const livePicture = useCallback((draw: () => Promise<Picture | undefined>) => {
    livePictures.set(node, draw);
    return () => {
      livePictures.delete(node);
    };
  }, [node]);
  const reported = (error: unknown) => {
    const problem = problemOf(node, noteFile);
    if (problem === undefined) throw error;
    return <ErrorBox title={failed(component)} {...problem} />;
  };
  let data;
  try {
    data = componentData(component, node);
  } catch (error) {
    return reported(error);
  }
  // Core gives a file only when it is in the note's folder, which is all the app can serve. A fence names no file.
  const outside = component.fence ? undefined : Object.entries(component.files ?? {}).find(([attribute, kind]) => inNoteFolder(kind) && node.attributes[attribute] !== undefined && node.files?.[attribute] === undefined);
  if (outside) return reported(new Error(`The ${outside[0]} attribute names a file outside the note's folder.`));
  if (unloaded.has(component)) throw unloaded.get(component);
  const View = views.get(component)?.default;
  if (View === undefined) throw new Error(`The view of ${component.name} was not loaded before its note was shown.`);
  // The content starts below the opening tag, or below the opening line of a fence.
  const start = node.open?.end ?? node.loc.start;
  const errorBox = ({ title, message, line, file }: { title: string; message: string; line?: number; file?: string }) => {
    const where = file === undefined
      ? `${noteFile.path}:${line === undefined ? node.loc.start : start + line}`
      : `${node.files?.[file] ?? noteFile.path}${line === undefined ? '' : `:${line}`}`;
    return <ErrorBox title={title} message={message} where={where} />;
  };
  return <View data={data} markdown={markdown} theme={theme} documentUrl={documentUrl} fileUrl={fileUrl} errorBox={errorBox} livePicture={livePicture} />;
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
