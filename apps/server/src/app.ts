import Fastify from 'fastify';
import cors from '@fastify/cors';
import { Server } from 'socket.io';
import type { AppConfig } from './config';
import { createSessionTokens } from './auth/session-tokens';
import { DemoFeedProvider, FileFeedProvider, HttpFeedProvider, StaticFeedProvider, type FeedProvider } from './feed/feed-provider';
import { registerFeedRoutes } from './feed/feed.routes';
import { LiveRoom } from './live/live-room';
import { LiveRoomRegistry } from './live/live-room-registry';
import { lookup } from 'node:dns/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DisabledMediaGateway, type MediaGateway } from './media/media-gateway';
import { MediasoupSfu, type PublishPolicy } from './media/sfu';
import { attachRealtime, createBroadcaster, type IoServer } from './realtime/socket-server';
import { InMemoryRoomRepository, type RoomRepository } from './rooms/room-repository';
import { registerRoomRoutes } from './rooms/rooms.routes';

export interface AppOverrides {
  repo?: RoomRepository;
  media?: MediaGateway;
  feed?: FeedProvider;
}

export async function buildApp(config: AppConfig, overrides: AppOverrides = {}) {
  const app = Fastify({
    logger: {
      level: config.isProduction ? 'info' : 'warn',
      // Nenhum dado de aluno é gravado: o log dos pedidos guarda só método e caminho,
      // sem endereço IP nem cabeçalhos.
      serializers: { req: (req: { method?: string; url?: string }) => ({ method: req.method, url: req.url }) },
    },
    bodyLimit: 32 * 1024,
  });
  const log = (message: string, error?: unknown) => app.log.error({ err: error }, message);

  // Site em outro endereço (Vercel): libera só os endereços em CORS_ORIGIN; a checagem
  // do navegador fica guardada por 10 minutos para não repetir a cada pedido.
  if (config.corsOrigin) await app.register(cors, { origin: config.corsOrigin, maxAge: 600 });

  // Banco (Supabase): salas, agenda e eventos/comunicados. Sem DATABASE_URL, tudo em memória.
  const database =
    config.databaseUrl && !(overrides.repo && overrides.feed)
      ? (await import('./database')).connectDatabase(config.supabaseUrl, log)
      : null;
  const repo: RoomRepository = overrides.repo ?? database?.rooms ?? new InMemoryRoomRepository();
  // Regra de publicação consultada pelo SFU a cada transmissão (registry é criado logo abaixo).
  const policy: PublishPolicy = (code, identity, source) => {
    const live = registry.get(code);
    return !!live && live.canPublish(identity, source);
  };
  const media: MediaGateway = overrides.media ?? (await createMedia(config, policy, log));
  const feed: FeedProvider =
    overrides.feed ?? (config.noveraFeedUrl ? undefined : database?.feed) ?? createFeedProvider(config, log);
  const tokens = createSessionTokens(config.sessionSecret);

  // Só WebSocket: dispensa sessão "sticky" de long-polling atrás do balanceador.
  const io: IoServer = new Server(app.server, {
    path: '/socket.io',
    transports: ['websocket'],
    serveClient: false,
    maxHttpBufferSize: 64 * 1024,
    cors: config.corsOrigin ? { origin: config.corsOrigin } : undefined,
  });

  const registry = new LiveRoomRegistry(
    (record) =>
      new LiveRoom(
        {
          code: record.code,
          title: record.title,
          createdAt: record.createdAt,
          scheduledFor: record.schedule?.startsAt ?? null,
          hostIdentity: record.hostIdentity,
        },
        {
          broadcast: createBroadcaster(io, record.code),
          media,
          maxParticipants: config.maxParticipants,
          reconnectGraceMs: config.reconnectGraceMs,
          log,
        },
      ),
  );

  attachRealtime(io, { registry, tokens, media, log });
  registerRoomRoutes(app, { config, repo, registry, tokens, media, log });
  registerFeedRoutes(app, { feed, imagesDir: feedImagesDir(config) });
  app.get('/api/health', async () => ({ ok: true, media: media.enabled ? 'sfu' : 'preview' }));

  const sweeper = registry.startSweeper();
  app.addHook('preClose', async () => {
    clearInterval(sweeper);
    io.disconnectSockets(true);
    io.engine.close();
    await media.close();
    await database?.close();
  });

  return { app, io, registry, media };
}

/**
 * Liga o SFU próprio. Se não for possível (porta ocupada, domínio sem IP), a
 * plataforma sobe em modo prévia e o motivo fica no log: quadro, mãos e
 * moderação continuam funcionando.
 */
async function createMedia(config: AppConfig, policy: PublishPolicy, log: (message: string, error?: unknown) => void): Promise<MediaGateway> {
  const { media } = config;
  if (!media.enabled) return new DisabledMediaGateway();
  try {
    const announcedAddress = media.announcedAddress ?? (await resolveAnnouncedAddress(config));
    return await MediasoupSfu.start(
      { announcedAddress, listenIp: media.listenIp, portBase: media.portBase, workers: media.workers },
      policy,
      log,
    );
  } catch (err) {
    log('voz e vídeo desligados: não foi possível iniciar o servidor de mídia', err);
    return new DisabledMediaGateway();
  }
}

/** O IP público é o do próprio domínio (registro DNS do tipo A). */
async function resolveAnnouncedAddress(config: AppConfig): Promise<string> {
  const { publicHost, listenIp } = config.media;
  if (publicHost) return (await lookup(publicHost, { family: 4 })).address;
  if (!config.isProduction) return listenIp === '0.0.0.0' ? '127.0.0.1' : listenIp;
  throw new Error('Defina PUBLIC_HOST (o domínio do site) ou MEDIA_ANNOUNCED_IP (o IP público do servidor).');
}

/** Pasta das artes: a mesma do arquivo do feed; em desenvolvimento, as artes de exemplo do deploy/. */
function feedImagesDir(config: AppConfig): string | null {
  if (config.noveraFeedFile) return dirname(config.noveraFeedFile);
  return config.isProduction ? null : fileURLToPath(new URL('../../../deploy/feed-imagens-exemplo/', import.meta.url));
}

/**
 * Sem banco: API do CMS Novera > arquivo JSON > (dev) demonstração. Com banco, a tabela
 * da Supabase é a fonte (acima). Produção nunca mostra dados fictícios.
 */
function createFeedProvider(config: AppConfig, log: (message: string, error?: unknown) => void): FeedProvider {
  if (config.noveraFeedUrl) return new HttpFeedProvider(config.noveraFeedUrl, log);
  if (config.noveraFeedFile) return new FileFeedProvider(config.noveraFeedFile, log);
  return config.isProduction ? new StaticFeedProvider([]) : new DemoFeedProvider();
}
