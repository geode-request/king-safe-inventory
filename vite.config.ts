import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// For GitHub Pages project sites the app lives at /<repo-name>/.
// The workflow sets VITE_BASE_PATH automatically; locally it defaults to "/".
export default defineConfig({
  base: process.env.VITE_BASE_PATH || '/',
  plugins: [react()],
  build: { chunkSizeWarningLimit: 1500 },
});
