/**
 * The browsers on an iPhone or iPad that save a download, by what they call themselves: Safari, Chrome, Firefox and Edge.
 * A browser inside another app, such as the Google app or LINE, drops a download, and nothing tells the page.
 */
const SAVES_DOWNLOADS = /Version\/|CriOS|FxiOS|EdgiOS/;

/** Gives the reader the file under that name: as a download, or through the share sheet, which can save it too, where downloads are dropped. */
export function saveFile(blob: Blob, name: string): void {
  const file = new File([blob], name, { type: blob.type });
  const dropsDownloads = /iPhone|iPad|iPod/.test(navigator.userAgent) && !SAVES_DOWNLOADS.test(navigator.userAgent);
  if (!dropsDownloads || !navigator.canShare?.({ files: [file] })) return download(blob, name);
  navigator.share({ files: [file] }).catch((error: unknown) => {
    // A reader who closes the sheet has changed their mind.
    if (!(error instanceof DOMException && error.name === 'AbortError')) download(blob, name);
  });
}

function download(blob: Blob, name: string): void {
  const link = document.createElement('a');
  // As bytes of no known type, which Safari on iPhone saves under this name; a PDF it would open in place of the page.
  link.href = URL.createObjectURL(new Blob([blob], { type: 'application/octet-stream' }));
  link.download = name;
  link.click();
  // Safari reads the file only after the click is done.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
