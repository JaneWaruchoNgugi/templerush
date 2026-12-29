import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const page = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  plugins: [react()],
  build: {
    // Temple Rush at /, Flamingo Flight at /flamingo-flight/
    rollupOptions: { input: { main: page('./index.html'), flamingo: page('./flamingo-flight/index.html') } },
  },
});
