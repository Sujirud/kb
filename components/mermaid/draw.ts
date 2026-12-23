import type { Theme } from '@kb/core';
import type { MermaidConfig } from 'mermaid';

/** A diagram as SVG markup, with the size of its viewBox, in which its labels are LABEL pixels. */
export interface Drawing {
  svg: string;
  width: number;
  height: number;
}

/** Why a diagram could not be drawn, with its line in the diagram, from 1, when Mermaid gives one. */
export interface Failure {
  message: string;
  line?: number;
}

/** The size labels are drawn at, in pixels; a drawing is scaled as a whole, on the page and on paper. */
export const LABEL = 16;

/** Drawings that are done, by theme and source, so a note that shows again needs no drawing. */
const drawn = new Map<string, Drawing | Failure>();
const KEEP = 200;
const drawing = new Map<string, Promise<Drawing | Failure>>();
// Mermaid keeps one configuration for the page, so one diagram is drawn at a time, each with its own.
let queue: Promise<unknown> = Promise.resolve();
let count = 0;
let library: Promise<typeof import('mermaid').default> | undefined;

const key = (source: string, theme: Theme) => `${theme}\n${source}`;

/** The diagram drawn for the theme, if it is done. */
export function drawnFor(source: string, theme: Theme): Drawing | Failure | undefined {
  return drawn.get(key(source, theme));
}

/** Draws the diagram in the theme the page shows now, which must be the given one; never rejects. */
export function draw(source: string, theme: Theme): Promise<Drawing | Failure> {
  const id = key(source, theme);
  const done = drawn.get(id);
  if (done !== undefined) return Promise.resolve(done);
  let running = drawing.get(id);
  if (running === undefined) {
    // The colours are read now, while the page shows the theme the diagram is drawn for.
    const style = getComputedStyle(document.documentElement);
    const config = configFor((name) => style.getPropertyValue(`--${name}`).trim(), theme === 'dark');
    running = render(source, config).then((value) => {
      drawing.delete(id);
      drawn.set(id, value);
      if (drawn.size > KEEP) drawn.delete(drawn.keys().next().value!);
      return value;
    });
    drawing.set(id, running);
  }
  return running;
}

/** Mermaid is large, so it loads only for a note with a diagram, and loads again after a failed try. */
function load() {
  library ??= import('mermaid').then(
    (module) => module.default,
    (error: unknown) => {
      library = undefined;
      throw error;
    },
  );
  return library;
}

/** Mermaid's settings with the colours and the font that `token` gives by the names of the app's tokens. */
export function configFor(token: (name: string) => string, darkMode = false): MermaidConfig {
  const font = token('font');
  return {
    startOnLoad: false,
    securityLevel: 'strict',
    theme: 'base',
    // The neo look draws gradients and shadows that no token gives.
    look: 'classic',
    fontFamily: font,
    themeVariables: {
      darkMode,
      fontFamily: font,
      fontSize: `${LABEL}px`,
      background: token('card'),
      primaryColor: token('dg-node'),
      primaryBorderColor: token('dg-node-line'),
      primaryTextColor: token('ink'),
      textColor: token('ink'),
      lineColor: token('dg-line'),
      // Without it, labels on lines get Mermaid's own pink.
      edgeLabelBackground: token('card'),
      actorBkg: token('dg-node'),
      actorBorder: token('dg-node-line'),
      actorTextColor: token('ink'),
      signalColor: token('dg-line'),
      signalTextColor: token('ink'),
      // Mermaid derives the colours below from the ones above, as hues no token gives.
      secondaryColor: token('dg-node'),
      tertiaryColor: token('card'),
      noteBkgColor: token('dg-node'),
      noteBorderColor: token('dg-node-line'),
      noteTextColor: token('ink'),
      clusterBkg: token('card'),
      clusterBorder: token('rule-2'),
      titleColor: token('ink'),
      ...pieColours(token),
    },
    // Mermaid leaves the end of the name under a stick figure out of the height, so the margin holds it.
    sequence: { actorFontSize: LABEL, messageFontSize: LABEL, noteFontSize: LABEL, diagramMarginY: 14 },
  };
}

