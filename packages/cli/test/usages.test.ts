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

describe('kb usages', () => {
  test('lists each use of a component, as a tag or a code fence, by the line it starts on, with the title of its note', async () => {
    expect(await kb('components', 'usages', 'mermaid')).toEqual({ code: 0, stdout: 'notes/tags/good/index.md:26  ใช้องค์ประกอบได้ถูก\n', stderr: '' });
    expect((await kb('components', 'usages', 'steps')).stdout).toBe([
      'notes/tags/attributes/index.md:18  attribute ที่ผิด',
      'notes/tags/content/index.md:6  เนื้อหาที่ไม่ตรงกับองค์ประกอบ',
      'notes/tags/good/index.md:10  ใช้องค์ประกอบได้ถูก',
      'notes/tags/layout/index.md:6  tag ที่ย่อหน้าหรือไม่อยู่บรรทัดของตัวเอง',
      'notes/tags/unknown/index.md:19  tag ที่ไม่รู้จัก',
      '',
    ].join('\n'));
  });

  test('names the component meant by a near name, or the one a child tag goes inside', async () => {
    expect(await kb('components', 'usages', 'calout')).toEqual({
      code: 2,
      stdout: '',
      stderr: 'No component is named "calout". Did you mean "callout"?\n  See: npx --no kb catalog\n',
    });
    expect((await kb('components', 'usages', 'step')).stderr).toBe(
      'No component is named "step". {% step %} goes inside steps; list the uses of that instead.\n  See: npx --no kb catalog\n',
    );
    expect(await kb('components', 'usages')).toEqual({ code: 2, stdout: '', stderr: 'Give one component, as in: npx --no kb usages callout\n' });
  });
});
