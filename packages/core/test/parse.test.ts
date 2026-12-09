import { describe, expect, test } from 'vitest';
import { parse, type KbNode } from '../src/index.ts';

const note = (body: string) => parse('notes/net/tcp/index.md', `---\ntitle: T\nsummary: S\n---\n${body}`);
const find = (node: KbNode, type: string): KbNode | undefined =>
  node.type === type ? node : node.children.map((c) => find(c, type)).find(Boolean);

describe('parse', () => {
  test('takes the slug from the folder name', () => {
    expect(note('').slug).toBe('tcp');
  });

  test('keeps code fences as raw text, even when they contain tags', () => {
    const fence = find(note('```jinja\n{% for x in xs %}[[x]]{% endfor %}\n```\n').body, 'fence');
    expect(fence?.attributes).toEqual({ content: '{% for x in xs %}[[x]]{% endfor %}\n', language: 'jinja' });
    expect(fence?.children).toEqual([]);
  });

  test('gives tags their name, attributes and the file lines from opening to closing tag', () => {
    const tag = find(note('\n{% callout\n  type="note" %}\nข้อความ\n{% /callout %}\n').body, 'tag');
    expect(tag).toMatchObject({ name: 'callout', attributes: { type: 'note' }, loc: { start: 6, end: 9 } });
  });

  test('puts inline content directly under its block', () => {
    const paragraph = find(note('ข้อความ **หนา**\n').body, 'paragraph');
    expect(paragraph?.children.map((c) => c.type)).toEqual(['text', 'strong']);
  });

  test('turns Markdoc variables into plain data', () => {
    const body = note('ค่า {% $user.name %}\n\n{% callout title=$t %}\nx\n{% /callout %}\n').body;
    expect(find(body, 'variable')?.attributes).toEqual({ value: { variable: 'user.name' } });
    expect(find(body, 'tag')?.attributes).toEqual({ title: { variable: 't' } });
  });

  test('gives every heading an id made from its text, numbered when the text repeats', () => {
    const { headings } = note('## ทำไมต้อง `SYN` ก่อน?\n\n### ทำไมต้อง SYN ก่อน\n\n## สรุป {% #summary %}\n\n## ทำไมต้อง SYN ก่อน!\n\n## ???\n');
    expect(headings).toEqual([
      { level: 2, id: 'ทำไมต้อง-syn-ก่อน', text: 'ทำไมต้อง SYN ก่อน?' },
      { level: 3, id: 'ทำไมต้อง-syn-ก่อน-1', text: 'ทำไมต้อง SYN ก่อน' },
      { level: 2, id: 'summary', text: 'สรุป' },
      { level: 2, id: 'ทำไมต้อง-syn-ก่อน-2', text: 'ทำไมต้อง SYN ก่อน!' },
      { level: 2, id: 'heading', text: '???' },
    ]);
    expect(find(note('## ทำไมต้อง SYN\n').body, 'heading')?.attributes.id).toBe('ทำไมต้อง-syn');
  });
});
