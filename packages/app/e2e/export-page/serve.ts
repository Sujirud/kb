import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { build } from 'vite';
import { NodeVault, startServer } from '../../node/index.ts';

/** Serves a vault with a page that exports its notes, from the server the app has, so under the same policy. */
export async function serveExports(vault: string): Promise<{ url: string; close(): Promise<void> }> {
  const appDir = await mkdtemp(path.join(tmpdir(), 'kb-export-page-'));
  const app = path.join(import.meta.dirname, '../..');
  await build({
    root: import.meta.dirname,
    configFile: path.join(app, 'vite.config.ts'),
    publicDir: path.join(app, 'public'),
    logLevel: 'error',
    build: { outDir: appDir, emptyOutDir: true },
  });
  const server = await startServer({ vault: new NodeVault(vault), port: 0, appDir });
  return {
    url: server.url,
    async close() {
      await server.close();
      await rm(appDir, { recursive: true });
    },
  };
}

/** The PDF of a note, made in the page. */
export async function exportPdf(page: Page, slug: string, options: Record<string, unknown> = {}): Promise<Buffer> {
  await page.waitForFunction(() => 'exportPdf' in window);
  const base64 = await page.evaluate(
    ([slug, options]) => (window as unknown as { exportPdf(slug: string, options: unknown): Promise<string> }).exportPdf(slug, options),
    [slug, options] as const,
  );
  return Buffer.from(base64, 'base64');
}
