import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const bin = fileURLToPath(new URL('../bin/kb.ts', import.meta.url));
const fixtures = fileURLToPath(new URL('../../../fixtures/check/', import.meta.url));

function kb(vault: string, ...args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(process.execPath, [bin, ...args], { cwd: `${fixtures}${vault}` }, (error, stdout, stderr) => {
      resolve({ code: error ? Number(error.code) : 0, stdout, stderr });
    });
  });
}

describe('kb widgets', () => {
  test('lists each note that shows widgets, with each document once, its size and every library its tags ask for', async () => {
    expect(await kb('files', 'widgets')).toEqual({
      code: 0,
      stdout: [
        'notes/net/charts/index.md  กราฟ',
        '  notes/net/charts/widget/chart.html  no file',
        '  notes/net/charts/widgets/chart.html  100 B  plot, plt',
        '  notes/net/charts/widgets/drawn.html  127 B',
        '  notes/net/charts/widgets/none.html  no file',
        '',
      ].join('\n'),
      stderr: '',
    });
    expect(await kb('valid', 'widgets')).toEqual({ code: 0, stdout: 'No note shows a widget.\n', stderr: '' });
  });
});
