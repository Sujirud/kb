import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { NodeVault, startServer, type RunningServer } from '../node/index.ts';

let root: string;
let server: RunningServer;

// Two questions with one right answer each, then a question with several.
const note = `---
title: แบบทดสอบ
summary: s
---

{% quiz %}
{% question id="even01" %}
ข้อใดเป็นเลขคู่?

- [ ] 3
- [x] 4
- [ ] 5

{% explain %}
สี่หารด้วยสองลงตัว
{% /explain %}
{% /question %}

{% question id="odd002" %}
ข้อใดเป็นเลขคี่?

- [x] 7
- [ ] 8
{% /question %}
{% /quiz %}

{% quiz %}
{% question id="prime1" %}
ข้อใดเป็นจำนวนเฉพาะ?

- [x] 2
- [x] 3
- [ ] 4
- [x] 5

{% explain %}
สี่หารด้วยสองลงตัว จึงไม่ใช่จำนวนเฉพาะ
{% /explain %}
{% /question %}
{% /quiz %}
`;

// A quiz whose right option and explanation have words of their own, for what search shows of it.
const protocols = `---
title: คำถามเรื่องโปรโตคอล
summary: s
---

{% quiz %}
{% question id="proto1" %}
โปรโตคอลใดส่งข้อมูลโดยไม่ต้องเชื่อมต่อก่อน?

- [ ] TCP
- [x] UDP

{% explain %}
ส่ง datagram ได้ทันที
{% /explain %}
{% /question %}
{% /quiz %}
`;

/** A quiz whose question about odd numbers comes after what `before` adds, for a note edited while it is open. */
const editing = (before: string) => `---
title: แก้ระหว่างเปิด
summary: s
---

{% quiz %}
${before}{% question id="odd003" %}
ข้อใดเป็นเลขคี่?

- [x] 7
- [ ] 8
{% /question %}
{% /quiz %}
`;

test.beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'kb-quiz-'));
  await mkdir(path.join(root, 'notes/quiz'), { recursive: true });
  await writeFile(path.join(root, 'notes/quiz/index.md'), note);
  await mkdir(path.join(root, 'notes/editing'), { recursive: true });
  await mkdir(path.join(root, 'notes/protocols'), { recursive: true });
  await writeFile(path.join(root, 'notes/protocols/index.md'), protocols);
  await writeFile(path.join(root, 'notes/editing/index.md'), editing(''));
  server = await startServer({ vault: new NodeVault(root), port: 0 });
});

test.afterAll(async () => {
  await server.close();
  await rm(root, { recursive: true, force: true });
});

async function openQuizzes(page: Page) {
  await page.goto(`${server.url}quiz/`);
  const quizzes = page.getByRole('region', { name: 'แบบทดสอบ' });
  await expect(quizzes).toHaveCount(2);
  return { one: quizzes.first(), several: quizzes.nth(1) };
}

test('a reader answers one question at a time, sees the answer as they pick, and gets a score once all are answered', async ({ page }) => {
  const { one: quiz } = await openQuizzes(page);
  const option = (name: string) => quiz.getByRole('button', { name });
  await expect(quiz.getByText('1 / 2')).toBeVisible();
  await expect(quiz.getByText('ข้อใดเป็นเลขคี่?')).toHaveCount(0);
  await expect(quiz.getByRole('button', { name: 'ก่อนหน้า' })).toBeDisabled();

  await option('3').click();
  await expect(quiz.getByText('ยังไม่ถูก ดูคำอธิบายด้านล่าง')).toBeVisible();
  await expect(option('3')).toContainText('ผิด');
  await expect(option('4')).toContainText('ข้อที่ถูก');
  await expect(quiz.getByText('สี่หารด้วยสองลงตัว')).toBeVisible();
  // An answered question is locked: another pick changes nothing.
  await option('5').click({ force: true });
  await expect(option('5')).not.toContainText('ผิด');
  await expect(option('3')).toContainText('ผิด');
  await expect(quiz.getByText(/จาก 2 ข้อ/)).toHaveCount(0);

  await quiz.getByRole('button', { name: 'ถัดไป' }).click();
  await expect(quiz.getByText('2 / 2')).toBeVisible();
  await expect(quiz.getByText('ข้อใดเป็นเลขคี่?')).toBeVisible();
  await expect(quiz.getByRole('button', { name: 'ถัดไป' })).toBeDisabled();
  await option('7').click();
  await expect(quiz.getByText('ถูกต้อง')).toBeVisible();
  await expect(option('7')).toContainText('ถูก');
  await expect(quiz.getByText('ถูก 1 จาก 2 ข้อ')).toBeVisible();

  // Going back keeps the answer.
  await quiz.getByRole('button', { name: 'ก่อนหน้า' }).click();
  await expect(option('3')).toContainText('ผิด');
  await expect(quiz.getByText('ยังไม่ถูก ดูคำอธิบายด้านล่าง')).toBeVisible();

  await quiz.getByRole('button', { name: 'ทำใหม่' }).click();
  await expect(quiz.getByText('1 / 2')).toBeVisible();
  await expect(option('3')).not.toContainText('ผิด');
  await expect(option('3')).toBeEnabled();
  await expect(quiz.getByText(/จาก 2 ข้อ/)).toHaveCount(0);
  await expect(quiz.getByRole('button', { name: 'ทำใหม่' })).toHaveCount(0);
  await expect(option('3')).toBeFocused();
});

