import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { NodeVault, startServer, type RunningServer } from '../node/index.ts';

let root: string;
let server: RunningServer;

// A set of two cards, then a set of one.
const note = `---
title: แฟลชการ์ด
summary: s
---

{% flashcards %}
{% card id="card01" %}
SYN ย่อมาจากอะไร
{% back %}
Synchronize
{% /back %}
{% /card %}

{% card id="card02" %}
ACK ย่อมาจากอะไร
{% back %}
Acknowledgment คือการตอบรับว่าได้รับข้อมูลถึงลำดับใดแล้ว ฝั่งที่ส่งจึงรู้ว่าต้องส่งอะไรซ้ำ และส่งอะไรต่อได้เลย
{% /back %}
{% /card %}
{% /flashcards %}

{% flashcards %}
{% card id="card03" %}
RTT ย่อมาจากอะไร
{% back %}
Round-trip time
{% /back %}
{% /card %}
{% /flashcards %}
`;

/** A set whose card about RTT comes after what `before` adds, for a note edited while it is open. */
const editing = (before: string) => `---
title: แก้ระหว่างเปิด
summary: s
---

{% flashcards %}
${before}{% card id="card04" %}
RTT ย่อมาจากอะไร
{% back %}
Round-trip time
{% /back %}
{% /card %}
{% /flashcards %}
`;

test.beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'kb-flashcards-'));
  await mkdir(path.join(root, 'notes/cards'), { recursive: true });
  await writeFile(path.join(root, 'notes/cards/index.md'), note);
  await mkdir(path.join(root, 'notes/editing'), { recursive: true });
  await writeFile(path.join(root, 'notes/editing/index.md'), editing(''));
  server = await startServer({ vault: new NodeVault(root), port: 0 });
});

test.afterAll(async () => {
  await server.close();
  await rm(root, { recursive: true, force: true });
});

async function openSets(page: Page) {
  await page.goto(`${server.url}cards/`);
  const sets = page.getByRole('region', { name: 'แฟลชการ์ด' });
  await expect(sets).toHaveCount(2);
  const two = sets.first();
  // The card is one button, named by the side that shows and its text; the other side is in it unseen.
  return { two, one: sets.nth(1), card: two.getByRole('button', { name: /^ด้าน/ }) };
}

test('a reader turns a card with a tap and moves between cards, each showing its front first', async ({ page }) => {
  const { two, one, card } = await openSets(page);
  await expect(two.getByText('1 / 2')).toBeVisible();
  await expect(card).toHaveAccessibleName(/^ด้านหน้า SYN ย่อมาจากอะไร/);
  await expect(card).toHaveAttribute('aria-pressed', 'false');
  await expect(two.getByText('Synchronize')).toBeHidden();
  await expect(two.getByRole('button', { name: 'ก่อนหน้า' })).toBeDisabled();

  await card.click();
  await expect(card).toHaveAccessibleName(/^ด้านหลัง Synchronize/);
  await expect(card).toHaveAttribute('aria-pressed', 'true');
  await expect(two.getByText('SYN ย่อมาจากอะไร')).toBeHidden();
  await card.click();
  await expect(card).toHaveAccessibleName(/^ด้านหน้า SYN ย่อมาจากอะไร/);

  await card.click();
  await two.getByRole('button', { name: 'ถัดไป' }).click();
  await expect(two.getByText('2 / 2')).toBeVisible();
  await expect(card).toHaveAccessibleName(/^ด้านหน้า ACK ย่อมาจากอะไร/);
  // The last card does not lead back to the first.
  await expect(two.getByRole('button', { name: 'ถัดไป' })).toBeDisabled();
  await two.getByRole('button', { name: 'ถัดไป' }).click({ force: true });
  await expect(two.getByText('2 / 2')).toBeVisible();
  await two.getByRole('button', { name: 'ก่อนหน้า' }).click();
  await expect(card).toHaveAccessibleName(/^ด้านหน้า SYN ย่อมาจากอะไร/);

  // A set of one card has nowhere to move.
  await expect(one.getByText(/\d \/ \d/)).toHaveCount(0);
  await expect(one.getByRole('button', { name: 'ถัดไป' })).toHaveCount(0);
  await one.getByRole('button', { name: /^ด้าน/ }).click();
  await expect(one.getByText('Round-trip time')).toBeVisible();
});

test('turning a card leaves the buttons below it where they were, even when its back is longer', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { two, card } = await openSets(page);
  const next = two.getByRole('button', { name: 'ถัดไป' });
  await next.click();
  const before = await next.boundingBox();
  await card.click();
  await expect(card).toHaveAccessibleName(/^ด้านหลัง Acknowledgment/);
  expect(await next.boundingBox()).toEqual(before);
});

test('a card added before the turned one while the note is open shows its front', async ({ page }) => {
  await page.goto(`${server.url}editing/`);
  const set = page.getByRole('region', { name: 'แฟลชการ์ด' });
  const card = set.getByRole('button', { name: /^ด้าน/ });
  await card.click();
  await expect(card).toHaveAccessibleName(/^ด้านหลัง Round-trip time/);

  await writeFile(path.join(root, 'notes/editing/index.md'), editing('{% card id="card05" %}\nACK ย่อมาจากอะไร\n{% back %}\nAcknowledgment\n{% /back %}\n{% /card %}\n\n'));
  await expect(set.getByText('1 / 2')).toBeVisible();
  await expect(card).toHaveAccessibleName(/^ด้านหน้า ACK ย่อมาจากอะไร/);
});

test('cards can be turned and moved between from the keyboard alone', async ({ page, browserName }) => {
  const { two, card } = await openSets(page);
  // Safari moves Tab focus only between text fields unless the reader turns that on; Option-Tab reaches every control.
  const tab = () => page.keyboard.press(`${browserName === 'webkit' ? 'Alt+' : ''}Tab`);
  await card.focus();
  await page.keyboard.press('Space');
  await expect(card).toHaveAccessibleName(/^ด้านหลัง Synchronize/);
  await page.keyboard.press('Enter');
  await expect(card).toHaveAccessibleName(/^ด้านหน้า SYN ย่อมาจากอะไร/);

  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowRight');
  await expect(two.getByText('2 / 2')).toBeVisible();
  await expect(card).toHaveAccessibleName(/^ด้านหน้า ACK ย่อมาจากอะไร/);
  await expect(card).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(two.getByText('2 / 2')).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(two.getByText('1 / 2')).toBeVisible();

  await tab();
  await tab();
  await expect(two.getByRole('button', { name: 'ถัดไป' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(two.getByText('2 / 2')).toBeVisible();
  // The button stays in reach once it leads nowhere, so the focus stays where the reader is.
  await expect(two.getByRole('button', { name: 'ถัดไป' })).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(two.getByText('1 / 2')).toBeVisible();
});
