import type { Picture } from '@kb/core';
import { configFor, LABEL, render } from './draw.ts';

/** The colours of a printed diagram by the names of the app's tokens, on white whatever theme the page shows. */
const COLOURS: Record<string, string> = {
  font: '"Bai Jamjuree"',
  card: '#FFFFFF',
  ink: '#1F1E24',
  'rule-2': '#DDD6C8',
  'dg-node': '#FFF4C7',
  'dg-node-line': '#D9B84A',
  'dg-line': '#2950B0',
};
/** The line under each party of a sequence diagram. */
const LIFELINE = '#CFC6B4';
/** The height of a label beside the text of the note, the same in every diagram that fits the page. */
const LABEL_HEIGHT = 0.78;
/** The distance between the lines of a label, which Thai marks above and below the letters need, in em. */
const LINE_HEIGHT = 1.4;
/** The width, in pixels, of the kinds of diagram that would fill the page or the screen they are drawn on. */
const WIDTH = 770;

/**
 * Draws a diagram for an exported document, as large in every browser, so that its pages break at the same places
 * everywhere. Its labels are SVG text, because readers of SVG outside browsers know no HTML inside it, and it is drawn
 * tighter than on the page, because the width Mermaid leaves empty makes a wide diagram shrink, labels and all. Throws
 * what Mermaid says about a diagram it cannot draw.
 */
export async function drawForPaper(source: string): Promise<Picture> {
  const config = configFor((name) => COLOURS[name]);
  const drawing = await render(
    source,
    {
      ...config,
      htmlLabels: false,
      // Some shapes are drawn with random bends, which this keeps the same.
      handDrawnSeed: 1,
      themeVariables: { ...config.themeVariables, actorLineColor: LIFELINE },
      // The margin holds the frame of a group of parties, and the height keeps a number clear of the name of a stick figure.
      sequence: { ...config.sequence, diagramMarginX: 18, width: 120, height: 46, wrapPadding: 8, actorMargin: 40, messageMargin: 28, boxMargin: 8, noteMargin: 8 },
      flowchart: { nodeSpacing: 30, rankSpacing: 32, padding: 10, diagramPadding: 6, wrappingWidth: 260 },
      state: { nodeSpacing: 30, rankSpacing: 32, padding: 6 },
      gantt: { useWidth: WIDTH },
    },
    measureAlike,
  );
  if (!('svg' in drawing)) throw new Error(drawing.message);
  const { width, height } = drawing;
  return { image: standalone(drawing.svg, width, height), textSize: LABEL / LABEL_HEIGHT };
}

/** What Mermaid's stylesheet sets that shows on paper. */
const LOOK = [
  'display', 'opacity', 'fill', 'fill-opacity', 'stroke', 'stroke-opacity', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin',
  'font-family', 'font-size', 'font-style', 'font-weight', 'text-anchor', 'dominant-baseline',
];

/** The drawing as a picture on its own, with its size, for readers of SVG that know less than a browser. */
function standalone(markup: string, width: number, height: number): string {
  // Styles are known only in the page.
  const host = document.createElement('div');
  host.hidden = true;
  host.innerHTML = markup;
  document.body.append(host);
  try {
    const svg = host.querySelector('svg')!;
    centreStates(svg);
    const looks = [...svg.querySelectorAll<SVGElement>('*')].map((element) => {
      const style = getComputedStyle(element);
      return { element, look: LOOK.map((name) => [name, style.getPropertyValue(name)]) };
    });
    // Typst knows few of the selectors in the stylesheet, so each element gets what the stylesheet gives it.
    for (const { element, look } of looks) {
      element.removeAttribute('style');
      for (const [name, value] of look) if (value !== '') element.setAttribute(name, value);
    }
    svg.querySelectorAll('style').forEach((style) => style.remove());
    // A line shows through the half-transparent patch that Mermaid puts behind a label on it.
    for (const patch of svg.querySelectorAll('.edgeLabel rect')) {
      patch.setAttribute('fill', COLOURS.card);
      patch.setAttribute('opacity', '1');
    }
    // Beside an HTML label is a text for readers that know no HTML, which Mermaid paints in the colour of its box.
    for (const text of svg.querySelectorAll('switch text, switch tspan')) text.setAttribute('fill', COLOURS.ink);
    svg.setAttribute('width', String(width));
    svg.setAttribute('height', String(height));
    return new XMLSerializer().serializeToString(svg);
  } finally {
    host.remove();
  }
}

