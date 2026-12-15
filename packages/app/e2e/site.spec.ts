import { appendFile, cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { buildSite, NodeVault } from '../node/index.ts';
import { servePages } from './pages-server.ts';
import { recordViolations } from './violations.ts';

let root: string;
let site: Awaited<ReturnType<typeof servePages>>;

test.beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'kb-site-'));
  const vault = path.join(root, 'vault');
  await cp(path.join(import.meta.dirname, '../../../fixtures/check/valid'), vault, { recursive: true });
  // A component's view and stylesheet load apart from the main chunk, as Mermaid does for the note's diagram, and
  // must be found under the base path too.
  await appendFile(path.join(vault, 'notes/networking/tcp-handshake/index.md'), '\n{% callout %}\nกล่องท้ายโน้ต\n{% /callout %}\n');
  // A widget, whose document, library and data are files under the base path too.
  await mkdir(path.join(vault, 'vendor'));
  await writeFile(path.join(vault, 'vendor/double.js'), 'window.double = (x) => 2 * x;\n');
  await mkdir(path.join(vault, 'notes/networking/tcp-handshake/widgets'));
  await writeFile(path.join(vault, 'notes/networking/tcp-handshake/widgets/answer.html'), '<p id="out"></p>\n<script>\n  kb.onData((rows) => (document.getElementById(\'out\').textContent = `สองเท่าคือ ${double(Number(rows[0].x))}`));\n</script>\n');
  await writeFile(path.join(vault, 'notes/networking/tcp-handshake/answer.csv'), 'x\n21\n');
  await appendFile(path.join(vault, 'notes/networking/tcp-handshake/index.md'), '\n{% widget src="widgets/answer.html" libs=["double"] data="answer.csv" height=60 %}\nคำตอบ\n{% /widget %}\n');
  await mkdir(path.join(vault, 'notes/networking/udp-draft'));
  await writeFile(path.join(vault, 'notes/networking/udp-draft/index.md'), '---\ntitle: UDP draft\nsummary: s\ndraft: true\n---\n\nต่างจาก [[tcp-handshake]]\n');
  await appendFile(path.join(vault, 'notes/networking/tcp-handshake/index.md'), '\nร่างที่ยังไม่เผยแพร่ [[udp-draft|UDP]]\n');
  await buildSite({ vault: new NodeVault(vault), outDir: path.join(root, 'site'), base: '/kb/' });
  site = await servePages(path.join(root, 'site'), '/kb/');
});

test.afterAll(async () => {
  await site.close();
  await rm(root, { recursive: true, force: true });
});

/** Every request the page makes, and those that failed; a path missing the base path fails on GitHub Pages too. */
function watchRequests(page: Page): { urls: string[]; failed: string[] } {
  const seen = { urls: [] as string[], failed: [] as string[] };
  page.on('request', (request) => seen.urls.push(request.url()));
  page.on('response', (response) => {
    if (response.status() >= 400 && response.request().resourceType() !== 'document') seen.failed.push(response.url());
  });
  return seen;
}

test('a shared link opens on its note, and the page names the note before any script runs', async ({ page }) => {
  const html = await (await page.request.get(`${site.url}tcp-handshake/`)).text();
  expect(html).toContain('<title>TCP handshake · kb</title>');
  expect(html).toContain('<meta name="description" content="ทำไม TCP ต้องยืนยันการเชื่อมต่อ 3 ขั้นก่อนส่งข้อมูล">');

  const requests = watchRequests(page);
  await page.goto(`${site.url}tcp-handshake/`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('TCP handshake');
  await expect(page.getByRole('cell', { name: 'SYN' })).toBeVisible();
  await expect(page.getByRole('note')).toContainText('กล่องท้ายโน้ต');
  await expect(page.locator('figure svg[aria-roledescription]')).toContainText('SYN (seq=x)');
  await expect(page.getByRole('img')).toHaveJSProperty('complete', true);
  expect(await page.getByRole('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  const fonts = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].filter((font) => font.status === 'loaded').map((font) => font.family.replaceAll('"', ''));
  });
  expect(fonts).toContain('Bai Jamjuree');
  expect(requests.failed).toEqual([]);
  expect(requests.urls.filter((url) => !url.startsWith(site.url))).toEqual([]);
});

test('a widget loads under the base path, with its library and the app\'s fonts, and breaks no policy', async ({ page }) => {
  const violations = await recordViolations(page);
  const requests = watchRequests(page);
  await page.goto(`${site.url}tcp-handshake/`);
  // Chromium holds back a cross-origin frame until it is on the screen.
  await page.locator('iframe[title="widget answer"]').scrollIntoViewIfNeeded();
  await expect(page.frameLocator('iframe[title="widget answer"]').locator('#out')).toHaveText('สองเท่าคือ 42');
  const widget = page.frames().find((frame) => frame.url() === `${site.url}widgets/notes/networking/tcp-handshake/widgets/answer+double.html`)!;
  const fonts = await widget.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].filter((font) => font.status === 'loaded').map((font) => font.family.replaceAll('"', ''));
  });
  expect(fonts).toContain('Bai Jamjuree');
  expect(await violations()).toEqual([]);
  expect(requests.failed).toEqual([]);
  expect(requests.urls.filter((url) => !url.startsWith(site.url))).toEqual([]);
});

