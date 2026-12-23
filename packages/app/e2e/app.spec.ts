import { appendFile, cp, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test, type Locator, type Page, type Request } from '@playwright/test';
import { loadRegistry, NodeVault, readExamples, startServer, type Example, type RunningServer } from '../node/index.ts';
import { recordViolations } from './violations.ts';

const repo = path.join(import.meta.dirname, '../../..');
// Every example of every component in this repository, the components the app is built with: the notes that test
// reading at another text size hold them all, so a new component is tested there without a change here.
const examples: (Example & { component: string })[] = [];
for (const component of (await loadRegistry(repo)).components.keys()) {
  for (const example of await readExamples(repo, component)) examples.push({ ...example, component });
}

let root: string;
let server: RunningServer;

test.beforeAll(async () => {
  // A copy, because the tests that follow changes edit its files.
  root = await mkdtemp(path.join(tmpdir(), 'kb-e2e-'));
  await cp(path.join(import.meta.dirname, '../../../fixtures/check/valid'), root, { recursive: true });
  // The libraries the examples' widgets load.
  await cp(path.join(repo, 'vendor'), path.join(root, 'vendor'), { recursive: true });
  // The note the text size test opens holds every example, since everything in a note must scale with the text. It
  // also gets a diagram too wide for the column, which scrolls sideways, and one that cannot be drawn, for an error box.
  const handshake = path.join(root, 'notes/networking/tcp-handshake');
  await writeExampleFiles(handshake);
  await appendFile(path.join(handshake, 'index.md'), `\n${examples.map((example) => example.text.trimEnd()).join('\n\n')}\n\n${diagram(wide)}\n\n${diagram(broken)}\n`);
  // A long note with contents, for the top bar's contents button and for reading at another text size: after its
  // second part, each example with paragraphs before and after it.
  const sentence = 'ประโยคที่ยาวพอให้ย่อหน้าตัดเป็นหลายบรรทัดในคอลัมน์ของโน้ต ';
  const filler = (from: number, length: number) => Array.from({ length }, (_, i) => `ย่อหน้าที่ ${from + i} ${sentence.repeat(4)}`).join('\n\n');
  const reading = path.join(root, 'notes/misc/reading');
  await mkdir(reading, { recursive: true });
  await writeExampleFiles(reading);
  const parts = examples.map((example, i) => `${example.text.trimEnd()}\n\n${filler(fillerBefore(i) + 1, 10)}`);
  await writeFile(
    path.join(reading, 'index.md'),
    `---\ntitle: การอ่านยาว\nsummary: s\n---\n\n## ส่วนแรก\n\n${filler(1, 30)}\n\n## ส่วนที่สอง\n\n${filler(31, 30)}\n\n${parts.join('\n\n')}\n`,
  );
  // Diagrams with Thai labels: one that fits a phone, one too wide for it, and one Mermaid cannot read, on line 20.
  await mkdir(path.join(root, 'notes/misc/diagrams'), { recursive: true });
  await writeFile(path.join(root, 'notes/misc/diagrams/index.md'), `---\ntitle: แผนภาพ\nsummary: s\n---\n\nก่อนแผนภาพ\n\n${diagram(short)}\n\n${diagram(wide)}\n\n${diagram(broken)}\n\nหลังแผนภาพ\n`);
  // A note with two pictures, one in a folder, for reloading only the files that change.
  const pictures = path.join(root, 'notes/misc/pictures');
  await mkdir(path.join(pictures, 'assets'), { recursive: true });
  await writeFile(path.join(pictures, 'index.md'), '---\ntitle: รูป\nsummary: s\n---\n\n![หนึ่ง](one.svg)\n\n![สอง](assets/two.svg)\n');
  await writeFile(path.join(pictures, 'one.svg'), picture(10));
  await writeFile(path.join(pictures, 'assets/two.svg'), picture(20));
  // A note with a component the page cannot show, between text that must still show. Its content has a footnote
  // with no definition, an error kb check also reports inside the component, which does not stop it.
  await mkdir(path.join(root, 'notes/misc/broken'), { recursive: true });
  await writeFile(path.join(root, 'notes/misc/broken/index.md'), '---\ntitle: พัง\nsummary: s\n---\n\nก่อนกล่อง\n\n{% callout type="danger" %}\nข้อความ[^x]\n{% /callout %}\n\nหลังกล่อง\n');
  // A note two folders below its topic, in a folder that holds no note directly, for where the topic path leads.
  await mkdir(path.join(root, 'notes/misc/layers/inner/leaf'), { recursive: true });
  await writeFile(path.join(root, 'notes/misc/layers/inner/leaf/index.md'), '---\ntitle: ใบไม้\nsummary: s\n---\n\nเนื้อหา\n');
  server = await startServer({ vault: new NodeVault(root), port: 0 });
});

const short = 'flowchart LR\nA["ส่ง SYN"] --> B["รอ SYN-ACK"]';
const wide = 'flowchart LR\nA[เริ่ม] --> B[อ่านไฟล์] --> C[แยกคำ] --> D[สร้างดัชนี] --> E[จัดอันดับ] --> F[แสดงผล] --> G[จบ]';
// The arrow has no ":" before its message.
const broken = 'sequenceDiagram\nClient->>Server SYN';
const diagram = (source: string) => `\`\`\`mermaid\n${source}\n\`\`\``;

/** The number of the paragraph of the reading note right before example i. */
const fillerBefore = (i: number) => 60 + i * 10;

