import { describe, expect, test } from 'vitest';
import { normalizeText } from '../src/index.ts';

describe('normalizeText', () => {
  test('removes a leading byte order mark', () => {
    expect(normalizeText('﻿# หัวข้อ\n')).toBe('# หัวข้อ\n');
  });

  test('turns CRLF and lone CR into LF', () => {
    expect(normalizeText('a\r\nb\rc\n')).toBe('a\nb\nc\n');
  });

  test('keeps a byte order mark that is not at the start', () => {
    expect(normalizeText('a﻿b')).toBe('a﻿b');
  });
});