/** Mermaid widens the box of a short label in a state but leaves the text at its left, where only an HTML label centres itself. */
function centreStates(svg: SVGSVGElement): void {
  for (const label of svg.querySelectorAll<SVGGElement>('.statediagram-state > .label')) {
    const [text, ...others] = label.querySelectorAll('text');
    const left = label.transform.baseVal.consolidate()?.matrix.e ?? 0;
    if (text === undefined || others.length > 0 || left === 0) continue;
    text.setAttribute('text-anchor', 'middle');
    // The label starts half its width to the left of the middle of the state.
    for (const line of text.children) line.setAttribute('x', String(-left));
  }
}

/**
 * Makes every browser measure and break SVG text alike while Mermaid lays a diagram out; the function it returns undoes
 * that. Browsers disagree on the box of Thai text, since Chromium counts marks that overhang and WebKit rounds the
 * widths of Latin letters, but agree on what a canvas measures. So a text's box takes its width and height from a
 * canvas, and only its place from the browser, and a group's box is the union of the boxes in it.
 */
function measureAlike(): () => void {
  const canvas = document.createElement('canvas').getContext('2d')!;
  const measure = (element: Element, text: string) => {
    const { fontStyle, fontWeight, fontSize, fontFamily } = getComputedStyle(element);
    canvas.font = `${fontStyle} ${fontWeight} ${fontSize} ${fontFamily}`;
    return canvas.measureText(text);
  };

  function textBox(text: SVGTextContentElement): DOMRect {
    settle(text);
    const content = text.textContent;
    if (content === '') return new DOMRect();
    spaceLines(text);
    const { fontBoundingBoxAscent: ascent, fontBoundingBoxDescent: descent } = measure(text, content);
    return union(
      lines(text).map(({ from, to, element }) => {
        const x = ownX(element);
        const anchored = { start: 0, middle: 0.5, end: 1 }[getComputedStyle(element).textAnchor] ?? 0;
        const start = text.getStartPositionOfChar(from);
        const width = rounded(measure(text, content.slice(from, to)).width);
        // The browser gives where a line starts, which its own measure of the width moves unless the line starts there.
        const at = x ?? start.x + (text.getEndPositionOfChar(to - 1).x - start.x) * anchored;
        return new DOMRect(rounded(at) - width * anchored, rounded(start.y - ascent), width, rounded(ascent + descent));
      }),
    );
  }

  function boxOf(element: SVGGraphicsElement): DOMRect {
    if (element instanceof SVGTextContentElement) return textBox(element);
    if (!GROUPS.some((Group) => element instanceof Group)) {
      const { x, y, width, height } = native.getBBox.call(element);
      return new DOMRect(rounded(x), rounded(y), rounded(width), rounded(height));
    }
    const shown = [...element.children].filter((child) => child instanceof SVGGraphicsElement && getComputedStyle(child).display !== 'none');
    return union(
      (shown as SVGGraphicsElement[]).map((child) => {
        const inner = boxOf(child);
        const matrix = child.transform.baseVal.consolidate()?.matrix;
        return matrix && !isEmpty(inner) ? transformed(inner, matrix) : inner;
      }),
    );
  }

  const graphics = SVGGraphicsElement.prototype;
  const text = SVGTextContentElement.prototype;
  const native = { getBBox: graphics.getBBox, length: text.getComputedTextLength, part: text.getSubStringLength, Segmenter: Intl.Segmenter };
  graphics.getBBox = function () {
    // Only a corner and a size, as browsers give: a box with sides is one of HTML to Mermaid, which puts its label elsewhere.
    const { x, y, width, height } = boxOf(this);
    return { x, y, width, height } as DOMRect;
  };
  text.getBoundingClientRect = function () {
    return boxOf(this);
  };
  text.getComputedTextLength = function () {
    settle(this);
    return measure(this, this.textContent).width;
  };
  text.getSubStringLength = function (start, length) {
    return measure(this, this.textContent.slice(start, start + length)).width;
  };
  // Mermaid breaks a label with no spaces where it runs out of width, between the letters that a segmenter with no
  // arguments gives; words in their place keep a Thai word whole.
  class Segmenter extends native.Segmenter {
    constructor(locales?: Intl.LocalesArgument, options?: Intl.SegmenterOptions) {
      super(locales ?? 'th', options ?? { granularity: 'word' });
    }
  }
  Object.assign(Intl, { Segmenter });
  // A C4 diagram fills the width of the screen.
  Object.defineProperty(screen, 'availWidth', { value: WIDTH, configurable: true });
  return () => {
    graphics.getBBox = native.getBBox;
    Reflect.deleteProperty(text, 'getBoundingClientRect');
    text.getComputedTextLength = native.length;
    text.getSubStringLength = native.part;
    Object.assign(Intl, { Segmenter: native.Segmenter });
    Reflect.deleteProperty(screen, 'availWidth');
  };
}

