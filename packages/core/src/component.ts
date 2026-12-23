import { z } from './zod.ts';
import type { AnsweredQuestion, DocBlock, Inline } from './document.ts';
import type { KbNode } from './markdoc.ts';

/** What a component receives: its attributes as the schema reads them, defaults included, and its content. */
export interface ComponentData<A = Record<string, unknown>, C = KbNode[]> {
  attributes: A;
  /**
   * What `children.extract` read from the tag, or the tag's child nodes when the component has no extract;
   * for a component written as a code fence, the fence's text.
   */
  children: C;
}

/** Makes the blocks of an exported document that a component cannot write out itself. */
export interface DocumentContext {
  /** Blocks for Markdown content, made the same way as the rest of the note's body. */
  blocks(nodes: KbNode[]): DocBlock[];
  /** Text with marks for inline content, such as a title or a short answer. */
  inline(nodes: KbNode[]): Inline[];
  /** The place of the picture this use of the component draws in the browser, such as a diagram. */
  drawing(): DocBlock;
  /**
   * Questions to answer by choosing: the block shows them with a number each, under what readers call the component in
   * Thai, and their answers go to the end of the document.
   */
  choices(label: string, questions: AnsweredQuestion[]): DocBlock;
}

/** The reader's theme, which a view that draws its own colours, such as a diagram, follows. */
export type Theme = 'light' | 'dark';

/** What the app passes to a component's view; R is what the app renders nodes as. */
export interface ViewProps<A = Record<string, unknown>, C = KbNode[], R = unknown> {
  data: ComponentData<A, C>;
  /** Renders nodes of the note, such as the tag's content, the way the rest of the note is rendered. */
  markdown(nodes: KbNode[]): R;
  theme: Theme;
  /**
   * The URL of the document the app makes from the HTML file that an attribute of the "document" kind names, such
   * as a widget's src: the file as the body of a page with the app's fonts, base styles and widget helper, and the
   * libraries in vendor/ that the tag asks for.
   */
  documentUrl(attribute: string): string;
  /** The URL of the file in the note's folder that an attribute names, such as a widget's data; it changes when the file does. */
  fileUrl(attribute: string): string;
  /**
   * The app's error box, for a view to show in its place when its content cannot be shown, such as a diagram with
   * a syntax error: a Thai title, the English message, and the line of the problem from 1, within the content or,
   * given `file`, within the file that attribute names.
   */
  errorBox(problem: { title: string; message: string; line?: number; file?: string }): R;
  /**
   * For a view whose reader changes what it shows, such as a widget: takes the function that draws the use as the
   * reader has it now, which a document they export shows instead of what the module's `picture` draws, and returns
   * one that takes it back. `draw` gives nothing when it cannot, and `picture` draws the use then.
   */
  livePicture(draw: () => Promise<Picture | undefined>): () => void;
}

/**
 * What the app passes to the `picture` a view's module may export, which draws a use of the component for paper: its
 * data and the URLs of its files, as the view gets them.
 */
export type PictureProps<A = Record<string, unknown>, C = KbNode[]> = Pick<ViewProps<A, C>, 'data' | 'documentUrl' | 'fileUrl'>;

/**
 * A note on a computer, in pixels: how wide the frame of a component is, and how tall the text. Every device draws the
 * pictures of a document for this page, so that they are as large from each.
 */
export const PAGE = { frame: 770, text: 18 } as const;

/** A picture of a component for an exported document, always in the light theme. */
export interface Picture {
  /**
   * An <svg> element as text, or a PNG data URL. An <svg> is as large as its width and height say in pixels, or else
   * its viewBox, and without either as wide as PAGE.frame.
   */
  image: string;
  /** How many of its pixels are as tall as the text of the note, which sizes it on the page. */
  textSize: number;
}

/** What the files an attribute names are: see ComponentDefinition.files. */
export type FileKind = 'file' | 'document' | 'data' | 'libraries';

