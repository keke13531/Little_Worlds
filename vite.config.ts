import { defineConfig } from 'vite';

export default defineConfig({
  // Relative base ensures assets resolve cleanly on GitHub Pages subpaths (e.g. /Little_Worlds/)
  base: './',
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three')) {
            return 'three-vendor';
          }
          return undefined;
        }
      }
    }
  }
});
