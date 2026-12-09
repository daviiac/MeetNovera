import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { serverOrigin } from './src/lib/server-origin';
import { supabaseSettings } from './src/lib/supabase-config';

const API = process.env.NOVERA_API ?? `http://127.0.0.1:${process.env.API_PORT ?? 4000}`;

/**
 * Variáveis que entram no site (ficam visíveis no navegador). Além das VITE_, só as da
 * Supabase com os nomes do painel dela (NEXT_PUBLIC_SUPABASE_*): endereço e chave publicável.
 */
const ENV_PREFIXES = ['VITE_', 'NEXT_PUBLIC_SUPABASE_'];

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), ENV_PREFIXES);
  if (command === 'build') checkServerUrl(env.VITE_SERVER_URL);
  checkSupabase(env);
  return {
    envPrefix: ENV_PREFIXES,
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
      'Aviso: VITE_SERVER_URL não foi definida. O site vai ao ar e cria salas pela Supabase, mas a aula ao vivo só ' +
        'funciona depois que você criar VITE_SERVER_URL em Settings > Environment Variables (por exemplo https://aulas.seudominio.com.br) e clicar em Redeploy.',
    );
  }
}

/** Configuração da Supabase: inválida (ou com a chave secreta) para a publicação; ausente só avisa. */
function checkSupabase(env: Record<string, string>) {
  const settings = supabaseSettings(env);
  if (settings) console.log(`Supabase: ${settings.url}`);
  else if (process.env.VERCEL) {
    console.warn(
      'Aviso: o site não está ligado à Supabase. Para eventos e comunicados virem do banco, crie ' +
        'NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY em Settings > Environment Variables e clique em Redeploy.',
    );
  }
}
