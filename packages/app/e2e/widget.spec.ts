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
  // Leaves for another site in its own frame when its button is pressed.
  'leave.html': `<button id="b" type="button">ออกไป</button>
<script>
  document.getElementById('b').addEventListener('click', () => (location.href = 'https://example.com/elsewhere'));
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
  // Shows each row it gets and how many times it has got them, which a document loaded again would count from one.
  'rows.html': `<p id="out"></p>
<p id="calls"></p>
<script>
  let calls = 0;
  kb.onData((rows) => {
    calls++;
    document.getElementById('out').textContent = rows.map((row) => \`\${row.name}=\${row.value}\`).join(' ');
    document.getElementById('calls').textContent = \`ครั้งที่ \${calls}\`;
  });
</script>
`,
  'json.html': `<p id="out"></p>
<script>
  kb.onData((value) => (document.getElementById('out').textContent = JSON.stringify(value)));
</script>
`,
  // Throws on data that is not ready, as a widget may on data it cannot draw.
  'checked.html': `<p id="out"></p>
<script>
  kb.onData((state) => {
    if (!state.ok) throw new Error('ข้อมูลยังไม่พร้อม');
    document.getElementById('out').textContent = 'พร้อม';
  });
</script>
`,
  // Shows the theme it gets, and says when a message that is not the app's reaches it too.
  'theme.html': `<p id="theme"></p>
<p id="heard"></p>
<script>
  kb.onTheme((theme) => (document.getElementById('theme').textContent = \`\${theme.mode} \${theme.fontSize}\`));
  addEventListener('message', (event) => {
    if (event.data?.fontSize === 40) document.getElementById('heard').textContent = 'ได้ข้อความปลอม';
  });
</script>
`,
  // Posts what is not its to post: a theme to every frame of the page, a height that is no number, and its own error.
  'noisy.html': `<button id="b" type="button">ส่ง</button>
<script>
  document.getElementById('b').addEventListener('click', () => {
    for (let i = 0; i < parent.frames.length; i++) parent.frames[i].postMessage({ kb: 1, type: 'theme', mode: 'dark', fontSize: 40 }, '*');
    parent.postMessage({ kb: 1, type: 'height', height: 'tall' }, '*');
    parent.postMessage({ kb: 1, type: 'error', message: 'จาก noisy' }, '*');
  });
</script>
`,
  // A bar in the theme's colour, and the same bar for paper.
  'paper.html': `<svg id="chart" viewBox="0 0 100 20"><rect id="bar" width="100" height="20"/></svg>
<script>
  const bar = document.getElementById('bar');
  kb.onTheme(() => bar.setAttribute('fill', getComputedStyle(document.documentElement).getPropertyValue('--bar').trim()));
  kb.onExport(() => document.getElementById('chart').outerHTML);
</script>
`,
  'no-picture.html': `<p>ไม่มีภาพ</p>
<script>
  kb.onExport(() => 42);
</script>
`,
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

const widget = (file: string, height: number, more = '') => `{% widget src="widgets/${file}" height=${height}${more} %}\nคำบรรยายของ ${file}\n{% /widget %}`;

/** Data files, in every note's data/ folder. */
const data: Record<string, string> = {
  'rows.csv': 'name,value\n"ไทย, ลาว",1\nสอง,2\n',
  'value.json': '{"loss": [0, 10], "unit": "%"}\n',
  'broken.csv': 'name,value\nหนึ่ง,1\nสอง,2,000\n',
  'broken.json': '{\n  "loss": [0, 10,]\n}\n',
  'state.json': '{"ok": false}\n',
};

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
    offline: [widget('network.html', 60), widget('leave.html', 60)],
    editing: [widget('edited.html', 60)],
    data: [
      widget('rows.html', 60, ' data="data/rows.csv"'),
      widget('json.html', 60, ' data="data/value.json"'),
      widget('rows.html', 60, ' data="data/broken.csv"'),
      widget('json.html', 60, ' data="data/broken.json"'),
    ],
    themes: [widget('theme.html', 60), widget('noisy.html', 60), widget('paper.html', 60), widget('no-picture.html', 60)],
    recover: [widget('checked.html', 60, ' data="data/state.json"')],
  };
  for (const [slug, uses] of Object.entries(notes)) {
    const note = path.join(root, 'notes/misc', slug);
    await mkdir(path.join(note, 'widgets'), { recursive: true });
    for (const [name, text] of Object.entries(files)) await writeFile(path.join(note, 'widgets', name), text);
    await mkdir(path.join(note, 'data'));
    for (const [name, text] of Object.entries(data)) await writeFile(path.join(note, 'data', name), text);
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

test('a widget can reach no other site, not even by taking its frame there', async ({ page }) => {
  const reached: string[] = [];
  await page.route('https://example.com/**', (route) => {
    reached.push(route.request().url());
    return route.abort();
  });
  await recordViolations(page);
  await openWidgets(page, 'offline');
  const out = page.frameLocator('iframe[title="widget network"]').locator('#out');
  await expect(out).toContainText('page blocked');
  await expect(out).toContainText('picture blocked');
  // The page's own policy keeps its frames on its site, so a message the app posts to any origin stays there too.
  await page.frameLocator('iframe[title="widget leave"]').getByRole('button').click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { cspViolations: string[] }).cspViolations)).toContain('frame-src https://example.com');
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

test('a widget gets the rows of its CSV file or what its JSON file holds, and gets them again when the file changes', async ({ page }) => {
  await openWidgets(page, 'data');
  const [rows, json] = [page.frameLocator('iframe[title="widget rows"]'), page.frameLocator('iframe[title="widget json"]')];
  await expect(rows.locator('#out')).toHaveText('ไทย, ลาว=1 สอง=2');
  await expect(json.locator('#out')).toHaveText('{"loss":[0,10],"unit":"%"}');
  const [brokenCsv, brokenJson] = ['broken.csv', 'broken.json'].map((file) => page.getByRole('alert').filter({ hasText: file }));
  await expect(brokenCsv).toContainText('อ่านข้อมูลของ widget ไม่ได้');
  await expect(brokenCsv).toContainText('The row on line 3 has 3 values, but the header row names 2 columns.');
  await expect(brokenCsv).toContainText('notes/misc/data/data/broken.csv:3');
  // Each browser words JSON.parse's error its own way, and none gives the place of this one.
  await expect(brokenJson).toContainText('Found "]" where JSON expects a value. JSON allows no comma after the last item.');
  await expect(brokenJson).toContainText('notes/misc/data/data/broken.json:2');

  await expect(rows.locator('#calls')).toHaveText('ครั้งที่ 1');
  await writeFile(path.join(root, 'notes/misc/data/data/rows.csv'), 'name,value\nสาม,3\n');
  await expect(rows.locator('#out')).toHaveText('สาม=3');
  // The same document got the new rows: one loaded again would count from one.
  await expect(rows.locator('#calls')).toHaveText('ครั้งที่ 2');
});

test('a widget that failed on its data starts over when the data file changes', async ({ page }) => {
  await openWidgets(page, 'recover');
  const box = page.getByRole('alert');
  await expect(box).toContainText('widget ทำงานผิดพลาด');
  await expect(box).toContainText('ข้อมูลยังไม่พร้อม');
  await writeFile(path.join(root, 'notes/misc/recover/data/state.json'), '{"ok": true}\n');
  await expect(box).toHaveCount(0);
  await expect(page.frameLocator('iframe[title="widget checked"]').locator('#out')).toHaveText('พร้อม');
});

test('a widget takes the page\'s theme and text size, and its text is the size of the note\'s', async ({ page }) => {
  await openWidgets(page, 'themes');
  const frame = page.frameLocator('iframe[title="widget theme"]');
  const document = () => page.frames().find((f) => f.url().includes('/theme.html'))!;
  const look = async () => ({
    page: await page.locator('main.note').evaluate((note) => ({ color: getComputedStyle(note).color, fontSize: getComputedStyle(note).fontSize })),
    widget: await document().evaluate(() => {
      const root = window.document.documentElement;
      return { color: getComputedStyle(window.document.body).color, fontSize: getComputedStyle(root).fontSize, scheme: getComputedStyle(root).colorScheme };
    }),
  });
  const matches = async (scheme: string) => {
    const { page: outside, widget } = await look();
    expect(widget).toEqual({ ...outside, scheme });
  };

  await expect(frame.locator('#theme')).toHaveText('light 18');
  await matches('light');
  await page.getByRole('button', { name: 'เปลี่ยนเป็นโหมดมืด' }).click();
  await expect(frame.locator('#theme')).toHaveText('dark 18');
  // A frame in another colour scheme than the page's would be painted opaque.
  await matches('dark');
  await page.getByRole('button', { name: 'ตั้งค่าการแสดงผล' }).click();
  await page.getByRole('button', { name: 'เพิ่มขนาดตัวอักษร' }).click();
  await expect(frame.locator('#theme')).toHaveText('dark 19.8');
  await matches('dark');
  await page.setViewportSize({ width: 390, height: 2400 });
  await expect(frame.locator('#theme')).toHaveText('dark 18.7');
  await matches('dark');
});

test('a widget takes messages only from its own document in the helper\'s shape, and its document only from the page', async ({ page }) => {
  await openWidgets(page, 'themes');
  await page.evaluate(() => postMessage({ kb: 1, type: 'error', message: 'จากหน้าเว็บ' }, '*'));
  await page.frameLocator('iframe[title="widget noisy"]').getByRole('button').click();

  await expect(page.getByRole('alert')).toHaveCount(1);
  await expect(page.getByRole('alert')).toContainText('จาก noisy');
  await expect(page.getByRole('alert')).toContainText('notes/misc/themes/widgets/noisy.html');
  const theme = page.frameLocator('iframe[title="widget theme"]');
  await expect(theme.locator('#heard')).toHaveText('ได้ข้อความปลอม');
  await expect(theme.locator('#theme')).toHaveText('light 18');
});

test('asked for its picture, a widget draws itself in the light theme for paper, and the reader keeps seeing the page\'s', async ({ page }) => {
  await openWidgets(page, 'themes');
  await page.getByRole('button', { name: 'เปลี่ยนเป็นโหมดมืด' }).click();
  const fill = () => page.frameLocator('iframe[title="widget paper"]').locator('#bar').getAttribute('fill');
  await expect.poll(fill).toBe('#77747E');
  const picture = (title: string) => page.evaluate((title) => new Promise<unknown>((resolve) => {
    const frame = document.querySelector<HTMLIFrameElement>(`iframe[title="${title}"]`)!;
    addEventListener('message', (event) => event.source === frame.contentWindow && event.data?.type === 'export' && resolve(event.data.image));
    frame.contentWindow!.postMessage({ kb: 1, type: 'export' }, '*');
  }), title);

  expect(await picture('widget paper')).toBe('<svg id="chart" viewBox="0 0 100 20"><rect id="bar" width="100" height="20" fill="#948D80"></rect></svg>');
  expect(await fill()).toBe('#77747E');
  expect(await picture('widget no-picture')).toBeNull();
  await expect(page.getByRole('alert')).toContainText('kb.onExport needs a function that returns an <svg> element as text or a PNG data URL.');
});