/** Whether an attribute of the kind names a file in the note's folder, which the website publishes with the note. */
export function inNoteFolder(kind: FileKind): boolean {
  return kind !== 'libraries';
}

/** The checkbox of a component on the page where readers choose what a document includes. */
export interface Omittable {
  /** What readers call the component, in Thai. */
  label: string;
  /** A few words on what the document shows of it, in Thai. */
  hint?: string;
  /** Whether it asks questions through `context.choices`, whose answers readers can leave out by themselves. */
  answers?: boolean;
}

/** What every component has, whether a note writes it as a tag or as a code fence; A and C are what toDocument gets. */
interface Definition<A, C> {
  /** The tag name, or the fence's language, which is also the name of the component's folder. */
  name: string;
  /** The catalog lists components of one category together. */
  category: string;
  /** One English sentence on what the component is for, shown in the catalog. */
  summary: string;
  /** The component in an exported document, such as a PDF, as blocks that no file format is tied to. */
  toDocument(data: ComponentData<A, C>, context: DocumentContext): DocBlock[];
  /** Lets readers leave the component out of a document they export; without it, every document includes it. */
  omittable?: Omittable;
  /** Loads the view the app shows. Only the app calls it: Node cannot load the .tsx file it imports. */
  render(): Promise<{ default: unknown }>;
}

/** A component written as a tag, {% name %}...{% /name %}, which defineComponent defines. */
export interface ComponentDefinition<A extends z.ZodObject = z.ZodObject, C = KbNode[]> extends Definition<z.output<A>, C> {
  /** A tag is no code fence: defineFence defines those. */
  fence?: undefined;
  /** The tag's attributes; the catalog builds its attribute table from this schema and each `describe`. */
  attributes: A;
  /** Tags used only inside this component, each with the schema of its attributes. */
  childTags?: Record<string, z.ZodObject>;
  /** Reads structured content, such as questions, from the tag; without it, the content is the tag's child nodes. */
  children?: { extract(node: KbNode): unknown; schema: z.ZodType<C> };
  /**
   * The attributes that name files, which kb check finds: "file" for a path to a file in the note's folder, which
   * the website publishes with the note; "document" for a path to an HTML file in the note's folder that the app
   * runs in a frame of its own, as a document that loads the libraries the same tag asks for;
   * "data" for a path to a data file in the note's folder, which the view reads with parseData and kb check reads
   * the same way; and "libraries" for a list of names of libraries in vendor/, each the file vendor/<name>.js.
   */
  files?: Record<string, FileKind>;
  /**
   * Checks a use of the component against the text of the files in the note's folder that its attributes name, such
   * as a widget's script, for what its schemas cannot see. kb check reports each problem under the rule
   * "<component>/<rule>"; the message says what is wrong and how to fix it.
   */
  checkFiles?(data: ComponentData<z.output<A>, C>, texts: Record<string, string>): { rule: string; message: string }[];
  /**
   * The parts of the content that search reads, each as a block of its own, for content that holds syntax readers
   * never see or answers they see only once they answer. Without it, or for content that does not fit the schema,
   * search reads the tag's content as written. It gets the content alone, so an attribute that kb check reports
   * never lets an answer through.
   */
  searchText?(content: C): KbNode[][];
  /**
   * The attributes whose values readers see as text, such as a callout's title, which search reads as written, each
   * as a block before the content. Search reads no other attribute, nor what the view shows in place of a missing
   * one, such as the name of a callout's type.
   */
  searchAttributes?: (keyof A['shape'] & string)[];
}

/**
 * A component written as a code fence in the language of its name, such as ```mermaid, which defineFence defines.
 * A fence has no attributes, and its content is the fence's text, so it has none of a tag's other parts.
 */
export interface FenceDefinition extends Definition<Record<string, never>, string> {
  fence: true;
}

