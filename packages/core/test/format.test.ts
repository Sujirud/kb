import { describe, expect, test } from 'vitest';
import { createRegistry, defineComponent, editTagAttributes, format, parse, z, type KbNode, type VaultModel } from '../src/index.ts';

const view = async () => ({ default: null });
const callout = defineComponent({
  name: 'callout',
  category: 'text',
  summary: 'A box.',
  attributes: z.object({ type: z.enum(['note', 'tip', 'warning']).default('note'), title: z.string().optional() }),
  toDocument: () => [],
  render: view,
});
const steps = defineComponent({
  name: 'steps',
  category: 'structure',
  summary: 'Steps.',
  attributes: z.object({}),
  childTags: { step: z.object({ title: z.string(), minutes: z.int().optional() }) },
  toDocument: () => [],
  render: view,
});
const registry = createRegistry({ callout, steps });
const model: VaultModel = { files: [], libraries: [], notes: [], registry };
const lines = (...all: string[]) => `${all.join('\n')}\n`;
const front = ['---', 'title: T', 'summary: S', '---'];
const issuesOf = (text: string) => parse('notes/t/index.md', text, registry).issues;

describe('format', () => {
  test('makes the text LF without a byte order mark', () => {
    expect(format('﻿---\r\ntitle: T\r\nsummary: S\r\n---\r\nข้อความ\r\n', model)).toBe(lines(...front, 'ข้อความ'));
  });

  test('fixes indentation, blank lines around top-level tags and attribute order, and nothing else', () => {
    const before = lines(
      ...front,
      '{% callout title="หัวข้อ" type="tip" %}',
      'ข้อความ',
      '{% /callout %}',
      'ย่อหน้าธรรมดา',
      '{% steps %}',
      '  {% step minutes=5 title="ขั้นแรก" %}',
      '    ทำสิ่งนี้',
      '    ต่อบรรทัด',
      '',
      '    - ข้อ',
      '      - ข้อย่อย',
      '',
      '    ```bash',
      '    echo hi',
      '      indented',
      '    ```',
      '',
      '  {% callout',
      '       title="หลายบรรทัด" %}',
      '    ใน step',
      '  {% /callout %}',
      '  {% /step %}',
      '{% /steps %}',
      '',
      '   ย่อหน้าระดับบนสุดที่ไม่ได้อยู่ใน tag',
      '',
      '- รายการ',
      '',
      '    {% callout %}',
      '    ย่อหน้าเกินข้อความของรายการ',
      '    {% /callout %}',
      '',
      '- {% callout %}',
      '  ต่อจากเครื่องหมายของรายการ',
      '  {% /callout %}',
      '',
      '> {% callout %}',
      '>   ใน blockquote',
      '> {% /callout %}',
      '',
      '{% callout %}',
      '  - ข้อ',
      '',
      '    {% callout %}',
      '    ในรายการที่ย่อหน้าไว้',
      '    {% /callout %}',
      '',
      '    > {% callout %}',
      '    >   ใน quote ในรายการ',
      '    > {% /callout %}',
      '{% /callout %}',
      '',
      '{% callout',
      '   title="หลายบรรทัด"',
      '   type="warning" %}',
      'เนื้อหา',
      '{% /callout %}',
    );
    const after = lines(
      ...front,
      '',
      '{% callout type="tip" title="หัวข้อ" %}',
      'ข้อความ',
      '{% /callout %}',
      '',
      'ย่อหน้าธรรมดา',
      '',
      '{% steps %}',
      '{% step title="ขั้นแรก" minutes=5 %}',
      'ทำสิ่งนี้',
      'ต่อบรรทัด',
      '',
      '- ข้อ',
      '  - ข้อย่อย',
      '',
      '```bash',
      'echo hi',
      '  indented',
      '```',
      '',
      '{% callout',
      '     title="หลายบรรทัด" %}',
      'ใน step',
      '{% /callout %}',
      '{% /step %}',
      '{% /steps %}',
      '',
      '   ย่อหน้าระดับบนสุดที่ไม่ได้อยู่ใน tag',
      '',
      '- รายการ',
      '',
      '  {% callout %}',
      '  ย่อหน้าเกินข้อความของรายการ',
      '  {% /callout %}',
      '',
      '- {% callout %}',
      '  ต่อจากเครื่องหมายของรายการ',
      '  {% /callout %}',
      '',
      '> {% callout %}',
      '> ใน blockquote',
      '> {% /callout %}',
      '',
      '{% callout %}',
      '- ข้อ',
      '',
      '  {% callout %}',
      '  ในรายการที่ย่อหน้าไว้',
      '  {% /callout %}',
      '',
      '  > {% callout %}',
      '  > ใน quote ในรายการ',
      '  > {% /callout %}',
      '{% /callout %}',
      '',
      '{% callout',
      '   type="warning"',
      '   title="หลายบรรทัด" %}',
      'เนื้อหา',
      '{% /callout %}',
    );
    expect(issuesOf(before).map((i) => i.rule)).toContain('tag/indented');
    expect(format(before, model)).toBe(after);
    expect(format(after, model)).toBe(after);
    expect(issuesOf(after)).toEqual([]);
  });

  test('leaves a tag Markdoc cannot pair, and its content, as they are', () => {
    const unpaired = lines(...front, '{% callout %}', '  ข้อความ');
    expect(format(unpaired.replaceAll('\n', '\r\n'), model)).toBe(unpaired);
    const shared = lines(...front, '{% callout %} ข้อความ', '', '  ต่อ', '', '{% /callout %}');
    expect(format(shared, model)).toBe(shared);
  });

  test('a tag on its own line indented 4 spaces after text, which Markdown reads into that paragraph, is reported as indented and fixed in one run', () => {
    const top = lines(...front, '', 'ย่อหน้า', '', '    {% callout type="tip" %}', '    ข้อความ', '    {% /callout %}');
    expect(issuesOf(top).map(({ rule, line, col }) => [rule, line, col])).toEqual([['tag/indented', 10, 5]]);
    const fixed = lines(...front, '', 'ย่อหน้า', '', '{% callout type="tip" %}', 'ข้อความ', '{% /callout %}');
    expect(format(top, model)).toBe(fixed);
    expect(issuesOf(fixed)).toEqual([]);

    const nested = lines(...front, '', '{% callout type="tip" %}', 'นอก', '', '    {% callout %}', '    ใน', '    {% /callout %}', '{% /callout %}');
    expect(issuesOf(nested).map(({ rule, line }) => [rule, line])).toEqual([['tag/indented', 9], ['tag/indented', 10]]);
    const once = format(nested, model);
    expect(once).toBe(lines(...front, '', '{% callout type="tip" %}', 'นอก', '', '{% callout %}', 'ใน', '{% /callout %}', '{% /callout %}'));
    expect(format(once, model)).toBe(once);
  });

  test('rewrites no opening tag whose attributes are in order or cannot be written back', () => {
    const unknown = lines(...front, '', '{% callout title="x" tpye="tip" %}', 'ข้อความ', '{% /callout %}');
    expect(format(unknown, model)).toBe(unknown);
    const variable = lines(...front, '', '{% callout title=$x type="tip" %}', 'ข้อความ', '{% /callout %}');
    expect(format(variable, model)).toBe(variable);
    const inOrder = lines(...front, '', '{% callout  type="tip"   title="x" %}', 'ข้อความ', '{% /callout %}');
    expect(format(inOrder, model)).toBe(inOrder);
  });
});

