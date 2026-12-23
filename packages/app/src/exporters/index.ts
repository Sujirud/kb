import type { Exporter } from './exporter.ts';

export interface Format {
  /** What readers call it. */
  label: string;
  /** The exporter, which loads only when a reader exports. */
  load(): Promise<Exporter>;
}

/** Every file format notes can be exported to, by the ending of its files, in the order the menu lists them. */
export const FORMATS: Readonly<Record<string, Format>> = {
  pdf: { label: 'PDF', load: async () => (await import('./pdf/index.ts')).pdf },
};
