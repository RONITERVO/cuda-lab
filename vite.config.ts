import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Relative base ensures seamless deployment on GitHub Pages subpaths (/repo-name/) and local preview
  base: './',
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            return 'vendor';
          }
          if (id.includes('/src/sim/') || id.includes('/src/backend/')) {
            return 'gpu-sim';
          }
          if (id.includes('/src/copilot/')) {
            return 'copilot';
          }
          const modMatch = id.match(/\/src\/labs\/(m[1-9])\//);
          if (modMatch) {
            return `labs-${modMatch[1]}`;
          }
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
