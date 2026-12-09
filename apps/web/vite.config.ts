import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { serverOrigin } from './src/lib/server-origin';

const API = process.env.NOVERA_API ?? `http://127.0.0.1:${process.env.API_PORT ?? 4000}`;

export default defineConfig(({ command, mode }) => {
  if (command === 'build') checkServerUrl(loadEnv(mode, process.cwd(), 'VITE_').VITE_SERVER_URL);
  return {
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
  };
});

/**
 * O endereço do servidor entra no site na compilação. Na Vercel o site fica longe do servidor
 * das aulas: sem esse endereço, a publicação para e o log explica o que falta.
 */
function checkServerUrl(raw: string | undefined) {
  const origin = serverOrigin(raw);
  if (origin) console.log(`Servidor das aulas: ${origin}`);
  else if (process.env.VERCEL) {
    throw new Error(
      'Falta a variável VITE_SERVER_URL. Na Vercel, abra o projeto > Settings > Environment Variables, ' +
        'crie VITE_SERVER_URL com o endereço do servidor das aulas (por exemplo https://aulas.seudominio.com.br) e publique de novo.',
    );
  }
}