describe('editTagAttributes', () => {
  const tag = (text: string): KbNode | undefined => {
    const find = (node: KbNode): KbNode | undefined =>
      node.type === 'tag' ? node : node.children.map(find).find((n) => n !== undefined);
    return find(parse('notes/t/index.md', text, registry).body);
  };

  test('rewrites only the opening tag, in Markdoc syntax that reads back as the same values', () => {
    const text = lines(...front, '', '- item', '', '  {% callout title="x" %}', '  ข้อความ', '  {% /callout %}');
    const attributes = {
      type: 'tip',
      title: 'say "hi" \\ there\nnext',
      count: -1.5,
      flags: [1, 'x', true, null],
      map: { b: 1, 'c d': false },
      ref: { variable: 'page.title' },
      gone: undefined,
    };
    const edited = editTagAttributes(text, tag(text)!.open!, attributes, ['type', 'title']);
    expect(edited.split('\n')[7]).toBe(
      '  {% callout type="tip" title="say \\"hi\\" \\\\ there\\nnext" count=-1.5 flags=[1, "x", true, null] map={b: 1, "c d": false} ref=$page.title %}',
    );
    expect(edited.split('\n').toSpliced(7, 1)).toEqual(text.split('\n').toSpliced(7, 1));
    const { gone: _, ...written } = attributes;
    expect(tag(edited)?.attributes).toEqual(written);
  });

  test('keeps an opening tag on several lines on several lines, and a self-closing tag self-closing', () => {
    const text = lines(...front, '', '{% callout', '    title="x"', '    type="tip" /%}', 'after');
    expect(editTagAttributes(text, tag(text)!.open!, { title: 'y', type: 'tip' }, ['type', 'title'])).toBe(
      lines(...front, '', '{% callout', '    type="tip"', '    title="y" /%}', 'after'),
    );
    expect(editTagAttributes(text, tag(text)!.open!, {}, [])).toBe(lines(...front, '', '{% callout /%}', 'after'));
  });
});
