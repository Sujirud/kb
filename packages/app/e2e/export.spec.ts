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

test('a widget that draws slowly is exported as its reader left it too, and an impatient second click leads nowhere else', async ({ page }) => {
  await page.goto(`${site.url}slow/`);
  const widget = page.getByTitle('widget slow');
  await widget.contentFrame().getByRole('button', { name: 'เติมน้ำ' }).click();
  await page.getByRole('button', { name: 'การทำงานอื่น' }).click();
  await page.getByRole('menuitem', { name: 'ส่งออก' }).click();
  await page.getByRole('menuitem', { name: 'PDF' }).dblclick();
  expect((await download(page)).join('\n')).toMatch(asWritten('เติมแล้ว 1 ครั้ง'));
  await page.goBack();
  await expect(widget).toBeVisible();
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

test('scrolling the options never moves the pages behind or beside them', async ({ page }) => {
  await page.goto(`${site.url}paper/?export=pdf`);
  const button = page.getByRole('button', { name: 'ดาวน์โหลด PDF' });
  const scrolled = () => page.evaluate(() => scrollY);
  /** Turns the wheel over a point long past the end of whatever scrolls there. */
  const wheelAt = async (x: number, y: number) => {
    await page.mouse.move(x, y);
    for (let i = 0; i < 8; i++) {
      await page.mouse.wheel(0, 400);
      await page.waitForTimeout(60);
    }
  };
  await expect(button).toBeEnabled({ timeout: 15_000 });
  await button.hover();
  await wheelAt(180, 640);
  await wheelAt(180, 300);
  expect(await scrolled()).toBe(0);
  await expect(page.getByRole('button', { name: 'คืนค่าเริ่มต้น' })).toBeInViewport();
  await wheelAt(800, 300);
  expect(await scrolled()).toBeGreaterThan(0);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => scrollTo(0, 100));
  await page.getByRole('button', { name: 'ตัวเลือก', exact: true }).click();
  // Over the page that shows above the sheet, over the sheet's head, and over its options.
  for (const y of [40, 150, 400, 800]) await wheelAt(195, y);
  expect(await scrolled()).toBe(100);
  await page.getByRole('button', { name: 'ปิดตัวเลือก' }).click();
  await wheelAt(195, 400);
  expect(await scrolled()).toBeGreaterThan(100);
});

test('inside another app on an iPhone, which drops downloads, the file goes out through the share sheet', async ({ browser }) => {
  const inApp = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) GSA/396.0.833910942 Mobile/15E148 Safari/604.1';
  const page = await browser.newPage({ userAgent: inApp });
  await page.addInitScript(() => {
    const shared: { name: string; type: string; size: number }[] = [];
    Object.assign(window, { shared });
    navigator.canShare = () => true;
    navigator.share = async ({ files } = {}) => {
      shared.push(...files!.map(({ name, type, size }) => ({ name, type, size })));
      // As when the reader closes the sheet, which is no reason to download the file as well.
      throw new DOMException('', 'AbortError');
    };
  });
  let downloads = 0;
  page.on('download', () => downloads++);
  await page.goto(`${site.url}paper/?export=pdf`);
  const button = page.getByRole('button', { name: 'ดาวน์โหลด PDF' });
  await expect(button).toBeEnabled({ timeout: 15_000 });
  await button.click();
  const shared = await page.evaluate(() => (window as unknown as { shared: unknown[] }).shared);
  expect(shared).toEqual([{ name: 'paper.pdf', type: 'application/pdf', size: expect.any(Number) }]);
  await page.waitForTimeout(300);
  expect(downloads).toBe(0);
  await page.close();
});

test('an exporter that could not load says so, and loads when asked again', async ({ page }) => {
  // Typst, and the worker that reads the pages for the preview.
  await page.route('**/*.{wasm,mjs}', (route) => route.abort());
  await page.goto(`${site.url}paper/?export=pdf`);
  await expect(page.getByRole('alert')).toContainText('สร้าง PDF ไม่สำเร็จ');
  await page.unroute('**/*.{wasm,mjs}');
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
  const [{ width, texts }] = await pagesOf(await save(page));
  const lines = linesOf(texts);
  // In a column of shapes in the middle of the page, so is every label.
  const labels = ['คลังน้ำแข็ง', 'ใบสั่งซื้อ', 'ป้าย "น้ำ แข็ง" ที่ #1'];
  expect(labels.map((label) => lines.get(label)?.middle)).toEqual(labels.map(() => expect.closeTo(width / 2, 0)));
  expect([...lines.keys()]).toEqual(expect.arrayContaining(['เตรียมตู้', 'แช่น้ำไว้', 'ตักน้ำแข็ง']));
  // A label too long for its loop goes on below, with no hyphen in a Thai word.
  expect([...lines.keys()].join('')).toContain('[ทุกหนึ่งนาทีจนกว่าจะตอบ]');
});