const GROUPS = [SVGGElement, SVGSVGElement, SVGAElement, SVGSwitchElement];

/**
 * Browsers differ in the last digits of a measure, which can tip a layout one way or the other. The font counts a
 * letter's width in thousandths of its size, so in thousandths of a pixel every measure is a whole number.
 */
const rounded = (value: number) => Math.round(value * 1000) / 1000;

/**
 * Leaves in a text only the characters that show, by which the browser counts them: it shows spaces in a row as one, and
 * none at the ends. Mermaid also leaves the codes of characters, such as &quot;, for HTML to read, which SVG text does not.
 */
function settle(text: Element): void {
  const nodes = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
  let last: Text | undefined;
  while (nodes.nextNode()) {
    const node = nodes.currentNode as Text;
    const content = node.data.replace(/&#?\w+;/g, characterOf).replace(/\s+/g, ' ');
    node.data = (last?.data ?? ' ').endsWith(' ') ? content.trimStart() : content;
    if (node.data !== '') last = node;
  }
  if (last !== undefined) last.data = last.data.trimEnd();
}

function characterOf(code: string): string {
  const reader = document.createElement('textarea');
  reader.innerHTML = code;
  return reader.value;
}

/** Sets the lines of a label apart before Mermaid measures them, since it gives no setting for their distance. */
function spaceLines(text: Element): void {
  const lines = text.querySelectorAll(':scope > tspan.text-outer-tspan');
  // The first line stays where Mermaid puts it, .1em above its place.
  lines.forEach((line, i) => line.setAttribute('y', `${i * LINE_HEIGHT - 0.1}em`));
}

/** The lines of a text, each from the first of its letters to the last: the text starts one, and so does an element in it with an x of its own. */
function lines(text: Element): { from: number; to: number; element: Element }[] {
  const starts = [{ from: 0, element: text }];
  let length = 0;
  const visit = (node: Node) => {
    if (node instanceof Element && node !== text && node.hasAttribute('x')) {
      if (starts.at(-1)!.from === length) starts.pop();
      starts.push({ from: length, element: node });
    }
    if (node.nodeType === Node.TEXT_NODE) length += node.textContent!.length;
    else node.childNodes.forEach(visit);
  };
  visit(text);
  return starts.map((line, i) => ({ ...line, to: starts[i + 1]?.from ?? length })).filter(({ from, to }) => to > from);
}

const ownX = (element: Element) => (element.hasAttribute('x') ? parseFloat(element.getAttribute('x')!) : undefined);

const isEmpty = (box: DOMRect) => box.width === 0 && box.height === 0;

function union(boxes: DOMRect[]): DOMRect {
  const full = boxes.filter((box) => !isEmpty(box));
  return full.length === 0 ? new DOMRect() : around(full.flatMap((box) => [[box.left, box.top], [box.right, box.bottom]]));
}

function transformed(box: DOMRect, matrix: DOMMatrix): DOMRect {
  const corners = [[box.left, box.top], [box.right, box.top], [box.left, box.bottom], [box.right, box.bottom]];
  return around(corners.map(([x, y]) => new DOMPoint(x, y).matrixTransform(matrix)).map((point) => [point.x, point.y]));
}

function around(points: number[][]): DOMRect {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  return new DOMRect(left, top, Math.max(...xs) - left, Math.max(...ys) - top);
}
