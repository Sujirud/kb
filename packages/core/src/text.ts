/** What core reads: LF without a byte order mark, whatever the file uses, so every reader gets the same lines and columns. */
export function normalizeText(text: string): string {
  return text.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
}