/** Writes the files every example uses into a note's folder, which then holds them all. */
async function writeExampleFiles(folder: string): Promise<void> {
  for (const example of examples) {
    for (const file of example.files) {
      const target = path.join(folder, file.path);
      const there = await readFile(target, 'utf8').catch(() => undefined);
      if (there !== undefined && there !== file.text) throw new Error(`Two examples have a different ${file.path}, which one note cannot hold.`);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, file.text);
    }
  }
}

/** Scrolls to every widget, since Chromium loads one only when it is near the screen, and waits until all have loaded. */
async function loadWidgets(page: Page): Promise<void> {
  // The note shows whole, its widgets with it.
  await page.locator('.prose').waitFor();
  for (const frame of await page.locator('iframe').all()) await frame.scrollIntoViewIfNeeded();
  // Only the widgets' loading boxes: a quiz keeps its result and score in statuses of its own.
  await expect(page.getByRole('status').filter({ hasText: 'กำลังโหลด widget' })).toHaveCount(0);
}

/** An SVG as wide as width, so a test can tell which version of a picture is on screen. */
function picture(width: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="10"><rect width="${width}" height="10"/></svg>`;
}

test.afterAll(async () => {
  await server.close();
  await rm(root, { recursive: true, force: true });
});

test('the home page shows the topics and opens a note', async ({ page }) => {
  const violations = await recordViolations(page);
  await page.goto(server.url);
  const main = page.getByRole('main');
  await expect(main.getByRole('link', { name: 'networking 2 โน้ต' })).toBeVisible();
  await expect(main.getByRole('heading', { name: /ยังไม่จัดหัวข้อ/ })).toBeVisible();

  await main.getByRole('link', { name: /TCP handshake/ }).click();
  await expect(page).toHaveURL(`${server.url}tcp-handshake/`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('TCP handshake');
  await expect(page.getByRole('cell', { name: 'SYN' })).toBeVisible();
  await expect(page).toHaveTitle('TCP handshake · kb');

  const fonts = await page.evaluate(async () => {
    await document.fonts.ready;
    // Chromium quotes family names and WebKit does not.
    return [...document.fonts].filter((font) => font.status === 'loaded').map((font) => font.family.replaceAll('"', ''));
  });
  expect(fonts).toContain('Bai Jamjuree');
  expect(await violations()).toEqual([]);
});

test('the home page searches as the reader types, keeps the query in its address, and clears back to the topics', async ({ page }) => {
  const violations = await recordViolations(page);
  const loaded: string[] = [];
  page.on('request', (request) => loaded.push(new URL(request.url()).pathname));
  const search = () => loaded.filter((path) => path === '/api/search.json' || /^\/assets\/search-[^/]*\.js$/.test(path));
  await page.goto(server.url);
  const field = page.getByRole('searchbox', { name: 'ค้นหาโน้ต' });
  const topics = page.getByRole('list', { name: 'ภาพรวมหัวข้อ' });
  await expect(topics).toBeVisible();
  // Search and its index load once the reader turns to the field, as most visits never search.
  expect(search()).toEqual([]);
  await field.focus();
  await expect.poll(() => search().length).toBe(2);

  const status = page.getByRole('status');
  await field.fill('handshake');
  await expect(status).toHaveText('พบ 1 โน้ตสำหรับ “handshake”');
  await expect(topics).toHaveCount(0);
  const result = page.locator('.result-list a');
  await expect(result.locator('.nl-title mark')).toHaveText('handshake');
  await expect(result.locator('.nl-where')).toHaveText('networking');
  await expect(page).toHaveURL(`${server.url}?q=handshake`);

  // The address brings the results back after a reload, and after the reader returns from a note.
  await page.reload();
  await expect(status).toHaveText('พบ 1 โน้ตสำหรับ “handshake”');
  await expect(field).toHaveValue('handshake');
  await result.click();
  await expect(page).toHaveURL(`${server.url}tcp-handshake/`);
  await page.goBack();
  await expect(status).toHaveText('พบ 1 โน้ตสำหรับ “handshake”');

  await field.fill('zzzz');
  await expect(status).toHaveText('ไม่พบโน้ตที่ตรงกับ “zzzz”ลองคำที่สั้นลง คำพ้องความหมาย หรือสะกดเป็นภาษาอังกฤษ');
  await page.getByRole('button', { name: 'ล้างคำค้น' }).click();
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('');
  await expect(page).toHaveURL(server.url);
  await expect(topics).toBeVisible();
  expect(await violations()).toEqual([]);
});

test('search finds a draft with its badge, and a note written while the results show', async ({ page }) => {
  await page.goto(`${server.url}?q=quokka`);
  const status = page.getByRole('status');
  await expect(status).toContainText('ไม่พบโน้ตที่ตรงกับ “quokka”');
  const folder = path.join(root, 'notes/misc/quokka');
  await mkdir(folder);
  await writeFile(path.join(folder, 'index.md'), '---\ntitle: Quokka\nsummary: s\ndraft: true\n---\n\nquokka\n');
  await expect(status).toHaveText('พบ 1 โน้ตสำหรับ “quokka”');
  await expect(page.locator('.result-list .nl-title')).toHaveText('Quokkadraft');
  await rm(folder, { recursive: true });
});

test('"/", the search buttons and a tag in a note lead to the home page\'s search', async ({ page }) => {
  const field = page.getByRole('searchbox', { name: 'ค้นหาโน้ต' });
  const openNote = async () => {
    await page.goto(`${server.url}tcp-handshake/`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('TCP handshake');
  };
  await openNote();
  await page.keyboard.press('/');
  await expect(page).toHaveURL(server.url);
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('');

  await openNote();
  await page.getByRole('complementary').getByRole('link', { name: 'ค้นหา' }).click();
  await expect(page).toHaveURL(server.url);
  await expect(field).toBeFocused();

  // Below 900px the sidebar is a drawer, and the top bar has the button.
  await page.setViewportSize({ width: 390, height: 800 });
  await openNote();
  await page.getByRole('banner').getByRole('link', { name: 'ค้นหา' }).click();
  await expect(page).toHaveURL(server.url);
  await expect(field).toBeFocused();

  await openNote();
  await page.locator('.meta').getByRole('link').filter({ hasText: /^tcp$/ }).click();
  await expect(page).toHaveURL(`${server.url}?q=tcp`);
  await expect(page.locator('.result-list .nl-title').first()).toHaveText('TCP handshake');
});

test('a component the page cannot show gives an error box in its place, and the rest of the note shows', async ({ page }) => {
  await page.goto(`${server.url}broken/`);
  const box = page.getByRole('alert');
  await expect(box).toContainText('องค์ประกอบ callout แสดงไม่ได้');
  await expect(box).toContainText('"type" of callout must be "note", "tip" or "warning".\nSee: npx --no kb catalog callout');
  await expect(box).toContainText('notes/misc/broken/index.md:8:12');
  await expect(page.getByText('ก่อนกล่อง')).toBeVisible();
  await expect(page.getByText('หลังกล่อง')).toBeVisible();
});

test('a component whose view cannot load gives an error box in its place, and the rest of the note shows', async ({ page }) => {
  // As when the site is published again and a part of the app that an open page asks for is gone.
  await page.route(/\/assets\/Mermaid-[^/]*\.js$/, (route) => route.abort());
  await page.goto(`${server.url}diagrams/`);
  await expect(page.getByRole('alert').first()).toContainText('องค์ประกอบ mermaid แสดงไม่ได้');
  await expect(page.getByText('ก่อนแผนภาพ')).toBeVisible();
  await expect(page.getByText('หลังแผนภาพ')).toBeVisible();
});

test('a diagram is drawn in the page\'s font and colours and follows the theme, and one Mermaid cannot read gives an error box at its line', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  await page.goto(`${server.url}pictures/`);
  await expect(page.getByRole('img', { name: 'หนึ่ง' })).toBeVisible();
  expect(requests.filter((url) => url.includes('mermaid')), 'Mermaid loads only for a note with a diagram').toEqual([]);

  await page.goto(`${server.url}diagrams/`);
  const drawn = page.locator('figure svg[aria-roledescription]').filter({ hasText: 'รอ SYN-ACK' });
  const look = () => drawn.evaluate((svg) => {
    const label = [...svg.querySelectorAll('span')].find((span) => span.textContent === 'รอ SYN-ACK')!;
    return { font: getComputedStyle(label).fontFamily, fill: getComputedStyle(svg.querySelector('.node rect')!).fill };
  });
  expect(await look()).toEqual({ font: expect.stringContaining('Bai Jamjuree'), fill: 'rgb(255, 244, 199)' });
  const box = page.getByRole('alert');
  await expect(box).toContainText('แผนภาพแสดงไม่ได้');
  await expect(box).toContainText('Parse error on line 2');
  await expect(box).toContainText('notes/misc/diagrams/index.md:20');
  await expect(page.getByText('หลังแผนภาพ')).toBeVisible();

  await page.getByRole('button', { name: 'เปลี่ยนเป็นโหมดมืด' }).click();
  await expect.poll(look).toEqual({ font: expect.stringContaining('Bai Jamjuree'), fill: 'rgb(58, 52, 36)' });
});

test('on a phone, a diagram too wide to read at 75% of its size scrolls sideways with a hint, and one that fits does not', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto(`${server.url}diagrams/`);
  const scroller = page.getByRole('region', { name: 'แผนภาพ เลื่อนด้านข้างได้' });
  await expect(scroller).toHaveCount(1);
  await expect(scroller).toContainText('สร้างดัชนี');
  await expect(page.getByText('เลื่อนดูแผนภาพด้านข้าง').filter({ visible: true })).toHaveCount(1);
  const drawnAt = await scroller.locator('svg[aria-roledescription]').evaluate((svg: SVGSVGElement) => svg.getBoundingClientRect().width / svg.viewBox.baseVal.width);
  expect(drawnAt).toBeCloseTo(0.75, 2);
});

test('a change loads again only the files it touched, and a moved folder counts as every file in it', async ({ page }) => {
  const folder = path.join(root, 'notes/misc/pictures');
  const one = page.getByRole('img', { name: 'หนึ่ง' });
  const two = page.getByRole('img', { name: 'สอง' });
  const events = page.waitForResponse((response) => response.url().endsWith('/api/events'));
  await page.goto(`${server.url}pictures/`);
  await expect(one).toHaveJSProperty('naturalWidth', 10);
  await expect(two).toHaveJSProperty('naturalWidth', 20);
  await events;

  /** Makes a change, waits until the page shows it, and lists the note's files that were fetched again. */
  const refetched = async (change: () => Promise<void>, shown: () => Promise<void>) => {
    const files: string[] = [];
    const record = (request: Request) => {
      const { pathname } = new URL(request.url());
      if (pathname.startsWith('/api/files/')) files.push(decodeURIComponent(pathname.slice('/api/files/'.length)));
    };
    // Every change loads the note list again, so waiting for it means the whole change has arrived.
    const list = page.waitForResponse((response) => response.url().endsWith('/api/notes.json'));
    page.on('request', record);
    await change();
    await shown();
    await list;
    // What one change loads again goes out within a frame or two; this leaves time for a needless request to show.
    await page.waitForTimeout(300);
    page.off('request', record);
    return files.sort();
  };

  expect(await refetched(
    () => writeFile(path.join(folder, 'one.svg'), picture(11)),
    () => expect(one).toHaveJSProperty('naturalWidth', 11, { timeout: 1000 }),
  )).toEqual(['notes/misc/pictures/one.svg']);

  const note = path.join(folder, 'index.md');
  expect(await refetched(
    async () => writeFile(note, `${await readFile(note, 'utf8')}\nย่อหน้าท้ายที่เพิ่มเข้ามา\n`),
    () => expect(page.getByText('ย่อหน้าท้ายที่เพิ่มเข้ามา')).toBeVisible({ timeout: 1000 }),
  )).toEqual(['notes/misc/pictures/index.md']);

  await mkdir(path.join(folder, 'assets-next'));
  await writeFile(path.join(folder, 'assets-next/two.svg'), picture(21));
  expect(await refetched(
    async () => {
      await rename(path.join(folder, 'assets'), path.join(folder, 'assets-old'));
      await rename(path.join(folder, 'assets-next'), path.join(folder, 'assets'));
    },
    () => expect(two).toHaveJSProperty('naturalWidth', 21, { timeout: 1000 }),
  )).toEqual(['notes/misc/pictures/assets/two.svg']);
});

test('seven open tabs all load, and all follow changes', async ({ context }) => {
  // Browsers open at most six connections to one server, shared by every tab.
  const pages = await Promise.all(Array.from({ length: 7 }, () => context.newPage()));
  for (const page of pages) {
    await page.goto(`${server.url}inbox-note/`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('โน้ตที่ยังไม่จัดหัวข้อ');
  }
  // The title comes from the note list and the body from the note's file, which only the changed paths reload.
  const file = path.join(root, 'notes/inbox-note/index.md');
  await writeFile(file, `${(await readFile(file, 'utf8')).replace('title: โน้ตที่ยังไม่จัดหัวข้อ', 'title: โน้ตรอจัดหัวข้อ')}\nย่อหน้าที่ทุกแท็บเห็น\n`);
  for (const page of pages) {
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('โน้ตรอจัดหัวข้อ', { timeout: 1000 });
    await expect(page.getByText('ย่อหน้าที่ทุกแท็บเห็น')).toBeVisible({ timeout: 1000 });
  }
});

test('a link to a heading lands on it, even when the heading shares a name with part of the page and components sit above it', async ({ page }) => {
  const filler = Array.from({ length: 80 }, (_, i) => `ย่อหน้าที่ ${i + 1}`).join('\n\n');
  // The note ends soon after the heading, so the boxes are on screen with it: a box that showed after the page had
  // scrolled would push the heading down, and the browser's scroll anchoring would not keep it in place.
  const boxes = Array.from({ length: 6 }, (_, i) => `{% callout %}\nกล่องที่ ${i + 1}\n\nบรรทัดที่สอง\n{% /callout %}`).join('\n\n');
  const drawings = `${diagram(short)}\n\n${diagram('flowchart TD\nA --> B --> C --> D')}`;
  // A widget that turns out taller than its tag says, once its document has loaded.
  const widget = '{% widget src="widgets/tall.html" height=60 %}\nกล่องสูง\n{% /widget %}';
  await mkdir(path.join(root, 'notes/misc/long-note/widgets'), { recursive: true });
  await writeFile(path.join(root, 'notes/misc/long-note/widgets/tall.html'), '<div style="height: 300px">สูง</div>\n');
  await writeFile(path.join(root, 'notes/misc/long-note/index.md'), `---\ntitle: Long\nsummary: s\n---\n\n${filler}\n\n${boxes}\n\n${drawings}\n\n${widget}\n\n## Root\n\nท้ายโน้ต\n`);
  await page.goto(`${server.url}long-note/#root`);
  await expect(page.getByRole('note')).toHaveCount(6);
  await expect(page.locator('figure svg[aria-roledescription]')).toHaveCount(2);
  await expect(page.frameLocator('iframe[title="widget tall"]').getByText('สูง')).toBeVisible();
  await expect(page.getByRole('status')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Root' })).toBeInViewport();
});

