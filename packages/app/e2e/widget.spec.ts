import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { NodeVault, startServer, type RunningServer } from '../node/index.ts';
import { recordViolations } from './violations.ts';

let root: string;
let server: RunningServer;

/** Widget files, which the tests below name by their lines. */
const files: Record<string, string> = {
  // A slider whose value goes through a library from vendor/, above a box taller than the tag says.
  'chart.html': `<label for="n">จำนวน</label>
<input id="n" type="range" min="0" max="10" value="5">
<p id="out"></p>
<div style="height: 300px"></div>
<script>
  const n = document.getElementById('n');
  const show = () => (document.getElementById('out').textContent = \`สองเท่าคือ \${double(Number(n.value))}\`);
  n.addEventListener('input', show);
  show();
</script>
`,
  // Each throws on its fourth line: as it first runs, when its button is pressed, and in a timer.
  'first-run.html': `<p>ก่อน</p>
<script>
  const ready = true;
  throw new Error('cannot draw');
</script>
`,
  'button.html': `<button id="b" type="button">กด</button>
<script>
  document.getElementById('b').addEventListener('click', () => {
    null.draw();
  });
</script>
`,
  'timer.html': `<p>ก่อน</p>
<script>
  setTimeout(() => {
    null.draw();
  });
</script>
`,
  // Grows in its own ResizeObserver callback, after which the browser puts the notifications left over off a frame.
  'grows.html': `<p id="box">โตเอง</p>
<script>
  const box = document.getElementById('box');
  let grown = 0;
  new ResizeObserver(() => grown++ < 3 && (box.style.height = \`\${40 + grown * 20}px\`)).observe(box);
</script>
`,
  'edited.html': '<p id="out">แบบแรก</p>\n',
  // Asks another site for a page and a picture, and says what came of each.
  'network.html': `<p id="out"></p>
<script>
  const out = document.getElementById('out');
  fetch('https://example.com/').then(() => (out.textContent += ' page reached'), () => (out.textContent += ' page blocked'));
  const picture = new Image();
  picture.onload = () => (out.textContent += ' picture reached');
  picture.onerror = () => (out.textContent += ' picture blocked');
  picture.src = 'https://example.com/picture.png';
</script>
`,
};

const widget = (file: string, height: number, libs = '') => `{% widget src="widgets/${file}" height=${height}${libs} %}\nคำบรรยายของ ${file}\n{% /widget %}`;

test.beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'kb-widget-'));
  await cp(path.join(import.meta.dirname, '../../../fixtures/check/valid'), root, { recursive: true });
  await mkdir(path.join(root, 'vendor'));
  await writeFile(path.join(root, 'vendor/double.js'), 'window.double = (x) => 2 * x;\n');
  // The widget that asks for other sites has a note of its own, since the policy reports each request it blocks.
  const notes = {
    playground: [
      widget('chart.html', 100, ' libs=["double"]'),
      widget('first-run.html', 60),
      widget('button.html', 60),
      widget('timer.html', 60),
      widget('missing.html', 60),
      widget('grows.html', 60),
    ],
    offline: [widget('network.html', 60)],
    editing: [widget('edited.html', 60)],
  };
  for (const [slug, uses] of Object.entries(notes)) {
    const note = path.join(root, 'notes/misc', slug);
    await mkdir(path.join(note, 'widgets'), { recursive: true });
    for (const [name, text] of Object.entries(files)) await writeFile(path.join(note, 'widgets', name), text);
    await writeFile(path.join(note, 'index.md'), `---\ntitle: ${slug}\nsummary: s\n---\n\nก่อน widget\n\n${uses.join('\n\n')}\n\nหลัง widget\n`);
  }
  server = await startServer({ vault: new NodeVault(root), port: 0 });
});

test.afterAll(async () => {
  await server.close();
  await rm(root, { recursive: true, force: true });
});

// Chromium holds back a cross-origin frame that is off the screen, so every widget of the note fits on it.
test.use({ viewport: { width: 1280, height: 2400 } });

/** Opens a note, and waits until every widget in it has loaded or given way to an error box. */
async function openWidgets(page: Page, slug = 'playground'): Promise<void> {
  await page.goto(`${server.url}${slug}/`);
  await expect(page.getByText('หลัง widget')).toBeVisible();
  await expect(page.getByRole('status')).toHaveCount(0);
}

