import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  build: {
    // Every note page needs the main chunk, which holds React, Markdoc, YAML and the Zod of the components and so
    // passes Vite's default limit of 500 kB; a chunk that grows well past that still warns.
    chunkSizeWarningLimit: 700,
  },
});
