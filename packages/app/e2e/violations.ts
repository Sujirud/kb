import type { Page } from '@playwright/test';

/**
 * Records every Content Security Policy violation in the page and in each of its frames, widget documents
 * included, from before their first script runs; the function returned lists them.
 */
export async function recordViolations(page: Page): Promise<() => Promise<string[]>> {
  await page.addInitScript(() => {
    const seen: string[] = [];
    Object.assign(window, { cspViolations: seen });
    document.addEventListener('securitypolicyviolation', (event) => seen.push(`${event.effectiveDirective} ${event.blockedURI}`));
  });
  return async () => {
    const all = await Promise.all(page.frames().map((frame) => frame.evaluate(() => (window as unknown as { cspViolations?: string[] }).cspViolations ?? [])));
    return all.flat();
  };
}
