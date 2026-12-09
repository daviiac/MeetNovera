import { existsSync } from 'node:fs';
import { loadConfig } from './config';
import { buildApp } from './app';

if (existsSync('.env')) process.loadEnvFile('.env');

const config = loadConfig();
const { app, media } = await buildApp(config);

await app.listen({ port: config.port, host: config.host });

console.log(
  [
    '',
    '  Novera Aulas · servidor de aplicação',
    `  → http://localhost:${config.port}`,
    `  → voz e vídeo: ${
      media.enabled
        ? `SFU próprio, portas ${config.media.portBase}–${config.media.portBase + config.media.workers - 1} (UDP/TCP)`
        : 'modo prévia (desligado ou com erro; veja o log acima)'
    }`,
    `  → banco: ${config.databaseUrl ? (config.supabaseUrl ? `Supabase (${config.supabaseUrl})` : 'PostgreSQL') : 'memória (defina DATABASE_URL para persistir)'}`,
    `  → feed Novera: ${
      config.noveraFeedUrl
        ? config.noveraFeedUrl
        : config.databaseUrl
          ? 'tabela eventos_e_comunicados do banco'
          : config.noveraFeedFile
            ? `arquivo ${config.noveraFeedFile}`
            : config.isProduction
              ? 'nenhum (defina DATABASE_URL)'
              : 'dados de demonstração'
    }`,
    '',
  ].join('\n'),
);

const shutdown = async () => {
  await app.close();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