test('a note lists the notes that link to it, which follow changes, and its links lead to notes and headings', async ({ page }) => {
  await page.goto(`${server.url}tcp-handshake/`);
  const backlinks = page.getByRole('region', { name: 'โน้ตที่ลิงก์มาที่นี่' });
  await expect(backlinks.getByRole('link')).toHaveText(['เลขลำดับเลขที่ TCP ใช้เรียงข้อมูลและยืนยันการรับ']);

  // A link by title works before kb fmt writes the slug, and a link to a heading of its own note scrolls there.
  const filler = Array.from({ length: 60 }, (_, i) => `ย่อหน้าที่ ${i + 1}`).join('\n\n');
  await mkdir(path.join(root, 'notes/misc/linker'), { recursive: true });
  await writeFile(path.join(root, 'notes/misc/linker/index.md'), `---\ntitle: กขค ลิงก์\nsummary: ลิงก์หลายแบบ\n---\n\nดู [[TCP handshake|การจับมือ]] หรือ [[linker#ท้ายโน้ต]] และ [[ไม่มีโน้ตนี้]]\n\n${filler}\n\n## ท้ายโน้ต\n\nจบ\n`);
  await expect(backlinks.getByRole('link')).toHaveText([/^กขค ลิงก์/, /^เลขลำดับ/]);

  await backlinks.getByRole('link', { name: /^กขค ลิงก์/ }).click();
  await expect(page).toHaveURL(`${server.url}linker/`);
  await expect(page.getByText('ไม่มีโน้ตนี้')).toBeVisible();
  await expect(page.getByRole('link', { name: 'ไม่มีโน้ตนี้' })).toHaveCount(0);
  await page.getByRole('link', { name: 'กขค ลิงก์ › ท้ายโน้ต' }).click();
  await expect(page.getByRole('heading', { name: 'ท้ายโน้ต' })).toBeInViewport();
  await page.getByRole('link', { name: 'การจับมือ' }).scrollIntoViewIfNeeded();
  await page.getByRole('link', { name: 'การจับมือ' }).click();
  await expect(page).toHaveURL(`${server.url}tcp-handshake/`);

  // A note that no other note links to has no such section.
  await page.goto(`${server.url}inbox-note/`);
  await expect(page.getByText('เนื้อหา', { exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'โน้ตที่ลิงก์มาที่นี่' })).toHaveCount(0);
  await page.goto(`${server.url}sequence-number/`);
  await page.getByRole('link', { name: 'TCP handshake › การเชื่อมต่อแบบ TCP' }).click();
  await expect(page).toHaveURL(`${server.url}tcp-handshake/#${encodeURIComponent('การเชื่อมต่อแบบ-tcp')}`);
  await expect(page.getByRole('heading', { name: 'การเชื่อมต่อแบบ TCP' })).toBeInViewport();
});

