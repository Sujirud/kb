import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { NodeVault, startServer, type RunningServer } from '../node/index.ts';

let root: string;
let server: RunningServer;

test.beforeAll(async () => {
  // A copy, because one test edits a note.
  root = await mkdtemp(path.join(tmpdir(), 'kb-e2e-'));
  await cp(path.join(import.meta.dirname, '../../../fixtures/check/valid'), root, { recursive: true });
  server = await startServer({ vault: new NodeVault(root), port: 0 });
});

test.afterAll(async () => {
  await server.close();
  await rm(root, { recursive: true, force: true });
});

test('the home page shows the topics and opens a note', async ({ page }) => {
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
});

test('an open note follows changes to its file within a second', async ({ page }) => {
  const events = page.waitForResponse((response) => response.url().endsWith('/api/events'));
  await page.goto(`${server.url}sequence-number/`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('เลขลำดับ');
  await events;

  const file = path.join(root, 'notes/networking/sequence-number/index.md');
  await writeFile(file, (await readFile(file, 'utf8')).replace('title: เลขลำดับ', 'title: เลขลำดับของ TCP'));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('เลขลำดับของ TCP', { timeout: 1000 });
});

test('seven open tabs all load, and all follow changes', async ({ context }) => {
  // Browsers open at most six connections to one server, shared by every tab.
  const pages = await Promise.all(Array.from({ length: 7 }, () => context.newPage()));
  for (const page of pages) {
    await page.goto(`${server.url}inbox-note/`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('โน้ตที่ยังไม่จัดหัวข้อ');
  }
  const file = path.join(root, 'notes/inbox-note/index.md');
  await writeFile(file, (await readFile(file, 'utf8')).replace('title: โน้ตที่ยังไม่จัดหัวข้อ', 'title: โน้ตรอจัดหัวข้อ'));
  for (const page of pages) await expect(page.getByRole('heading', { level: 1 })).toHaveText('โน้ตรอจัดหัวข้อ', { timeout: 1000 });
});

test('a link to a heading lands on it, even when the heading shares a name with part of the page', async ({ page }) => {
  const filler = Array.from({ length: 80 }, (_, i) => `ย่อหน้าที่ ${i + 1}`).join('\n\n');
  await mkdir(path.join(root, 'notes/misc/long-note'), { recursive: true });
  await writeFile(path.join(root, 'notes/misc/long-note/index.md'), `---\ntitle: Long\nsummary: s\n---\n\n${filler}\n\n## Root\n\nท้ายโน้ต\n`);
  await page.goto(`${server.url}long-note/#root`);
  await expect(page.getByRole('heading', { name: 'Root' })).toBeInViewport();
});

for (const [width, label] of [[1280, 'แสดงแถบข้าง'], [800, 'เปิดรายการโน้ต']] as const) {
  test(`every button tip in the top bar stays on the screen at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`${server.url}sequence-number/`);
    if (width >= 900) await page.getByRole('button', { name: 'ซ่อนแถบข้าง' }).click();
    await expect(page.getByRole('button', { name: label })).toBeVisible();
    // A tip is laid out while hidden, so its box can be measured without waiting for a hover.
    const tips = await page.locator('.bar [data-tip]').evaluateAll((buttons) => buttons.map((button) => {
      const box = button.getBoundingClientRect();
      const tip = getComputedStyle(button, '::after');
      const left = box.left + parseFloat(tip.left) + new DOMMatrix(tip.transform).m41;
      return { tip: (button as HTMLElement).dataset.tip, left, right: left + parseFloat(tip.width) };
    }));
    expect(tips.map((tip) => tip.tip)).toContain(label);
    for (const tip of tips) {
      expect(tip.left, tip.tip).toBeGreaterThanOrEqual(0);
      expect(tip.right, tip.tip).toBeLessThanOrEqual(width);
    }
  });
}

test('the top bar is fixed and opaque, with nothing blurred behind it', async ({ page }) => {
  // iOS moves a sticky bar along with the page when it bounces past its end, so the bar slid off the screen;
  // a fixed bar stays put. A backdrop filter on the sticky bar lost the buttons and left only the blur.
  await page.goto(`${server.url}sequence-number/`);
  const bar = await page.locator('.bar').evaluate((element) => {
    const style = getComputedStyle(element);
    return { position: style.position, filter: style.backdropFilter || style.getPropertyValue('-webkit-backdrop-filter'), background: style.backgroundColor };
  });
  expect(bar).toEqual({ position: 'fixed', filter: 'none', background: expect.stringMatching(/^rgb\(/) });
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

test('the hidden skip link casts no shadow into the page', async ({ page }) => {
  // Its shadow reached past the top edge, and the top bar's blur smeared it into a dark patch on iOS.
  await page.goto(`${server.url}sequence-number/`);
  const link = page.locator('.skip-link');
  await expect(link).toHaveCSS('box-shadow', 'none');
  // WebKit moves Tab focus past links unless the user turns that on, so focus it directly.
  await link.focus();
  await expect(link).toBeInViewport();
  await expect(link).not.toHaveCSS('box-shadow', 'none');
});

test('a page that matches no note says so and leads home', async ({ page }) => {
  await page.goto(`${server.url}no-such-note/`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('ไม่พบหน้านี้');
  await page.getByRole('link', { name: 'กลับหน้าแรก' }).click();
  await expect(page).toHaveURL(server.url);
});

test('the chosen theme stays after a reload', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto(server.url);
  await page.getByRole('button', { name: 'เปลี่ยนเป็นโหมดมืด' }).click();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('button', { name: 'เปลี่ยนเป็นโหมดสว่าง' })).toBeVisible();
});
