import { defineConfig, type Plugin } from 'vite';
import tailwindcss from '@tailwindcss/vite';

function createBuildId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function emitVersionJson(buildId: string): Plugin {
  return {
    name: 'emit-version-json',
    apply: 'build',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({ buildId }),
      });
    },
  };
}

export default defineConfig(() => {
  const buildId = createBuildId();

  return {
    plugins: [tailwindcss(), emitVersionJson(buildId)],
    define: {
      __APP_BUILD_ID__: JSON.stringify(buildId),
    },
    build: {
      // Never ship source maps (or source-level disclosures) to production.
      sourcemap: false,
    },
  };
});
