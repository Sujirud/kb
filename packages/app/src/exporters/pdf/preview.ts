import { getDocument, GlobalWorkerOptions, PDFWorker } from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import type { Preview } from '../exporter.ts';

GlobalWorkerOptions.workerSrc = workerUrl;
const worker = new PDFWorker();

/** The pages of the PDF itself, as pdf.js draws them, so what the reader sees is what they download. */
export async function preview(file: Blob): Promise<Preview> {
  const task = getDocument({ data: new Uint8Array(await file.arrayBuffer()), worker });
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
