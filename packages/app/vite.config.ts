import { readFileSync, statSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

// Every page loads the entry chunk, which holds React, Markdoc, YAML and the Zod of the components and so passes
// Vite's default limit of 500 kB; it warns when it grows well past that.
const ENTRY_LIMIT_KB = 700;

function entrySize(): Plugin {
  return {
    name: 'kb-entry-size',
    apply: 'build',
    generateBundle(_, bundle) {
      for (const chunk of Object.values(bundle)) {
        const kb = chunk.type === 'chunk' && chunk.isEntry ? chunk.code.length / 1000 : 0;
        if (kb > ENTRY_LIMIT_KB) this.warn(`${chunk.fileName} is ${Math.round(kb)} kB, and every page loads it: keep it under ${ENTRY_LIMIT_KB} kB.`);
      }
    },
  };
}

/** Makes `?size` after a file its size in bytes, so that a download can say how much of the file is still to come. */
function fileSize(): Plugin {
  const SUFFIX = '?size';
  const PREFIX = '\0size:';
  return {
    name: 'kb-file-size',
    enforce: 'pre',
    async resolveId(source, importer) {
      if (!source.endsWith(SUFFIX)) return null;
      const file = await this.resolve(source.slice(0, -SUFFIX.length), importer, { skipSelf: true });
      return file && PREFIX + file.id;
    },
    load(id) {
      return id.startsWith(PREFIX) ? `export default ${statSync(id.slice(PREFIX.length)).size};` : null;
    },
  };
}

/** The address of the public website, which the app writes into exported documents wherever it runs. */
const { homepage } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { homepage: string };

export default defineConfig({
  plugins: [react(), entrySize(), fileSize()],
  define: { 'import.meta.env.SITE_URL': JSON.stringify(homepage) },
  build: {
    // Chunks that load only when a note needs them may be larger: Mermaid's load only for a note with a diagram,
    // and its ELK layout, about 1.5 MB, only for a diagram that asks for that layout.
    chunkSizeWarningLimit: 1600,
  },
});
