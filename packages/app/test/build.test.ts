import { mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { buildIsStale } from '../node/build.ts';

describe('buildIsStale', () => {
  let root: string;
  const file = async (name: string, secondsAgo: number) => {
    const full = path.join(root, name);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, '');
    const time = new Date(Date.now() - secondsAgo * 1000);
    await utimes(full, time, time);
    // Creating a file touches its folders; set them back so only the file's own time counts.
    const old = new Date(Date.now() - 3600 * 1000);
    for (let dir = path.dirname(full); dir !== root; dir = path.dirname(dir)) await utimes(dir, old, old);
  };

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'kb-build-'));
  });
  afterEach(() => rm(root, { recursive: true, force: true }));

  test('is stale without a build', async () => {
    await file('packages/app/src/app.tsx', 60);
    expect(await buildIsStale(root)).toBe(true);
  });

  test('is stale when a file deep in a source folder changed after the build', async () => {
    await file('packages/app/dist/index.html', 30);
    await file('packages/app/src/app.tsx', 60);
    await file('packages/core/src/deep/er/rules.ts', 10);
    expect(await buildIsStale(root)).toBe(true);
  });

  test('is fresh when every source is older than the build', async () => {
    await file('packages/app/src/app.tsx', 60);
    await file('packages/core/src/note.ts', 60);
    await file('package-lock.json', 60);
    await file('packages/app/dist/index.html', 30);
    expect(await buildIsStale(root)).toBe(false);
  });
});
