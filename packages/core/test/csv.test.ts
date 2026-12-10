import { expect, test } from 'vitest';
import { CsvError, parseCsv } from '../src/index.ts';

test('each row becomes an object keyed by the header row, with every value as text', () => {
  expect(parseCsv('loss,time\n0,50\n10,285\n')).toEqual([
    { loss: '0', time: '50' },
    { loss: '10', time: '285' },
  ]);
});

test('a quoted value may hold commas, quotes and line breaks, and the line numbers after it still count them', () => {
  const text = '﻿name,note\r\n"ไทย, ลาว","ว่า ""สวัสดี"""\r\n"สอง\nบรรทัด",\r\n';
  expect(parseCsv(text)).toEqual([
    { name: 'ไทย, ลาว', note: 'ว่า "สวัสดี"' },
    { name: 'สอง\nบรรทัด', note: '' },
  ]);
  expect(() => parseCsv('a,b\n"1\n2",3\n4\n')).toThrow(expect.objectContaining({ line: 4 }));
});

test('blank lines are skipped, and a file with no rows gives none', () => {
  expect(parseCsv('a,b\n\n1,2\n\n\n')).toEqual([{ a: '1', b: '2' }]);
  expect(parseCsv('a,b\n')).toEqual([]);
  expect(parseCsv('')).toEqual([]);
});

test('a row with another number of values than the header row is an error at its line', () => {
  const error = (() => {
    try {
      parseCsv('loss,time\n0,50\n1,000,285\n');
    } catch (thrown) {
      return thrown;
    }
  })();
  expect(error).toBeInstanceOf(CsvError);
  expect(error).toMatchObject({ line: 3, message: 'The row on line 3 has 3 values, but the header row names 2 columns. Put a value that holds a comma in double quotes.' });
});

test('a header row that names a column twice, or a quote left open, is an error at its line', () => {
  expect(() => parseCsv('a,b,a\n1,2,3\n')).toThrow(expect.objectContaining({ line: 1, message: 'The header row names the column "a" twice.' }));
  expect(() => parseCsv('a,b\n1,"2\n3,4\n')).toThrow(expect.objectContaining({ line: 2, message: 'The quote that opens a value on line 2 is never closed.' }));
  expect(() => parseCsv('a,b\n"1"x,2\n')).toThrow(expect.objectContaining({ line: 2, message: 'Line 2 has text after the quote that closes a value. Write a quote inside a quoted value as "".' }));
});
