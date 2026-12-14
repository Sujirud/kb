/** A data file that cannot be read, with the line and column of the problem from 1. */
export class DataError extends Error {
  readonly line: number;
  readonly col: number;

  constructor(message: string, line: number, col = 1) {
    super(message);
    this.name = 'DataError';
    this.line = line;
    this.col = col;
  }
}

/**
 * A data file that a component reads, such as a widget's, as the component gets it: a CSV file (named .csv) as the
 * rows `parseCsv` reads, and any other as `JSON.parse` reads it. A byte order mark is skipped, as a browser's fetch
 * skips it, so the app and kb check read a file alike.
 */
export function parseData(path: string, text: string): unknown {
  const body = text.startsWith('\uFEFF') ? text.slice(1) : text;
  if (path.endsWith('.csv')) return parseCsv(body);
  try {
    return JSON.parse(body);
  } catch (error) {
    // Browsers and Node word this error each their own way, and give no place for the commonest mistakes, such as
    // a comma after the last item, so core finds the place and says what it found there in the same words everywhere.
    // readJson follows the grammar JSON.parse does, so it throws, and the error of JSON.parse is only a fallback.
    readJson(body);
    throw error;
  }
}

/**
 * The rows of a CSV file as objects keyed by its header row, read as RFC 4180 writes them: values apart by commas,
 * rows by line breaks, and a value in double quotes may hold commas, line breaks, and quotes written as "". Every
 * value stays text, since only what reads the rows knows which columns are numbers. Blank lines are skipped, and a
 * row of another length than the header row is an error, since it is most often a number written with a comma.
 */
function parseCsv(text: string): Record<string, string>[] {
  const [header, ...rows] = records(text);
  if (header === undefined) return [];
  const names = new Set<string>();
  for (const name of header.values) {
    if (names.has(name)) throw new DataError(`The header row names the column "${name}" twice.`, header.line);
    names.add(name);
  }
  const width = header.values.length;
  return rows.map(({ line, values }) => {
    if (values.length !== width) {
      throw new DataError(
        `The row on line ${line} has ${count(values.length, 'value')}, but the header row names ${count(width, 'column')}. Put a value that holds a comma in double quotes.`,
        line,
      );
    }
    return Object.fromEntries(header.values.map((name, i) => [name, values[i]]));
  });
}

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

const isBreak = (char: string | undefined) => char === '\n' || char === '\r';

/** The rows of the text with the line each starts on, blank lines left out. */
function records(text: string): { line: number; values: string[] }[] {
  const found: { line: number; values: string[] }[] = [];
  let line = 1;
  let at = 0;
  while (at < text.length) {
    const start = line;
    const values: string[] = [];
    let quoted = false;
    for (;;) {
      let value = '';
      if (text[at] === '"') {
        quoted = true;
        const opened = line;
        for (at++; ; at++) {
          if (at === text.length) throw new DataError(`The quote that opens a value on line ${opened} is never closed.`, opened);
          const char = text[at];
          if (char === '"' && text[at + 1] === '"') {
            value += '"';
            at++;
          } else if (char === '"') {
            at++;
            break;
          } else {
            // A CR LF inside the value is one line break.
            if (char === '\n' || (char === '\r' && text[at + 1] !== '\n')) line++;
            value += char;
          }
        }
        if (at < text.length && text[at] !== ',' && !isBreak(text[at])) {
          throw new DataError(`Line ${line} has text after the quote that closes a value. Write a quote inside a quoted value as "".`, line);
        }
      } else {
        const end = at;
        while (at < text.length && text[at] !== ',' && !isBreak(text[at])) at++;
        value = text.slice(end, at);
      }
      values.push(value);
      if (text[at] !== ',') break;
      at++;
    }
    if (text[at] === '\r') at++;
    if (text[at] === '\n') at++;
    line++;
    if (quoted || values.length > 1 || values[0] !== '') found.push({ line: start, values });
  }
  return found;
}

