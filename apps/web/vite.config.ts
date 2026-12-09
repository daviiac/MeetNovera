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
 * O endereço do servidor entra no site na compilação. Na Vercel, sem esse endereço, o site
 * publica do mesmo jeito e as salas avisam que o servidor das aulas ainda não está no ar;
 * o log da publicação explica como ligar. Um endereço inválido ainda para a publicação.
 */
function checkServerUrl(raw: string | undefined) {
  const origin = serverOrigin(raw);
  if (origin) console.log(`Servidor das aulas: ${origin}`);
  else if (process.env.VERCEL) {
    console.warn(
      'Aviso: VITE_SERVER_URL não foi definida. O site vai ao ar, mas as salas só funcionam depois que você ' +
        'criar VITE_SERVER_URL em Settings > Environment Variables (por exemplo https://aulas.seudominio.com.br) e clicar em Redeploy.',
    );
  }
}
