/** Where a command writes: process.stdout and process.stderr, or a buffer in tests. */
export interface Output {
  write(text: string): unknown;
}
