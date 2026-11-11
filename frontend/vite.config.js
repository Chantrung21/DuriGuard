import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Source files use the .js extension (as in the project tree) but contain JSX,
// so tell esbuild to parse every .js file under src/ as JSX.
export default defineConfig({
  plugins: [react({ include: /\.(js|jsx)$/ })],
  esbuild: { loader: 'jsx', include: /src\/.*\.jsx?$/, exclude: [] },
  optimizeDeps: { esbuildOptions: { loader: { '.js': 'jsx' } } },
  server: {
    port: 5173,
    // /api/* -> FastAPI on :8000 (avoids CORS in dev)
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api/, ''),
      },
    },
  },
});
