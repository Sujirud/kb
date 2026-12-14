import { expect, test } from 'vitest';
import { DataError, parseData } from '../src/index.ts';

const csv = (text: string) => parseData('data/rows.csv', text);

test('each row becomes an object keyed by the header row, with every value as text', () => {
  expect(csv('loss,time\n0,50\n10,285\n')).toEqual([
    { loss: '0', time: '50' },
    { loss: '10', time: '285' },
  ]);
});

test('a quoted value may hold commas, quotes and line breaks, and the line numbers after it still count them', () => {
  const text = '﻿name,note\r\n"ไทย, ลาว","ว่า ""สวัสดี"""\r\n"สอง\nบรรทัด",\r\n';
  expect(csv(text)).toEqual([
    { name: 'ไทย, ลาว', note: 'ว่า "สวัสดี"' },
    { name: 'สอง\nบรรทัด', note: '' },
  ]);
  expect(() => csv('a,b\n"1\n2",3\n4\n')).toThrow(expect.objectContaining({ line: 4 }));
});

test('blank lines are skipped, and a file with no rows gives none', () => {
  expect(csv('a,b\n\n1,2\n\n\n')).toEqual([{ a: '1', b: '2' }]);
  expect(csv('a,b\n')).toEqual([]);
  expect(csv('')).toEqual([]);
});

test('a row with another number of values than the header row is an error at its line', () => {
  const error = (() => {
    try {
      csv('loss,time\n0,50\n1,000,285\n');
    } catch (thrown) {
      return thrown;
    }
  })();
  expect(error).toBeInstanceOf(DataError);
  expect(error).toMatchObject({ line: 3, message: 'The row on line 3 has 3 values, but the header row names 2 columns. Put a value that holds a comma in double quotes.' });
});

test('a header row that names a column twice, or a quote left open, is an error at its line', () => {
  expect(() => csv('a,b,a\n1,2,3\n')).toThrow(expect.objectContaining({ line: 1, message: 'The header row names the column "a" twice.' }));
  expect(() => csv('a,b\n1,"2\n3,4\n')).toThrow(expect.objectContaining({ line: 2, message: 'The quote that opens a value on line 2 is never closed.' }));
  expect(() => csv('a,b\n"1"x,2\n')).toThrow(expect.objectContaining({ line: 2, message: 'Line 2 has text after the quote that closes a value. Write a quote inside a quoted value as "".' }));
});

test('a JSON file is what JSON.parse reads, and a byte order mark before either kind is skipped', () => {
  expect(parseData('data/points.json', '\uFEFF[{"x": 1}]')).toEqual([{ x: 1 }]);
  expect(csv('\uFEFFa\n1\n')).toEqual([{ a: '1' }]);
});
