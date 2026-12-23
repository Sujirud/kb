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

test('a note exports to the same pages from Chromium on a computer and WebKit on a phone, with every Thai text as written', async ({ playwright, browserName }) => {
  test.skip(browserName !== 'chromium', 'One run opens both browsers.');
  const small = { paper: { paper: 'a5', margin: 'narrow', size: 14 }, edges: { title: true, source: true, date: true } };
  const exports = [['paper', {}], ['paper', small], ['drawings', {}]] as const;
  const [computer, phone] = await Promise.all(
    [{ type: playwright.chromium, screen: { width: 1280, height: 800 } }, { type: playwright.webkit, screen: { width: 390, height: 844 } }].map(async ({ type, screen }) => {
      const browser = await type.launch();
      const pdfs = await Promise.all(exports.map(async ([note, setup]) => {
        const page = await browser.newPage({ screen, viewport: screen });
        await page.addInitScript((choices) => localStorage.setItem('kb-export-pdf', choices), JSON.stringify(setup));
        await page.goto(`${site.url}${note}/?export=pdf`);
        return download(page);
      }));
      await browser.close();
      return pdfs;
    }),
  );
  expect(phone).toEqual(computer);

  const texts = [...(await thaiTexts()), ...DRAWN];
  for (const pages of computer.slice(0, 2)) {
    const all = pages.join('\n');
    expect(texts.filter((text) => !asWritten(text).test(all))).toEqual([]);
  }
});

test('the labels of a diagram stand in the middle of their shapes and read as on the page', async ({ page }) => {
  await page.goto(`${site.url}drawings/?export=pdf`);
  const { width, lines } = await firstPage(await save(page));
  // In a column of shapes in the middle of the page, so is every label.
  const labels = ['คลังน้ำแข็ง', 'ใบสั่งซื้อ', 'ป้าย "น้ำ แข็ง" ที่ #1'];
  expect(labels.map((label) => lines.get(label)?.middle)).toEqual(labels.map(() => expect.closeTo(width / 2, 0)));
  expect([...lines.keys()]).toEqual(expect.arrayContaining(['เตรียมตู้', 'แช่น้ำไว้', 'ตักน้ำแข็ง']));
  // A label too long for its loop goes on below, with no hyphen in a Thai word.
  expect([...lines.keys()].join('')).toContain('[ทุกหนึ่งนาทีจนกว่าจะตอบ]');
});

test('a picture prints as large as on the page whatever its file is, and one that cannot be shown takes nothing else with it', async ({ page }) => {
  await page.goto(`${site.url}pictures/?export=pdf`);
  const { width, lines } = await firstPage(await save(page));
  const down = (from: string, to: string) => lines.get(from)!.y - lines.get(to)!.y;
  const [plain, sharp, modern, wide] = [
    down('รูปธรรมดา', 'รูปเดียวกันที่บอกความละเอียดไว้สูงกว่า'),
    down('รูปเดียวกันที่บอกความละเอียดไว้สูงกว่า', 'รูปเดียวกันในรูปแบบที่กระดาษอ่านไม่ได้'),
    down('รูปเดียวกันในรูปแบบที่กระดาษอ่านไม่ได้', 'รูปที่ไม่บอกขนาด จึงกว้างเต็มหน้า'),
    down('รูปที่ไม่บอกขนาด จึงกว้างเต็มหน้า', 'ไฟล์ที่เสีย'),
  ];
  expect([sharp, modern]).toEqual([expect.closeTo(plain, 1), expect.closeTo(plain, 1)]);
  // The text is 11 points tall for the 18 pixels of the page, where the first picture is 40 pixels tall. The last is a
  // tenth as tall as it is wide, which is all of the page between its margins of 20 millimetres.
  expect(wide - plain).toBeCloseTo((width - (40 / 25.4) * 72) / 10 - (40 / 18) * 11, 1);

  const texts = [...lines.keys()].join('\n');
  expect(texts).toContain('คำบรรยายแทนรูปที่เปิดไม่ได้');
  expect(texts).toMatch(/น้ำเย็น\s*จัด/);
  expect(texts).toContain('องค์ประกอบ widget แสดงไม่ได้');
  expect(texts).toContain('ภาพที่เสีย');
  expect(texts).not.toContain('ห้ามเห็นคำนี้');
});

/** Downloads the file, and reads the text of its pages, which are as many as the preview shows. */
async function download(page: Page): Promise<string[]> {
  const pages = await readPages(await save(page));
  await expect(page.getByRole('img', { name: /^หน้า/ })).toHaveCount(pages.length);
  return pages;
}

/** Downloads the file once the preview is ready. */
async function save(page: Page): Promise<Buffer> {
  const button = page.getByRole('button', { name: 'ดาวน์โหลด PDF' });
  await expect(button).toBeEnabled({ timeout: 15_000 });
  const [file] = await Promise.all([page.waitForEvent('download'), button.click()]);
  expect(page.url()).toContain(`/${file.suggestedFilename().replace(/\.pdf$/, '')}/`);
  return readFile(await file.path());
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

/** The width of the first page, and what is written along each line across it with its middle and its height above the bottom, in points. */
async function firstPage(pdf: Buffer): Promise<{ width: number; lines: Map<string, { middle: number; y: number }> }> {
  const page = await (await getDocument({ data: new Uint8Array(pdf) }).promise).getPage(1);
  const { items } = await page.getTextContent();
  const texts = items.flatMap((item) => ('str' in item && item.width > 0 ? [item] : []));
  const rows = Map.groupBy(texts, (item) => Math.round(item.transform[5]));
  const lines = [...rows.values()].map((row) => {
    const last = row.at(-1)!;
    const middle = (row[0].transform[4] + last.transform[4] + last.width) / 2;
    return [row.map((item) => item.str).join(''), { middle, y: row[0].transform[5] }] as const;
  });
  return { width: page.view[2], lines: new Map(lines) };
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
