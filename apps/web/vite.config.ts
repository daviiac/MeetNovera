import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const API = process.env.NOVERA_API ?? `http://127.0.0.1:${process.env.API_PORT ?? 4000}`;

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': API,
      '/socket.io': { target: API, ws: true },
    },
  },
  css: {
    modules: { localsConvention: 'camelCaseOnly' },
  },
});
