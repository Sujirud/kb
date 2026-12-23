import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { buildDocument, linkIndex, listNotes, parse } from '@kb/core';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { REPO_ROOT } from '../node/build.ts';
import { loadRegistry } from '../node/components.ts';
import { buildSite, NodeVault } from '../node/index.ts';
import { servePages } from './pages-server.ts';
import { recordViolations } from './violations.ts';

const VAULT = path.join(REPO_ROOT, 'fixtures/export');
const NOTE = 'notes/paper/index.md';
/** The text inside the pictures of the note, and in the box in place of one that cannot be drawn, which the document does not hold. */
const DRAWN = ['น้ำแข็ง', 'เย็นจัด', 'ร้อนขึ้น', 'แข็งหรือยัง', 'ระดับน้ำในตู้', 'องค์ประกอบ widget แสดงไม่ได้', 'kb.onExport needs a function that returns an <svg> element'];

let root: string;
let site: Awaited<ReturnType<typeof servePages>>;

test.beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'kb-export-'));
  await buildSite({ vault: new NodeVault(VAULT), outDir: root, base: '/kb/' });
  site = await servePages(root, '/kb/');
});

test.afterAll(async () => {
  await site.close();
  await rm(root, { recursive: true, force: true });
});

test('a reader exports a note with a widget as they left it, and what they choose shows in the file and stays chosen', async ({ page }) => {
  const violations = await recordViolations(page);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(`${site.url}paper/`);
  const widget = page.getByTitle('widget level');
  await widget.scrollIntoViewIfNeeded();
  await widget.contentFrame().getByRole('button', { name: 'เติมน้ำ' }).click();
  await page.getByRole('button', { name: 'การทำงานอื่น' }).click();
  await page.getByRole('menuitem', { name: 'ส่งออก' }).click();
  await page.getByRole('menuitem', { name: 'PDF' }).click();

  const whole = (await download(page)).join('\n');
  expect(whole).toMatch(asWritten('ระดับน้ำในตู้ เติมแล้ว 1 ครั้ง'));
  expect(whole).toContain('เฉลย');

  const quiz = page.getByRole('checkbox', { name: 'แบบทดสอบ', exact: true });
  const answers = page.getByRole('checkbox', { name: 'เฉลยท้ายเอกสาร' });
  const section = page.getByRole('checkbox', { name: 'ตาราง' });
  await page.getByRole('radio', { name: 'A5' }).check();
  await quiz.uncheck();
  await section.uncheck();
  await expect(answers).toBeDisabled();
  const part = (await download(page)).join('\n');
  expect(part).not.toContain('เฉลย');
  expect(part).not.toContain('ตาราง');

  await page.reload();
  await expect(page.getByRole('radio', { name: 'A5' })).toBeChecked();
  await expect(quiz).not.toBeChecked();
  await expect(section).toBeChecked();
  expect(await violations()).toEqual([]);
});

test('on a phone, the formats take the place of the menu when a reader presses the row, and lead back to it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${site.url}other/`);
  await page.getByRole('button', { name: 'การทำงานอื่น' }).click();
  // Of the row and the one that leads back, which share a name, only one shows at a time.
  const row = page.getByRole('menuitem', { name: 'ส่งออก' });
  const pdf = page.getByRole('menuitem', { name: 'PDF' });
  // A mouse in a narrow window only passes over the row before it presses it.
  await row.hover();
  await expect(pdf).toBeHidden();
  await row.click();
  await expect(pdf).toBeFocused();
  await row.click();
  await expect(pdf).toBeHidden();
  await expect(row).toBeFocused();
});

test('an exporter that could not load says so, and loads when asked again', async ({ page }) => {
  await page.route('**/*.wasm', (route) => route.abort());
  await page.goto(`${site.url}paper/?export=pdf`);
  await expect(page.getByRole('alert')).toContainText('สร้าง PDF ไม่สำเร็จ');
  await page.unroute('**/*.wasm');
  await page.getByRole('button', { name: 'ลองใหม่' }).click();
  await expect(page.getByRole('img', { name: 'หน้า 1 จาก' })).toBeVisible();
});

test('a note exports to the same pages in Chromium and WebKit, with every Thai text as written', async ({ playwright, browserName }) => {
  test.skip(browserName !== 'chromium', 'One run opens both browsers.');
  const setups = [{}, { paper: { paper: 'a5', margin: 'narrow', size: 14 }, edges: { title: true, source: true, date: true } }];
  const exported = await Promise.all(
    [playwright.chromium, playwright.webkit].map(async (type) => {
      const browser = await type.launch();
      const pdfs = await Promise.all(setups.map(async (setup) => {
        const page = await browser.newPage();
        await page.addInitScript((choices) => localStorage.setItem('kb-export-pdf', choices), JSON.stringify(setup));
        await page.goto(`${site.url}paper/?export=pdf`);
        return download(page);
      }));
      await browser.close();
      return pdfs;
    }),
  );
  const [chromium, webkit] = exported;
  expect(webkit).toEqual(chromium);

  const texts = [...(await thaiTexts()), ...DRAWN];
  for (const pages of chromium) {
    const all = pages.join('\n');
    expect(texts.filter((text) => !asWritten(text).test(all))).toEqual([]);
  }
});

/** Downloads the file once the preview is ready, and reads the text of its pages, which are as many as the preview shows. */
async function download(page: Page): Promise<string[]> {
  const button = page.getByRole('button', { name: 'ดาวน์โหลด PDF' });
  await expect(button).toBeEnabled({ timeout: 15_000 });
  const [file] = await Promise.all([page.waitForEvent('download'), button.click()]);
  expect(file.suggestedFilename()).toBe('paper.pdf');
  const pages = await readPages(await readFile(await file.path()));
  await expect(page.getByRole('img', { name: /^หน้า/ })).toHaveCount(pages.length);
  return pages;
}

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
