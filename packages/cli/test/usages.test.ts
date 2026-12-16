import { describe, expect, test } from 'vitest';
import { fixture, kb } from './run.ts';

describe('kb usages', () => {
  test('lists each use of a component, as a tag or a code fence, by the line it starts on, with the title of its note', async () => {
    expect(await kb(fixture('components'), 'usages', 'mermaid')).toEqual({ code: 0, stdout: 'notes/tags/good/index.md:26  ใช้องค์ประกอบได้ถูก\n', stderr: '' });
    expect((await kb(fixture('components'), 'usages', 'steps')).stdout).toBe([
      'notes/tags/attributes/index.md:18  attribute ที่ผิด',
      'notes/tags/content/index.md:6  เนื้อหาที่ไม่ตรงกับองค์ประกอบ',
      'notes/tags/good/index.md:10  ใช้องค์ประกอบได้ถูก',
      'notes/tags/layout/index.md:6  tag ที่ย่อหน้าหรือไม่อยู่บรรทัดของตัวเอง',
      'notes/tags/unknown/index.md:19  tag ที่ไม่รู้จัก',
      '',
    ].join('\n'));
  });

  test('names the component meant by a near name, or the one a child tag goes inside', async () => {
    expect(await kb(fixture('components'), 'usages', 'infbox')).toEqual({
      code: 2,
      stdout: '',
      stderr: 'Unknown component "infbox". Did you mean "infobox"?\n  See: npx --no kb catalog\n',
    });
    expect((await kb(fixture('components'), 'usages', 'step')).stderr).toBe('"step" is a child tag of steps.\n  See: npx --no kb usages steps\n');
    expect(await kb(fixture('components'), 'usages')).toEqual({ code: 2, stdout: '', stderr: 'Give one component, as in: npx --no kb usages callout\n' });
  });
});
