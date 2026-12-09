import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [tailwindcss()],
  build: {
    // Never ship source maps (or source-level disclosures) to production.
    sourcemap: false,
  },
});