test('the home page lists every note but drafts', async ({ page }) => {
  // A fragment that is not a valid escape names no heading, and must not stop the page.
  await page.goto(`${site.url}#%`);
  const main = page.getByRole('main');
  await expect(main.getByRole('link', { name: 'networking 2 โน้ต' })).toBeVisible();
  await expect(main.getByRole('link', { name: /UDP draft/ })).toHaveCount(0);
  await main.getByRole('link', { name: /TCP handshake/ }).click();
  await expect(page).toHaveURL(`${site.url}tcp-handshake/`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('TCP handshake');

  expect((await page.goto(`${site.url}udp-draft/`))?.status()).toBe(404);
  expect((await page.request.get(`${site.url}api/files/notes/networking/udp-draft/index.md`)).status()).toBe(404);
});

test('search loads under the base path and finds no draft', async ({ page }) => {
  const requests = watchRequests(page);
  await page.goto(`${site.url}?q=handshake`);
  const status = page.getByRole('status');
  await expect(status).toHaveText('พบ 1 โน้ตสำหรับ “handshake”');
  await page.locator('.result-list a').click();
  await expect(page).toHaveURL(`${site.url}tcp-handshake/`);
  await page.goBack();
  await page.getByRole('searchbox', { name: 'ค้นหาโน้ต' }).fill('draft');
  await expect(status).toContainText('ไม่พบโน้ตที่ตรงกับ “draft”');
  expect(await (await page.request.get(`${site.url}api/search.json`)).text()).not.toContain('udp-draft');
  expect(requests.failed).toEqual([]);
  expect(requests.urls.filter((url) => !url.startsWith(site.url))).toEqual([]);
});

test('a note lists the published notes that link to it, and a link to a draft is only its text', async ({ page }) => {
  await page.goto(`${site.url}tcp-handshake/`);
  await expect(page.getByRole('region', { name: 'โน้ตที่ลิงก์มาที่นี่' }).getByRole('link')).toHaveText([/^เลขลำดับ/]);
  await expect(page.getByText('ร่างที่ยังไม่เผยแพร่ UDP')).toBeVisible();
  await expect(page.getByRole('link', { name: 'UDP' })).toHaveCount(0);
  expect((await page.request.get(`${site.url}api/backlinks/udp-draft.json`)).status()).toBe(404);
});

test('a path with no page gets the 404 page, which leads home', async ({ page }) => {
  const requests = watchRequests(page);
  // %E0 is a broken escape, which GitHub Pages also answers with the 404 page.
  for (const missing of ['%E0/', 'no/such/page']) {
    const response = await page.goto(`${site.url}${missing}`);
    expect(response?.status(), missing).toBe(404);
    await expect(page.getByRole('heading', { level: 1 }), missing).toHaveText('ไม่พบหน้านี้');
  }
  await expect(page).toHaveTitle('ไม่พบหน้านี้ · kb');
  expect(requests.failed).toEqual([]);
  await page.getByRole('link', { name: 'กลับหน้าแรก' }).click();
  await expect(page).toHaveURL(site.url);
  await expect(page.getByRole('main').getByRole('link', { name: 'networking 2 โน้ต' })).toBeVisible();
});

test('no page runs a script written into it', async ({ page }) => {
  for (const url of [site.url, `${site.url}tcp-handshake/`, `${site.url}no-such-note/`]) {
    await page.goto(url);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const ran = await page.evaluate(() => {
      const script = document.createElement('script');
      script.textContent = 'document.documentElement.dataset.injected = "yes"';
      document.head.append(script);
      return document.documentElement.dataset.injected === 'yes';
    });
    expect(ran, url).toBe(false);
  }
});
