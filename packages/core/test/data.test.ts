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

test('a JSON file that JSON.parse rejects is an error where it stops being JSON, saying what JSON expects there', () => {
  const json = (text: string) => () => parseData('data/points.json', text);
  const error = (line: number, col: number, message: string) => expect.objectContaining({ name: 'DataError', line, col, message });
  expect(json('[\n  1,\n  2,\n]\n')).toThrow(error(4, 1, 'Found "]" where JSON expects a value. JSON allows no comma after the last item.'));
  expect(json('{\r\n  "a": 1,\r\n}')).toThrow(error(3, 1, 'Found "}" where JSON expects a property name in double quotes. JSON allows no comma after the last item.'));
  expect(json("{'a': 1}")).toThrow(error(1, 2, 'Found "\'" where JSON expects a property name in double quotes.'));
  expect(json('{"a": 1\n "b": 2}')).toThrow(error(2, 2, 'Found \'"\' where JSON expects "," or "}".'));
  expect(json('{"a" 1}')).toThrow(error(1, 6, 'Found "1" where JSON expects ":".'));
  expect(json('[1, NaN]')).toThrow(error(1, 5, 'Found "NaN" where JSON expects a value.'));
  expect(json('[-x]')).toThrow(error(1, 3, 'Found "x" where JSON expects a digit.'));
  expect(json('[1, 2')).toThrow(error(1, 6, 'Found the end of the file where JSON expects "," or "]".'));
  expect(json('')).toThrow(error(1, 1, 'Found the end of the file where JSON expects a value.'));
  expect(json('{}\n{}')).toThrow(error(2, 1, 'Found "{" where JSON expects the end of the file.'));
});

test('a JSON string with a line break, an unknown escape or no closing quote is an error where the problem is', () => {
  const json = (text: string) => () => parseData('data/points.json', text);
  const error = (line: number, col: number, message: string) => expect.objectContaining({ line, col, message });
  expect(json('["สอง\nบรรทัด"]')).toThrow(error(1, 6, 'A JSON string cannot hold a line break; write it as \\n.'));
  expect(json('["a\tb"]')).toThrow(error(1, 4, 'A JSON string cannot hold a tab or another control character; write a tab as \\t.'));
  expect(json('["C:\\Users"]')).toThrow(error(1, 5, '"\\U" is not an escape in JSON; write a backslash as \\\\.'));
  expect(json('["\\u0e0"]')).toThrow(error(1, 3, '"\\u" in a JSON string takes four hex digits, as in \\u0e01.'));
  expect(json('{"a": "ไทย}')).toThrow(error(1, 7, 'This string never ends: JSON closes a string with a double quote.'));
  expect(parseData('data/points.json', '["\\u0e01\\n\\"", -1.5e+3, true, null]')).toEqual(['ก\n"', -1500, true, null]);
});