/** A pie's slices take the diagram fills in turn, divided by lines in the frame's colour. */
function pieColours(token: (name: string) => string): Record<string, string> {
  const fills = [token('dg-node'), token('dg-node-line'), token('rule-2')];
  const slices = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`pie${i + 1}`, fills[i % fills.length]]));
  return {
    ...slices,
    pieStrokeColor: token('card'),
    pieOuterStrokeColor: token('dg-node-line'),
    pieTitleTextColor: token('ink'),
    pieSectionTextColor: token('ink'),
    pieLegendTextColor: token('ink'),
    pieOpacity: '1',
  };
}

/**
 * Draws a diagram once those asked for before it are done; never rejects. `prepare` runs right before Mermaid lays
 * the diagram out, and what it returns runs right after.
 */
export function render(source: string, config: MermaidConfig, prepare?: () => () => void): Promise<Drawing | Failure> {
  const result = queue.then(() => renderNow(source, config, prepare));
  queue = result;
  return result;
}

async function renderNow(source: string, config: MermaidConfig, prepare?: () => () => void): Promise<Drawing | Failure> {
  const id = `kb-mermaid-${++count}`;
  let restore: (() => void) | undefined;
  try {
    const mermaid = await load();
    // Mermaid measures each label as it lays the diagram out, so it must measure the font the page shows.
    await document.fonts.load(`${LABEL}px ${config.fontFamily}`, 'กA').catch(() => undefined);
    mermaid.initialize(config);
    // Parsing first keeps a failed render from leaving its scratch elements in the page.
    await mermaid.parse(source);
    restore = prepare?.();
    const { svg } = await mermaid.render(id, withSeams(source));
    return sized(svg.replaceAll(SEAMS, ''));
  } catch (error) {
    document.getElementById(`d${id}`)?.remove();
    return failure(error);
  } finally {
    restore?.();
  }
}

/** Parts the words of a Thai label while Mermaid draws it: a space to break the label at, marked so that only it goes again. */
const SEAM = '\u200B ';
/** What is left of it in the drawing, which has no space where a line broke. */
const SEAMS = /\u200B ?/g;
const words = new Intl.Segmenter('th', { granularity: 'word' });

/**
 * The source with the words of the labels of loops and the like set apart. Mermaid breaks such a label only at spaces,
 * and a longer run of letters anywhere, with a hyphen, even between a Thai letter and its vowel.
 */
function withSeams(source: string): string {
  if (!/^\s*sequenceDiagram\b/m.test(source)) return source;
  return source.replace(/^\s*(loop|alt|else|opt|par|and|critical|option|break)[ \t].+$/gm, (line) =>
    line.replace(/[\u0E00-\u0E7F]+/g, (thai) => Array.from(words.segment(thai), ({ segment }) => segment).join(SEAM)),
  );
}

/** The drawing without the size Mermaid gives it, since the view sizes it from the viewBox. */
function sized(markup: string): Drawing {
  const template = document.createElement('template');
  template.innerHTML = markup;
  const svg = template.content.querySelector('svg')!;
  const [, , width, height] = (svg.getAttribute('viewBox') ?? '').split(/[\s,]+/).map(Number);
  for (const name of ['width', 'height', 'style']) svg.removeAttribute(name);
  return { svg: svg.outerHTML, width, height };
}

function failure(error: unknown): Failure {
  const message = error instanceof Error ? error.message : String(error);
  // Parsers of the jison kind, such as flowchart and sequence, give the line; the others only say it in the message.
  const fromParser = (error as { hash?: { loc?: { first_line?: unknown } } } | null)?.hash?.loc?.first_line;
  const line = typeof fromParser === 'number' ? fromParser : Number(/\bline[: ]+(\d+)/i.exec(message)?.[1]);
  return Number.isInteger(line) && line > 0 ? { message, line } : { message };
}
