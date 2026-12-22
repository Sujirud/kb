import path from 'node:path';
import { expect, test } from '@playwright/test';
import { buildDocument, linkIndex, listNotes, parse } from '@kb/core';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { NodeVault } from '../node/index.ts';
import { REPO_ROOT } from '../node/build.ts';
import { loadRegistry } from '../node/components.ts';
import { exportPdf, serveExports } from './export-page/serve.ts';
import { recordViolations } from './violations.ts';

// Compares the browsers with each other, so it runs once and opens both.
test.skip(({ browserName }) => browserName !== 'chromium', 'One run opens both browsers.');

const VAULT = path.join(REPO_ROOT, 'fixtures/export');
const NOTE = 'notes/paper/index.md';
/** The text inside the pictures of the note, which the document does not hold. */
const DRAWN = ['น้ำแข็ง', 'เย็นจัด', 'ร้อนขึ้น', 'แข็งหรือยัง', 'ระดับน้ำในตู้'];

test('a note exports to the same pages in Chromium and WebKit, with every Thai text as written', async ({ playwright }) => {
  const server = await serveExports(VAULT);
  const setups = [{}, { paper: 'a5', margin: 'narrow', size: 14 }];
  const exported = await Promise.all(
    [playwright.chromium, playwright.webkit].map(async (type) => {
      const browser = await type.launch();
      const page = await browser.newPage();
      const violations = await recordViolations(page);
      await page.goto(server.url);
      const pdfs = [];
      for (const setup of setups) pdfs.push(await readPages(await exportPdf(page, 'paper', setup)));
      expect(await violations()).toEqual([]);
      await browser.close();
      return pdfs;
    }),
  );
  await server.close();
  const [chromium, webkit] = exported;
  expect(webkit).toEqual(chromium);

  const texts = [...(await thaiTexts()), ...DRAWN];
  for (const pages of chromium) {
    const all = pages.join('\n');
    expect(texts.filter((text) => !asWritten(text).test(all))).toEqual([]);
  }
});

/** The text of each page as pdf.js, the reader in Firefox, copies it. */
async function readPages(pdf: Buffer): Promise<string[]> {
  const document = await getDocument({ data: new Uint8Array(pdf) }).promise;
  const pages = [];
  for (let n = 1; n <= document.numPages; n++) {
    const { items } = await (await document.getPage(n)).getTextContent();
    pages.push(items.map((item) => ('str' in item ? `${item.str}${item.hasEOL ? '\n' : ''}` : '')).join(''));
  }
  return pages;
}

/** Every run of text with Thai in it that the document of the note holds. */
async function thaiTexts(): Promise<Set<string>> {
  const vault = new NodeVault(VAULT);
  const registry = await loadRegistry(REPO_ROOT);
  const doc = buildDocument(parse(NOTE, await vault.read(NOTE), registry), registry, linkIndex(await listNotes(vault)));
  const texts = new Set<string>([doc.title, doc.summary]);
  // The node of a drawing holds the source of the picture and not text of the document.
  JSON.stringify([doc.blocks, doc.answers], (key, value) => {
    if (key === 'node') return undefined;
    if (key === 'text' && typeof value === 'string') for (const line of value.split('\n')) if (/[ก-๙]/.test(line)) texts.add(line.trim());
    return value;
  });
  return texts;
}

/** Finds the text letter for letter: only where a line of the page ends may a line break stand, or a space give way to one. */
function asWritten(text: string): RegExp {
  return new RegExp([...text].map((c) => (/\s/.test(c) ? '[ \\n]+' : `${c.replace(/[\\^$.*+?()[\]{}|]/, '\\$&')}\\n?`)).join(''));
}
