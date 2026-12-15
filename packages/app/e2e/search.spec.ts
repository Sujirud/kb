import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { listUncheckedNotes } from '@kb/core';
import { buildIndex, search, type SearchIndex } from '@kb/core/search';
import { expect, test, type Page } from '@playwright/test';
import { loadRegistry, NodeVault, startServer, type RunningServer } from '../node/index.ts';

// Search in each browser on the sample vault whose README says what each list of queries is for. Node builds the
// index that the browser searches, but each browser breaks Thai words in the query its own way.
const fixture = path.join(import.meta.dirname, '../../../fixtures/search');

interface Query {
  query: string;
  expect: string;
}

let server: RunningServer;
let index: SearchIndex;

test.beforeAll(async () => {
  const vault = new NodeVault(fixture);
  index = buildIndex(await listUncheckedNotes(vault), await loadRegistry(path.join(import.meta.dirname, '../../..')));
  server = await startServer({ vault, port: 0 });
});

test.afterAll(() => server.close());

async function queries(file: string): Promise<Query[]> {
  return JSON.parse(await readFile(path.join(fixture, file), 'utf8'));
}

/** The slugs the home page lists for the query, best first. */
async function found(page: Page, query: string): Promise<string[]> {
  await page.getByRole('searchbox', { name: 'ค้นหาโน้ต' }).fill(query);
  // Results or none, for this query: the status says "loading" without it.
  await expect(page.getByRole('status')).toContainText(`“${query}”`);
  const links = page.locator('.result-list a');
  return (await links.evaluateAll((all) => all.map((a) => (a as HTMLAnchorElement).pathname))).map((p) => p.split('/').at(-2)!);
}

test('a query with dots or dashes finds the same notes in the same order as kb search', async ({ page }) => {
  await page.goto(server.url);
  for (const { query } of await queries('punctuated.json')) {
    expect(await found(page, query), query).toEqual(search(index, query).map((hit) => hit.slug));
  }
});

test('at least 90% of the owner\'s queries find their note in the top 5', async ({ page }) => {
  await page.goto(server.url);
  const list = await queries('owner-queries.json');
  const missed: string[] = [];
  for (const { query, expect: slug } of list) {
    const top = (await found(page, query)).slice(0, 5);
    if (!top.includes(slug)) missed.push(`${query} → ${slug}; top 5: ${top.join(', ')}`);
  }
  expect(missed.length, missed.join('\n')).toBeLessThanOrEqual(Math.floor(list.length / 10));
});