test('a picture prints as large as on the page whatever its file is, and what cannot be shown takes nothing else with it', async ({ page }) => {
  await page.goto(`${site.url}pictures/?export=pdf`);
  const pages = await pagesOf(await save(page));
  const [{ width, texts }] = pages;
  const lines = linesOf(texts);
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

  const all = textsOf(pages).join('\n');
  expect(all).toContain('คำบรรยายแทนรูปที่เปิดไม่ได้');
  expect(all).toMatch(/น้ำเย็น\s*จัด/);
  // The box says why, as on the page.
  expect(all).toMatch(/องค์ประกอบ quiz แสดงไม่ได้\s*The content of \{% quiz %\} does not fit/);
  expect(all).toContain('องค์ประกอบ widget แสดงไม่ได้');
  expect(all).toContain('ภาพที่เสีย');
  expect(all).not.toContain('ห้ามเห็นคำนี้');
});

test('on a small page, long names stay in their cells of a table, and the title and the address on the line of the header', async ({ page }) => {
  const small = { paper: { paper: 'a5', size: 14 }, edges: { title: true, source: true } };
  await page.addInitScript((choices) => localStorage.setItem('kb-export-pdf', choices), JSON.stringify(small));
  await page.goto(`${site.url}names-too-long-for-the-room-they-have/?export=pdf`);
  const pages = await pagesOf(await save(page));
  for (const { width, height, texts } of pages) {
    const seen = texts.filter((text) => text.width > 0);
    const covered = seen.flatMap((a) => seen.filter((b) => a !== b && Math.abs(a.y - b.y) < 6 && a.x <= b.x && a.x + a.width > b.x + 0.5));
    expect(covered).toEqual([]);
    expect(seen.filter((text) => text.x < 0 || text.x + text.width > width || text.y < 0 || text.y > height - 14)).toEqual([]);
    expect([...linesOf(texts).keys()][0]).toMatch(/^ชื่อที่ยาว[^…]*…[^…]*names-too-long[^…]*…$/);
  }
  const all = textsOf(pages).join('').replace(/\s/g, '');
  const names = ['net.ipv4.tcp_max_syn_backlog', 'net.netfilter.nf_conntrack_max', 'net.ipv4.tcp_syn_retries', 'net.core.somaxconn_default', 'nf_conntrack_tcp_timeout_established'];
  expect(names.filter((name) => !all.includes(name))).toEqual([]);
});

/** Downloads the file, and reads the text of its pages, which are as many as the preview shows. */
async function download(page: Page): Promise<string[]> {
  const pages = textsOf(await pagesOf(await save(page)));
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

/** Text as pdf.js, the reader in Firefox, copies it, with where it is in points from the left of the page and from its bottom. */
interface Written {
  text: string;
  x: number;
  y: number;
  width: number;
}

/** Each page of a PDF: its size, and its text in the order it is copied. */
async function pagesOf(pdf: Buffer): Promise<{ width: number; height: number; texts: Written[] }[]> {
  const document = await getDocument({ data: new Uint8Array(pdf) }).promise;
  const pages = [];
  for (let n = 1; n <= document.numPages; n++) {
    const page = await document.getPage(n);
    const { items } = await page.getTextContent();
    const texts = items.flatMap((item) =>
      'str' in item ? [{ text: `${item.str}${item.hasEOL ? '\n' : ''}`, x: item.transform[4], y: item.transform[5], width: item.width }] : [],
    );
    pages.push({ width: page.view[2], height: page.view[3], texts });
  }
  return pages;
}

const textsOf = (pages: { texts: Written[] }[]) => pages.map(({ texts }) => texts.map(({ text }) => text).join(''));

/** What is written along each line across a page, with the middle and the height of that. */
function linesOf(texts: Written[]): Map<string, { middle: number; y: number }> {
  const rows = Map.groupBy(texts.filter(({ width }) => width > 0), ({ y }) => Math.round(y));
  const lines = [...rows.values()].map((row) => {
    const [first, last] = [row[0], row.at(-1)!];
    return [row.map(({ text }) => text).join('').trim(), { middle: (first.x + last.x + last.width) / 2, y: first.y }] as const;
  });
  return new Map(lines);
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