test('a question with several right answers shows its answer when checked, and is right only with every right option ticked', async ({ page }) => {
  const { several: quiz } = await openQuizzes(page);
  const option = (name: string) => quiz.getByRole('checkbox', { name });
  const check = quiz.getByRole('button', { name: 'ตรวจคำตอบ' });
  // A single question needs no counter or buttons to move.
  await expect(quiz.getByRole('button', { name: 'ถัดไป' })).toHaveCount(0);
  await expect(check).toBeDisabled();

  await option('2').check();
  await option('4').check();
  await option('4').uncheck();
  await option('3').check();
  await expect(quiz.getByText('ถูกต้อง')).toHaveCount(0);
  await check.click();
  await expect(quiz.getByText('ยังไม่ถูก ดูคำอธิบายด้านล่าง')).toBeVisible();
  await expect(option('2')).toBeChecked();
  await expect(quiz.getByText('2ถูก')).toBeVisible();
  await expect(quiz.getByText('5ข้อที่ถูก')).toBeVisible();
  await expect(quiz.getByText('สี่หารด้วยสองลงตัว จึงไม่ใช่จำนวนเฉพาะ')).toBeVisible();
  await expect(check).toHaveCount(0);
  // Checked answers are locked.
  await option('5').click({ force: true });
  await expect(option('5')).not.toBeChecked();

  await quiz.getByRole('button', { name: 'ทำใหม่' }).click();
  await expect(option('2')).not.toBeChecked();
  for (const name of ['2', '3', '5']) await option(name).check();
  await quiz.getByRole('button', { name: 'ตรวจคำตอบ' }).click();
  await expect(quiz.getByText('ถูกต้อง')).toBeVisible();
});

test('a quiz can be done from the keyboard alone, and the focus stays where the reader is', async ({ page, browserName }) => {
  const { one, several } = await openQuizzes(page);
  // Safari moves Tab focus only between text fields unless the reader turns that on; Option-Tab reaches every control.
  const tab = (back = false) => page.keyboard.press(`${browserName === 'webkit' ? 'Alt+' : ''}${back ? 'Shift+' : ''}Tab`);
  await one.getByRole('button', { name: '3' }).focus();
  await tab();
  await expect(one.getByRole('button', { name: '4' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(one.getByText('ถูกต้อง')).toBeVisible();
  // A locked option keeps the focus, and every control stays in the tab order.
  await expect(one.getByRole('button', { name: '4' })).toBeFocused();
  await tab();
  await tab();
  await expect(one.getByRole('button', { name: 'ก่อนหน้า' })).toBeFocused();
  await tab();
  await page.keyboard.press('Enter');
  await expect(one.getByText('2 / 2')).toBeVisible();
  await expect(one.getByRole('button', { name: 'ถัดไป' })).toBeFocused();
  await tab(true);
  await tab(true);
  await tab(true);
  await page.keyboard.press('Space');
  await expect(one.getByText('ถูก 2 จาก 2 ข้อ')).toBeVisible();
  for (let i = 0; i < 4; i++) await tab();
  await expect(one.getByRole('button', { name: 'ทำใหม่' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(one.getByRole('button', { name: '3' })).toBeFocused();

  await several.getByRole('checkbox', { name: '2' }).focus();
  for (const tick of [true, true, false, true]) {
    if (tick) await page.keyboard.press('Space');
    await tab();
  }
  await expect(several.getByRole('button', { name: 'ตรวจคำตอบ' })).toBeFocused();
  await page.keyboard.press('Enter');
  // The button gives way to the result, which takes the focus and reads it out.
  await expect(several.getByText('ถูกต้อง')).toBeFocused();
});

test('an answer stays with its question when the note changes while it is open', async ({ page }) => {
  await page.goto(`${server.url}editing/`);
  const quiz = page.getByRole('region', { name: 'แบบทดสอบ' });
  await quiz.getByRole('button', { name: '8' }).click();
  await expect(quiz.getByText('ยังไม่ถูก')).toBeVisible();

  await writeFile(path.join(root, 'notes/editing/index.md'), editing('{% question id="even04" %}\nข้อใดเป็นเลขคู่?\n\n- [x] 2\n- [ ] 3\n{% /question %}\n\n'));
  await expect(quiz.getByText('1 / 2')).toBeVisible();
  await expect(quiz.getByText('ข้อใดเป็นเลขคู่?')).toBeVisible();
  await expect(quiz.getByRole('button', { name: '3' })).toBeEnabled();
  await expect(quiz.getByText('ยังไม่ถูก')).toHaveCount(0);
  await quiz.getByRole('button', { name: 'ถัดไป' }).click();
  await expect(quiz.getByRole('button', { name: '8' })).toContainText('ผิด');
});

test('search finds a quiz by its questions and options, and shows neither which are right nor the explanations', async ({ page }) => {
  await page.goto(server.url);
  const box = page.getByRole('searchbox', { name: 'ค้นหาโน้ต' });
  await box.fill('udp');
  await expect(page.getByRole('status')).toHaveText('พบ 1 โน้ตสำหรับ “udp”');
  const results = page.locator('.result-list');
  await expect(results).toContainText('UDP');
  await expect(results).not.toContainText('[x]');
  await expect(results).not.toContainText('[ ]');

  await box.fill('datagram');
  await expect(page.getByRole('status')).toContainText('ไม่พบโน้ตที่ตรงกับ “datagram”');
});