test('a footnote number leads to its footnote, and each link back to the reference it came from', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.goto(`${server.url}tcp-handshake/`);
  const footnotes = page.getByRole('region', { name: 'เชิงอรรถ' });
  // Numbered by the first reference, and a one-word definition is a footnote, not a link to its word.
  await expect(footnotes.getByRole('listitem')).toHaveText([/^1แต่ละฝั่งสุ่มเลขเริ่มต้น/, '2synchronize']);
  const refs = page.locator('main').getByRole('link', { name: /^\d$/ });
  await expect(refs).toHaveText(['1', '1', '2']);
  await expect(refs.first()).toHaveAccessibleDescription('เชิงอรรถ');

  await refs.nth(1).click();
  await expect(page).toHaveURL(/#fn-1$/);
  await expect(footnotes.getByRole('listitem').first()).toBeInViewport();
  await footnotes.getByRole('link', { name: 'กลับไปที่จุดอ้างอิง 1 ที่ 2' }).click();
  await expect(page).toHaveURL(/#fnref-1-2$/);
  await expect(refs.nth(1)).toBeInViewport();
  await page.goBack();
  await expect(page).toHaveURL(/#fn-1$/);

  await refs.nth(2).click();
  await footnotes.getByRole('link', { name: 'กลับไปที่จุดอ้างอิง 2' }).click();
  await expect(page.getByRole('cell', { name: 'SYN' })).toBeInViewport();
});

const narrowBar = ['เปิดรายการโน้ต', 'สารบัญ', 'ตั้งค่าการแสดงผล'];
for (const [width, labels] of [[1280, ['แสดงแถบข้าง', 'ตั้งค่าการแสดงผล']], [800, narrowBar], [360, narrowBar]] as const) {
  test(`every button in the top bar and its tip stay on the screen at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`${server.url}reading/`);
    if (width >= 900) await page.getByRole('button', { name: 'ซ่อนแถบข้าง' }).click();
    // The contents button comes with the note, after the rest of the bar.
    for (const label of labels) await expect(page.getByRole('button', { name: label })).toBeVisible();
    // A tip is laid out while hidden, so its box can be measured without waiting for a hover.
    const tips = await page.locator('.bar [data-tip]').evaluateAll((buttons) => buttons.map((button) => {
      const box = button.getBoundingClientRect();
      const tip = getComputedStyle(button, '::after');
      const left = box.left + parseFloat(tip.left) + new DOMMatrix(tip.transform).m41;
      return { tip: (button as HTMLElement).dataset.tip, button: [box.left, box.right], left, right: left + parseFloat(tip.width) };
    }));
    expect(tips.map((tip) => tip.tip)).toEqual(expect.arrayContaining([...labels]));
    for (const tip of tips) {
      expect(Math.min(tip.left, ...tip.button), tip.tip).toBeGreaterThanOrEqual(0);
      expect(Math.max(tip.right, ...tip.button), tip.tip).toBeLessThanOrEqual(width);
    }
  });
}

test('the reader\'s text size scales everything in the note column and nothing else', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 4000 });
  await page.goto(`${server.url}tcp-handshake/`);
  await expect(page.getByRole('cell', { name: 'SYN' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'โน้ตที่ลิงก์มาที่นี่' })).toBeVisible();
  await loadWidgets(page);
  // A widget's text is in a document of its own, which takes the note's size as its root's; WebKit gives 19.8 as 19.799999.
  const widgets = page.frames().filter((frame) => frame.url().includes('/widgets/'));
  const widgetText = () => Promise.all(widgets.map((frame) => frame.evaluate(() => Math.round(parseFloat(getComputedStyle(document.documentElement).fontSize) * 10) / 10)));
  // The elements are kept on the page, since opening the settings adds elements of its own.
  await page.evaluate(() => {
    // A drawing with labels, such as a diagram, scales as a whole: its labels keep the size they are drawn at, and it
    // shows at its own size times the text scale, or smaller to fit its frame, down to 75% of that.
    const drawingOf = (element: Element) => {
      const svg = element.closest('svg');
      return svg?.viewBox.baseVal?.width && svg.querySelector('text, foreignObject') ? svg : undefined;
    };
    const size = (element: Element, pseudo?: string) => parseFloat(getComputedStyle(element, pseudo).fontSize);
    const measured = [...document.querySelectorAll('[data-app] *')].filter((element) => element.checkVisibility()).map((element) => ({
      element, scales: element.closest('main.note') !== null && drawingOf(element) === undefined, size: size(element), before: size(element, '::before'),
    }));
    const drawings = new Set(measured.flatMap(({ element }) => drawingOf(element) ?? []));
    Object.assign(window, {
      wrongAt: (scale: number) => [
        ...measured.filter(({ element, scales, size: was, before }) => {
          const expected = scales ? scale : 1;
          return Math.abs(size(element) - was * expected) > 0.01 || Math.abs(size(element, '::before') - before * expected) > 0.01;
        }).map(({ element }) => element.outerHTML.slice(0, 80)),
        ...[...drawings].flatMap((svg) => {
          const shown = svg.getBoundingClientRect().width / svg.viewBox.baseVal.width / scale;
          return shown > 0.75 - 0.001 && shown < 1 + 0.001 ? [] : [`${svg.outerHTML.slice(0, 60)} at ${Math.round(shown * 100)}% of its size`];
        }),
      ],
    });
  });
  const wrongAt = (scale: number) => page.evaluate((s) => (window as unknown as { wrongAt: (scale: number) => string[] }).wrongAt(s), scale);
  expect(await widgetText()).toEqual(widgets.map(() => 18));
  expect(await wrongAt(1)).toEqual([]);
  await page.getByRole('button', { name: 'ตั้งค่าการแสดงผล' }).click();
  const output = page.getByRole('group', { name: 'ขนาดตัวอักษร' }).locator('output');
  // Up and then down, since a drawing that ignores the text size can still be within 75% of its size at 120%.
  for (const [button, clicks, scale] of [['เพิ่มขนาดตัวอักษร', 2, 1.2], ['ลดขนาดตัวอักษร', 4, 0.8]] as const) {
    for (let i = 0; i < clicks; i++) await page.getByRole('button', { name: button }).click();
    await expect(output).toHaveText(`${Math.round(scale * 100)}%`);
    await expect.poll(widgetText).toEqual(widgets.map(() => Math.round(18 * scale * 10) / 10));
    expect(await wrongAt(scale)).toEqual([]);
  }
});

/**
 * Example i of the reading note, which is between the paragraphs around it, at its innermost box where the reader
 * reads: down from its tallest block, which is its component, since an example's text is a sentence or two beside
 * it, through the tallest box inside each, such as a paragraph in a box or a widget's frame. The test marks it.
 */
async function examplePlace(page: Page, i: number): Promise<Locator> {
  await page.locator('.prose').evaluate((prose, before) => {
    const all = [...prose.children];
    const start = all.findIndex((block) => block.textContent!.startsWith(`ย่อหน้าที่ ${before} `)) + 1;
    const own = all.slice(start, all.findIndex((block, k) => k >= start && block.textContent!.startsWith('ย่อหน้าที่ ')));
    const tallest = (boxes: Element[]) => boxes.reduce((a, b) => (b.getBoundingClientRect().height > a.getBoundingClientRect().height ? b : a));
    let place = tallest(own);
    for (;;) {
      // Text and the parts of a drawing flow inside the box that holds them.
      const boxes = [...place.children].filter((child) => getComputedStyle(child).display !== 'inline' && child.getBoundingClientRect().height > 0);
      if (boxes.length === 0) break;
      place = tallest(boxes);
    }
    place.setAttribute('data-place', '');
  }, fillerBefore(i));
  return page.locator('[data-place]');
}

/**
 * Whether every widget on the screen has drawn at the font size, and its frame has taken the height it reported.
 * Chromium does not lay out a frame from another origin while it is off the screen, so one there reports its
 * height only when the reader scrolls to it.
 */
async function widgetsSettled(page: Page, fontSize: number): Promise<boolean> {
  const widgets = page.frames().filter((frame) => frame.url().includes('/widgets/'));
  const settled = await Promise.all(widgets.map(async (frame) => {
    const [shown, onScreen] = await (await frame.frameElement()).evaluate((element) => {
      const box = (element as Element).getBoundingClientRect();
      return [box.height, box.bottom > 0 && box.top < innerHeight] as const;
    });
    if (!onScreen) return true;
    const [size, height] = await frame.evaluate(() => [parseFloat(getComputedStyle(document.documentElement).fontSize), Math.ceil(document.documentElement.getBoundingClientRect().height)]);
    // WebKit gives 19.8 as 19.799999.
    return Math.abs(size - fontSize) < 0.01 && Math.round(shown) === height;
  }));
  return settled.every(Boolean);
}

type Find = (page: Page) => Promise<Locator>;
const readingPlaces: [string, Find][] = [
  ['a paragraph', async (page) => page.getByText(/^ย่อหน้าที่ 40 /)],
  ...examples.map((example, i): [string, Find] => [`the example ${example.name} of ${example.component}`, (page) => examplePlace(page, i)]),
];
for (const [where, find] of readingPlaces) {
  test(`changing the text size keeps the text at the top of the screen in place, in ${where}`, async ({ page }) => {
    await page.goto(`${server.url}reading/`);
    // Every widget has its height, so only the new text size moves anything.
    await loadWidgets(page);
    const place = await find(page);
    // A third of the place is above the top bar's edge, where the reader's eyes are.
    await place.evaluate((element) => {
      const box = element.getBoundingClientRect();
      window.scrollBy({ top: box.top - document.querySelector('.bar')!.getBoundingClientRect().bottom + box.height / 3, behavior: 'instant' });
    });
    const measure = () => place.evaluate((element) => {
      const box = element.getBoundingClientRect();
      return { into: document.querySelector('.bar')!.getBoundingClientRect().bottom - box.top, height: box.height };
    });
    const before = await measure();
    await page.getByRole('button', { name: 'ตั้งค่าการแสดงผล' }).click();
    await page.getByRole('button', { name: 'เพิ่มขนาดตัวอักษร' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-text-size', '110');
    // A widget takes its new height a moment after the page.
    await expect.poll(() => widgetsSettled(page, 19.8)).toBe(true);
    const after = await measure();
    // The same point of the place is at the edge, to within 4px.
    expect(Math.abs(after.into - (before.into / before.height) * after.height)).toBeLessThan(4);
  });
}

test('the text size buttons keep focus at the end of the range', async ({ page }) => {
  await page.goto(`${server.url}tcp-handshake/`);
  await page.getByRole('button', { name: 'ตั้งค่าการแสดงผล' }).click();
  const larger = page.getByRole('button', { name: 'เพิ่มขนาดตัวอักษร' });
  await larger.focus();
  for (let i = 0; i < 5; i++) await page.keyboard.press('Enter');
  await expect(page.getByRole('group', { name: 'ขนาดตัวอักษร' }).locator('output')).toHaveText('120%');
  await expect(larger).toHaveAttribute('aria-disabled', 'true');
  await expect(larger).toBeFocused();
});

test('the display preferences are remembered and apply before the app runs', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto(`${server.url}reading/`);
  const contents = page.getByRole('navigation', { name: 'สารบัญ' });
  await contents.getByRole('button', { name: 'ซ่อน' }).click();
  await expect(contents).toBeHidden();
  await page.getByRole('button', { name: 'ตั้งค่าการแสดงผล' }).click();
  // The contents were hidden from outside the box, and its switch still shows it.
  await expect(page.getByRole('switch', { name: 'สารบัญ' })).toHaveAttribute('aria-checked', 'false');
  await page.getByRole('button', { name: 'ลดขนาดตัวอักษร' }).click();
  await page.getByRole('button', { name: 'เปลี่ยนเป็นโหมดมืด' }).click();

  // With the app's script blocked, only the script that runs before the first paint can apply them.
  await page.route(/\/assets\/.*\.js$/, (route) => route.abort());
  await page.reload();
  const root = page.locator('html');
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await expect(root).toHaveAttribute('data-text-size', '90');
  await expect(root).toHaveAttribute('data-toc', 'hidden');

  await page.unrouteAll();
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(contents).toBeHidden();
  await expect(page.getByRole('button', { name: 'เปลี่ยนเป็นโหมดสว่าง' })).toBeVisible();
  await page.getByRole('button', { name: 'ตั้งค่าการแสดงผล' }).click();
  await expect(page.getByRole('group', { name: 'ขนาดตัวอักษร' }).locator('output')).toHaveText('90%');
  await page.getByRole('switch', { name: 'สารบัญ' }).click();
  await expect(contents).toBeVisible();
});

test('the text size still changes when the browser blocks storage', async ({ page }) => {
  await page.addInitScript(() => {
    for (const name of ['getItem', 'setItem'] as const) {
      Storage.prototype[name] = () => {
        throw new DOMException('Storage is blocked', 'SecurityError');
      };
    }
  });
  await page.goto(`${server.url}tcp-handshake/`);
  await expect(page.locator('html')).toHaveAttribute('data-text-size', '100');
  await page.getByRole('button', { name: 'ตั้งค่าการแสดงผล' }).click();
  await page.getByRole('button', { name: 'เพิ่มขนาดตัวอักษร' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-text-size', '110');
});

test('the top bar is fixed to the screen and blurs what passes behind it', async ({ page }) => {
  // iOS moves a sticky bar along with the page when it bounces past its end, which the tests cannot do;
  // only a fixed bar stays on the screen.
  await page.goto(`${server.url}sequence-number/`);
  const bar = page.locator('.bar');
  await expect(bar).toHaveCSS('position', 'fixed');
  // Chromium reads only the standard property, so the built CSS must keep it beside the -webkit- form.
  await expect(bar).not.toHaveCSS('backdrop-filter', 'none');
});

for (const [width, hideSidebar, left] of [[1280, false, 272], [1280, true, 0], [390, false, 0]] as const) {
  test(`the top bar spans the reading column and covers nothing at ${width}px${hideSidebar ? ' with the sidebar hidden' : ''}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`${server.url}sequence-number/`);
    if (hideSidebar) await page.getByRole('button', { name: 'ซ่อนแถบข้าง' }).click();
    const bar = await page.locator('.bar').evaluate((element) => {
      const box = element.getBoundingClientRect();
      return { top: box.top, left: box.left, right: box.right, bottom: box.bottom, viewport: document.documentElement.clientWidth };
    });
    expect(bar.top).toBe(0);
    expect(bar.left).toBe(left);
    expect(bar.right).toBe(bar.viewport);
    const crumbs = await page.getByRole('navigation', { name: 'หัวข้อ' }).boundingBox();
    expect(crumbs!.y).toBeGreaterThanOrEqual(bar.bottom);
  });
}

