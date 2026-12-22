import { linkIndex } from '@kb/core';
import '../../src/styles.css';
import { assemble, publicUrl } from '../../src/export.ts';
import { pdf } from '../../src/exporters/pdf/index.ts';
import { loadNote, loadNoteList } from '../../src/vault.ts';

/** Exports a note with the app's own code, as a PDF in base64, dated the day the tests expect. */
async function exportPdf(slug: string, options: unknown): Promise<string> {
  const list = await loadNoteList();
  const note = await loadNote(list.find((n) => n.slug === slug)!.path, 0);
  const { doc, files } = await assemble(note, linkIndex(list));
  const blob = await pdf.render(doc, pdf.options.parse(options), { files, noteUrl: publicUrl, date: new Date(2026, 11, 8) });
  const reader = new FileReader();
  return new Promise((resolve) => {
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.readAsDataURL(blob);
  });
}

Object.assign(window, { exportPdf });