/** Gives a component's definition its types; the registry finds it as the default export of components/<name>/component.ts. */
export function defineComponent<A extends z.ZodObject, C = KbNode[]>(definition: ComponentDefinition<A, C>): ComponentDefinition<A, C> {
  return definition;
}

/** Defines a component written as a code fence; the registry finds it as defineComponent's are found. */
export function defineFence(definition: Omit<FenceDefinition, 'fence'>): FenceDefinition {
  return { ...definition, fence: true };
}

/** Any component written as a tag, whatever its attributes and content, as the registry holds it. */
export type SomeTag = ComponentDefinition<z.ZodObject, unknown>;
/** Any component written as a code fence, as the registry holds it. */
export type SomeFence = Definition<Record<string, unknown>, unknown> & { fence: true };
/** Any component, as the registry holds it. */
export type SomeComponent = SomeTag | SomeFence;

export interface Registry {
  /** Every component by name, sorted by name. */
  components: ReadonlyMap<string, SomeComponent>;
  /** The components written as tags, by tag name. */
  tags: ReadonlyMap<string, SomeTag>;
  /** The components written as code fences, by the fence's language. */
  fences: ReadonlyMap<string, SomeFence>;
  /** For each child tag, the components it may be used inside. */
  parents: ReadonlyMap<string, string[]>;
}

/** The parts only a tag has, which a fence's definition must leave out. */
const TAG_ONLY = ['attributes', 'childTags', 'children', 'files', 'checkFiles', 'searchText', 'searchAttributes'] as const;

const NAME = /^[a-z0-9-]+$/;

/**
 * Checks each component, given by the name of its folder in components/, and indexes them by tag.
 * A component that breaks the rules stops the registry with an error that names its file.
 */
export function createRegistry(byFolder: Record<string, unknown>): Registry {
  const components = new Map<string, SomeComponent>();
  for (const folder of Object.keys(byFolder).sort()) {
    const file = `components/${folder}/component.ts`;
    if (!NAME.test(folder)) throw new Error(`components/${folder}/: component folder names may only use a-z, 0-9 and "-".`);
    const definition = byFolder[folder];
    if (typeof definition !== 'object' || definition === null) {
      throw new Error(`${file} must export its component as the default: export default defineComponent({ ... }).`);
    }
    const d = definition as Omit<Partial<SomeTag>, 'fence'> & { fence?: unknown };
    if (d.name !== folder) throw new Error(`${file}: name must be "${folder}", the name of its folder.`);
    for (const key of ['category', 'summary'] as const) {
      if (typeof d[key] !== 'string' || d[key].trim() === '') throw new Error(`${file}: ${key} must be non-empty text.`);
    }
    for (const key of ['toDocument', 'render'] as const) {
      if (typeof d[key] !== 'function') throw new Error(`${file}: ${key} must be a function.`);
    }
    if (d.omittable !== undefined && (typeof d.omittable.label !== 'string' || d.omittable.label.trim() === '')) {
      throw new Error(`${file}: omittable must have a label, which readers see.`);
    }
    if (d.fence === undefined) checkTag(d, file);
    else if (d.fence !== true) throw new Error(`${file}: fence must be true; define a component written as a code fence with defineFence.`);
    else {
      const extra = TAG_ONLY.find((key) => key in d);
      if (extra !== undefined) throw new Error(`${file}: a code fence has no ${extra}: that is for a component written as a tag.`);
    }
    components.set(folder, definition as SomeComponent);
  }

  const parents = new Map<string, string[]>();
  for (const definition of components.values()) {
    if (definition.fence) continue;
    for (const tag of Object.keys(definition.childTags ?? {})) {
      // A tag must mean one thing wherever it appears, or the check could not tell which rules apply.
      if (components.has(tag)) throw new Error(`components/${definition.name}/component.ts: child tag "${tag}" has the name of a component.`);
      parents.set(tag, [...(parents.get(tag) ?? []), definition.name]);
    }
  }
  const tags = new Map<string, SomeTag>();
  const fences = new Map<string, SomeFence>();
  for (const definition of components.values()) {
    if (definition.fence) fences.set(definition.name, definition);
    else tags.set(definition.name, definition);
  }
  return { components, tags, fences, parents };
}

