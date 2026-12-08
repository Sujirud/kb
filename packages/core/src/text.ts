/** Text inside core is always LF without a byte order mark, whatever the file on disk uses. */
export function normalizeText(text: string): string {
  return text.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
}