test('hiding and showing the sidebar from the keyboard leaves focus on the button that takes it back', async ({ page }) => {
  await page.goto(`${server.url}tcp-handshake/`);
  await page.getByRole('button', { name: 'ซ่อนแถบข้าง' }).press('Enter');
  await expect(page.getByRole('button', { name: 'แสดงแถบข้าง' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'ซ่อนแถบข้าง' })).toBeFocused();
});

test('switching the theme keeps focus on the button from the keyboard, and shows no focus ring after a click', async ({ page }) => {
  // Safari on iOS colours its status bar from the top bar only as the bar appears, so a theme change takes the bar
  // off the page for a frame, which takes focus from the button in it.
  const settled = () => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done)))));
  await page.goto(`${server.url}sequence-number/`);
  await page.getByRole('button', { name: 'เปลี่ยนเป็นโหมดมืด' }).focus();
  await page.keyboard.press('Enter');
  await settled();
  await expect(page.getByRole('button', { name: 'เปลี่ยนเป็นโหมดสว่าง' })).toBeFocused();
  await expect(page.locator('.bar')).toBeVisible();
  await page.mouse.click(0, 400);
  await page.getByRole('button', { name: 'เปลี่ยนเป็นโหมดสว่าง' }).click();
  await settled();
  const button = page.getByRole('button', { name: 'เปลี่ยนเป็นโหมดมืด' });
  expect(await button.evaluate((element) => element.matches(':focus-visible'))).toBe(false);
});

