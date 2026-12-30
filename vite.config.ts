import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base: './' 让同一份构建产物同时适用于 GitHub Pages 子路径 (/<repo>/) 与 Capacitor 本地 WebView。
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (id.includes('node_modules/echarts') || id.includes('node_modules/zrender')) return 'echarts';
          if (id.includes('node_modules/react')) return 'react';
          return undefined;
        },
      },
    },
  },
});