/** Checks the parts of a component written as a tag. */
function checkTag(d: Omit<Partial<SomeTag>, 'fence'>, file: string): void {
  if (!(d.attributes instanceof z.ZodObject)) throw new Error(`${file}: attributes must be a z.object({ ... }), even an empty one.`);
  for (const [attribute, kind] of Object.entries(d.files ?? {})) {
    if (!(attribute in d.attributes.shape)) throw new Error(`${file}: files names "${attribute}", which is not one of its attributes.`);
    if (!['file', 'document', 'data', 'libraries'].includes(kind)) {
      throw new Error(`${file}: files.${attribute} must be "file", "document", "data" or "libraries".`);
    }
  }
  for (const key of ['checkFiles', 'searchText'] as const) {
    if (d[key] !== undefined && typeof d[key] !== 'function') throw new Error(`${file}: ${key} must be a function.`);
  }
  if (d.searchAttributes !== undefined && !Array.isArray(d.searchAttributes)) throw new Error(`${file}: searchAttributes must be a list of attribute names.`);
  for (const attribute of d.searchAttributes ?? []) {
    if (!(attribute in d.attributes.shape)) throw new Error(`${file}: searchAttributes names "${attribute}", which is not one of its attributes.`);
  }
  for (const [tag, schema] of Object.entries(d.childTags ?? {})) {
    if (!NAME.test(tag)) throw new Error(`${file}: child tag "${tag}" may only use a-z, 0-9 and "-".`);
    if (!(schema instanceof z.ZodObject)) throw new Error(`${file}: child tag "${tag}" must have a z.object({ ... }) for its attributes.`);
  }
}

/** The component that shows a node of a note body: a tag's component, or a code fence's; undefined for any other node. */
export function componentOf(registry: Registry, node: KbNode): SomeComponent | undefined {
  if (node.type === 'tag' && node.name !== undefined) return registry.tags.get(node.name);
  if (node.type === 'fence' && typeof node.attributes.language === 'string') return registry.fences.get(node.attributes.language);
  return undefined;
}

/** Every node of a note body that a component shows, with that component, from the top of the note down. */
export function componentUses(body: KbNode, registry: Registry): { node: KbNode; component: SomeComponent }[] {
  const uses: { node: KbNode; component: SomeComponent }[] = [];
  const visit = (node: KbNode) => {
    const component = componentOf(registry, node);
    if (component !== undefined) uses.push({ node, component });
    node.children.forEach(visit);
  };
  visit(body);
  return uses;
}

/** Reads a component's tag or fence with its schemas; throws when the attributes or the content do not fit them. */
export function componentData(definition: SomeComponent, node: KbNode): ComponentData<Record<string, unknown>, unknown> {
  if (definition.fence) return { attributes: {}, children: String(node.attributes.content ?? '').replace(/\n$/, '') };
  const attributes = definition.attributes.parse(node.attributes);
  const content = tagContent(definition, node);
  if (!content.success) throw content.error;
  return { attributes, children: content.data };
}

/**
 * A tag's content as its component reads it, whatever its attributes: what `children.extract` gives, checked
 * against `children.schema`, or the tag's child nodes when the component reads no structure from them. `extracted`
 * is what the schema checked, which the path of a problem leads into.
 */
export function tagContent(definition: SomeTag, node: KbNode): z.ZodSafeParseResult<unknown> & { extracted: unknown } {
  if (definition.children === undefined) return { success: true, data: node.children, extracted: node.children };
  const extracted = definition.children.extract(node);
  return { ...definition.children.schema.safeParse(extracted), extracted };
}