/**
 * Reads the text by the grammar of JSON (RFC 8259), which JSON.parse follows, and throws a DataError at the first
 * character where the text stops being JSON, saying what it found and what JSON expects there.
 */
function readJson(text: string): void {
  let at = 0;
  const stop = (message: string, where = at): never => {
    let line = 1;
    let start = 0;
    for (let i = 0; i < where; i++) {
      // A CR LF is one line break, as in a CSV file.
      if (text[i] === '\n' || (text[i] === '\r' && text[i + 1] !== '\n')) {
        line++;
        start = i + 1;
      }
    }
    throw new DataError(message, line, where - start + 1);
  };
  const expected = (what: string, afterComma = false): never => {
    const closes = text[at] === ']' || text[at] === '}';
    return stop(`Found ${shown(text, at)} where JSON expects ${what}.${afterComma && closes ? ' JSON allows no comma after the last item.' : ''}`);
  };
  const space = () => {
    while (at < text.length && ' \t\n\r'.includes(text[at])) at++;
  };
  const digits = () => {
    if (!isDigit(text[at])) expected('a digit');
    while (isDigit(text[at])) at++;
  };

  const string = () => {
    const open = at;
    for (at++; at < text.length; at++) {
      const char = text[at];
      if (char === '"') {
        at++;
        return;
      }
      if (char === '\\') {
        const escape = text[at + 1];
        if (escape === 'u' && !/^[0-9a-fA-F]{4}$/.test(text.slice(at + 2, at + 6))) stop('"\\u" in a JSON string takes four hex digits, as in \\u0e01.');
        else if (escape !== undefined && !'"\\/bfnrtu'.includes(escape)) stop(`"\\${escape}" is not an escape in JSON; write a backslash as \\\\.`);
        at += escape === 'u' ? 5 : 1;
      } else if (char < ' ') {
        stop(isBreak(char) ? 'A JSON string cannot hold a line break; write it as \\n.' : 'A JSON string cannot hold a tab or another control character; write a tab as \\t.');
      }
    }
    stop('This string never ends: JSON closes a string with a double quote.', open);
  };

  const value = (afterComma: boolean): void => {
    space();
    const char = text[at];
    if (char === '{' || char === '[') return items(char === '{' ? '}' : ']');
    if (char === '"') return string();
    if (char === '-' || isDigit(char)) {
      if (char === '-') at++;
      if (text[at] === '0') at++;
      else digits();
      if (text[at] === '.') {
        at++;
        digits();
      }
      if (text[at] === 'e' || text[at] === 'E') {
        at++;
        if (text[at] === '+' || text[at] === '-') at++;
        digits();
      }
      return;
    }
    const word = ['true', 'false', 'null'].find((w) => text.startsWith(w, at));
    if (word === undefined) expected('a value', afterComma);
    at += word!.length;
  };

  /** An object or an array, from its opening bracket to the one that closes it. */
  const items = (close: '}' | ']') => {
    at++;
    space();
    if (text[at] === close) {
      at++;
      return;
    }
    for (let afterComma = false; ; afterComma = true) {
      if (close === '}') {
        space();
        if (text[at] !== '"') expected('a property name in double quotes', afterComma);
        string();
        space();
        if (text[at] !== ':') expected('":"');
        at++;
        value(false);
      } else {
        value(afterComma);
      }
      space();
      if (text[at] === close) {
        at++;
        return;
      }
      if (text[at] !== ',') expected(`"," or "${close}"`);
      at++;
    }
  };

  value(false);
  space();
  if (at < text.length) expected('the end of the file');
}

const isDigit = (char: string | undefined) => char !== undefined && char >= '0' && char <= '9';

/** What a message says was found at a place in the text: a word, a character, or the end of the file. */
function shown(text: string, at: number): string {
  if (at >= text.length) return 'the end of the file';
  const word = /[A-Za-z_$][\w$]*/y;
  word.lastIndex = at;
  const found = word.exec(text)?.[0] ?? String.fromCodePoint(text.codePointAt(at)!);
  return found === '"' ? `'"'` : `"${found}"`;
}
