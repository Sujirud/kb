import { readFile } from 'node:fs/promises';
import { FONTS, libraryPath } from '@kb/core';
import { escapeHtml } from './html.ts';

/**
 * The policy of every widget document: its own inline script and style, scripts and fonts from the same site, which
 * means the libraries in vendor/ and the app's fonts, pictures from data: and blob: URLs, and no requests at all.
 * 'self' keeps it free of the port and the base path.
 */
export const WIDGET_CSP = "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; font-src 'self'; img-src data: blob:; connect-src 'none'";

const read = (file: string) => readFile(new URL(file, import.meta.url), 'utf8');

/**
 * The document of a widget, made from the text of its HTML file: the text as the body of a page with the policy
 * above, the app's fonts and tokens, the base styles and the helper in ../widget/, and the libraries it asks for from
 * vendor/, all under the site's base path. Without the file, the page says so on its root, and the helper reports
 * that to the app like any error of the widget.
 */
export async function widgetDocument(base: string, libraries: string[], file: string, text: string | undefined): Promise<string> {
  // The app's stylesheet names its fonts from the root, which Vite moves under the base path for the app only.
  const tokens = (await read('../src/tokens.css')).replaceAll(`url("/${FONTS}`, `url("${base}${FONTS}`);
  const head = [
    '<head>',
    '<meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="${escapeHtml(WIDGET_CSP)}">`,
    `<style>\n${tokens}\n${await read('../widget/widget.css')}</style>`,
    `<script>\n${await read('../widget/helper.js')}</script>`,
    ...libraries.map((name) => `<script src="${escapeHtml(`${base}${libraryPath(name)}`)}"></script>`),
    '</head>',
    '<body>',
  ].join('\n');
  // The file starts after the doctype, the root and the head; the helper counts from there to put an error on its
  // line in the file.
  const root = text === undefined ? `data-kb-error="${escapeHtml(`There is no file ${file}.`)}"` : `data-kb-line="${head.split('\n').length + 3}"`;
  return `<!doctype html>\n<html lang="th" ${root}>\n${head}\n${text ?? ''}\n</body>\n</html>\n`;
}
