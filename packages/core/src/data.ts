/** A data file that cannot be read, with the line of the problem from 1. */
export class DataError extends Error {
  readonly line: number;

  constructor(message: string, line: number) {
    super(message);
    this.name = 'DataError';
    this.line = line;
  }
}

/**
 * A data file that a component reads, such as a widget's, as the component gets it: a CSV file (named .csv) as the
 * rows `parseCsv` reads, and any other as `JSON.parse` reads it. A byte order mark is skipped, as a browser's fetch
 * skips it, so the app and kb check read a file alike.
 */
export function parseData(path: string, text: string): unknown {
  const body = text.startsWith('\uFEFF') ? text.slice(1) : text;
  return path.endsWith('.csv') ? parseCsv(body) : JSON.parse(body);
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
