import { getDocument, PDFWorker } from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import type { Preview } from '../exporter.ts';

let reader: PDFWorker | undefined;

/** Starts the worker in which pdf.js reads PDFs, once. */
export async function loadReader(): Promise<void> {
  reader ??= await start();
}

/** pdf.js can start its worker by itself too, but never again once the worker could not be loaded. */
async function start(): Promise<PDFWorker> {
  const port = new Worker(workerUrl, { type: 'module' });
  await new Promise((resolve, reject) => {
    // The worker says that it is ready.
    port.addEventListener('message', resolve, { once: true });
    port.addEventListener('error', () => reject(new Error(`${workerUrl} did not load.`)), { once: true });
  });
  return PDFWorker.create({ port });
}

/** The pages of the PDF itself, as pdf.js draws them, so what the reader sees is what they download. */
export async function preview(file: Blob): Promise<Preview> {
  const task = getDocument({ data: new Uint8Array(await file.arrayBuffer()), worker: reader });
  const pdf = await task.promise;
  const pages = await Promise.all(Array.from({ length: pdf.numPages }, (_, i) => pdf.getPage(i + 1)));
  return {
    pages: pages.map((page) => {
      const { width, height } = page.getViewport({ scale: 1 });
      return {
        width,
        height,
        async draw(pixels) {
          const viewport = page.getViewport({ scale: pixels / width });
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(viewport.width);
          canvas.height = Math.round(viewport.height);
          await page.render({ canvas, viewport }).promise;
          return canvas;
        },
      };
    }),
    close: () => void task.destroy(),
  };
}