test('a widget runs in a sandboxed document of its own, with the app\'s fonts, its library and the height of what it shows', async ({ page }) => {
  const violations = await recordViolations(page);
  await openWidgets(page);

  const frame = page.frameLocator('iframe[title="widget chart"]');
  await expect(frame.locator('#out')).toHaveText('สองเท่าคือ 10');
  await frame.getByRole('slider').fill('7');
  await expect(frame.locator('#out')).toHaveText('สองเท่าคือ 14');
  await expect(page.locator('figure.widget figcaption').first()).toHaveText('คำบรรยายของ chart.html');

  const document = page.frames().find((f) => f.url().includes('/chart+double.html'))!;
  const inside = await document.evaluate(async () => {
    await window.document.fonts.ready;
    const fonts = [...window.document.fonts].filter((font) => font.status === 'loaded').map((font) => font.family.replaceAll('"', ''));
    return { origin, fonts, height: window.document.documentElement.getBoundingClientRect().height };
  });
  expect(inside.origin).toBe('null');
  expect(inside.fonts).toContain('Bai Jamjuree');
  // The frame takes the height of what the widget shows, not the 100px the tag declares.
  expect(inside.height).toBeGreaterThan(300);
  await expect(page.locator('iframe[title="widget chart"]')).toHaveJSProperty('offsetHeight', Math.ceil(inside.height));

  expect(await violations()).toEqual([]);
});

test('an error in a widget, or a widget file that is missing, gives an error box at its line in the file, and the rest of the note shows', async ({ page, browserName }) => {
  await openWidgets(page);
  await page.frameLocator('iframe[title="widget button"]').getByRole('button').click();

  const box = (file: string) => page.getByRole('alert').filter({ hasText: `notes/misc/playground/widgets/${file}` });
  for (const file of ['first-run.html', 'button.html', 'timer.html', 'missing.html']) await expect(box(file)).toContainText('widget ทำงานผิดพลาด');
  // WebKit hides the details of an error from a sandboxed document, and only what the helper guards gets them back.
  if (browserName === 'webkit') {
    await expect(box('first-run.html')).toContainText('Chrome shows them');
  } else {
    await expect(box('first-run.html')).toContainText('Error: cannot draw');
    await expect(box('first-run.html')).toContainText('first-run.html:4');
  }
  await expect(box('button.html')).toContainText('TypeError');
  await expect(box('button.html')).toContainText('button.html:4');
  await expect(box('timer.html')).toContainText('timer.html:4');
  await expect(box('missing.html')).toContainText('There is no file notes/misc/playground/widgets/missing.html.');
  await expect(page.frameLocator('iframe[title="widget grows"]').locator('#box')).toHaveText('โตเอง');
  await expect(box('grows.html')).toHaveCount(0);
  await expect(page.getByText('ก่อน widget')).toBeVisible();
  await expect(page.getByText('หลัง widget')).toBeVisible();
});

test('a widget can reach no other site', async ({ page }) => {
  const reached: string[] = [];
  await page.route('https://example.com/**', (route) => {
    reached.push(route.request().url());
    return route.abort();
  });
  await openWidgets(page, 'offline');
  const out = page.frameLocator('iframe[title="widget network"]').locator('#out');
  await expect(out).toContainText('page blocked');
  await expect(out).toContainText('picture blocked');
  expect(reached).toEqual([]);
});

test('a widget document opened on its own still runs in a sandbox', async ({ page }) => {
  await page.goto(`${server.url}widgets/notes/misc/playground/widgets/chart+double.html`);
  await expect(page.locator('#out')).toHaveText('สองเท่าคือ 10');
  expect(await page.evaluate(() => origin)).toBe('null');
});

test('a widget loads again when its file changes', async ({ page }) => {
  await openWidgets(page, 'editing');
  const out = page.frameLocator('iframe[title="widget edited"]').locator('#out');
  await expect(out).toHaveText('แบบแรก');
  await writeFile(path.join(root, 'notes/misc/editing/widgets/edited.html'), '<p id="out">แบบที่สอง</p>\n');
  await expect(out).toHaveText('แบบที่สอง');
});