test('the hidden skip link casts no shadow into the page', async ({ page }) => {
  // On iOS the top bar's blur smears a shadow above the screen's edge into a dark patch the tests cannot see.
  await page.goto(`${server.url}sequence-number/`);
  const link = page.locator('.skip-link');
  await expect(link).toHaveCSS('box-shadow', 'none');
  // WebKit moves Tab focus past links unless the user turns that on, so focus it directly.
  await link.focus();
  await expect(link).toBeInViewport();
  await expect(link).not.toHaveCSS('box-shadow', 'none');
});

test('hover styles wait for a device that can point, so a tap on a touch screen leaves none behind', async ({ page }) => {
  // A phone keeps :hover on whatever was tapped last, which the tests cannot do, so every :hover rule, in the app's
  // styles, its components' and a widget document's, must sit under @media (hover: hover).
  const expectAllGuarded = async () => {
    const rules = await page.evaluate(() => {
      const found = { guarded: 0, unguarded: [] as string[] };
      const visit = (list: CSSRuleList, guarded: boolean): void => {
        for (const rule of list) {
          if (rule instanceof CSSMediaRule) visit(rule.cssRules, guarded || rule.media.mediaText.includes('(hover: hover)'));
          else if (rule instanceof CSSStyleRule && rule.selectorText.includes(':hover')) {
            if (guarded) found.guarded++;
            else found.unguarded.push(rule.selectorText);
          }
        }
      };
      for (const sheet of document.styleSheets) visit(sheet.cssRules, false);
      return found;
    });
    expect(rules.unguarded).toEqual([]);
    // Some hover rules must be there, or a page whose styles did not load would pass.
    expect(rules.guarded).toBeGreaterThan(0);
  };
  // This note holds every example, so the page has the styles of every component.
  await page.goto(`${server.url}tcp-handshake/`);
  await expect(page.getByRole('cell', { name: 'SYN' })).toBeVisible();
  await expectAllGuarded();
  await page.goto(new URL((await page.locator('iframe').first().getAttribute('src'))!, page.url()).href);
  await expectAllGuarded();
});

test('nothing takes its height from vh, which on a phone counts the room under the browser\'s own bars', async ({ page }) => {
  // The bars of a browser on a phone cover the end of what is as tall as vh says, such as the button that closes a
  // sheet. The tests have no such bars, so this looks for the unit; a min-height that is too tall hides nothing.
  await page.goto(server.url);
  const heights = await page.evaluate(() => {
    const found: string[] = [];
    const visit = (list: CSSRuleList): void => {
      for (const rule of list) {
        if (rule instanceof CSSStyleRule) found.push(...[rule.style.height, rule.style.maxHeight].filter(Boolean).map((height) => `${rule.selectorText}: ${height}`));
        else if ('cssRules' in rule) visit(rule.cssRules as CSSRuleList);
      }
    };
    for (const sheet of document.styleSheets) visit(sheet.cssRules);
    return found;
  });
  expect(heights.length).toBeGreaterThan(0);
  expect(heights.filter((height) => /\dvh/.test(height))).toEqual([]);
});

test('every topic card and every folder in a note\'s topic path leads to a heading in the home page list', async ({ page }) => {
  await page.goto(`${server.url}leaf/`);
  const crumbs = page.getByRole('navigation', { name: 'หัวข้อ' }).getByRole('link');
  await expect(crumbs).toHaveText(['misc', 'layers', 'inner']);
  // A folder with no note of its own has no heading, so it leads to the first one under it.
  const fromCrumbs = (await crumbs.evaluateAll((links) => links.map((link) => new URL((link as HTMLAnchorElement).href).hash)));
  expect(fromCrumbs).toEqual(['#misc', '#misc/layers/inner', '#misc/layers/inner']);

  await page.goto(server.url);
  const cards = page.getByRole('list', { name: 'ภาพรวมหัวข้อ' }).getByRole('link');
  const fromCards = await cards.evaluateAll((links) => links.map((link) => new URL((link as HTMLAnchorElement).href).hash));
  expect(fromCards).toEqual(['#misc', '#networking', '#_unsorted']);
  for (const hash of [...fromCrumbs, ...fromCards]) {
    await expect(page.getByRole('heading').and(page.locator(`[id="${hash.slice(1)}"]`))).toHaveCount(1);
  }
});

test('a page that matches no note says so, searches from there and leads home', async ({ page }) => {
  await page.goto(`${server.url}no-such-note/`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('ไม่พบหน้านี้');
  await page.getByRole('searchbox', { name: 'ค้นหาโน้ต' }).fill('handshake');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(`${server.url}?q=handshake`);
  await expect(page.getByRole('status')).toHaveText('พบ 1 โน้ตสำหรับ “handshake”');

  await page.goBack();
  await page.getByRole('link', { name: 'กลับหน้าแรก' }).click();
  await expect(page).toHaveURL(server.url);
});
