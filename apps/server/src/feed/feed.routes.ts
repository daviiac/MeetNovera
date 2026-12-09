import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { FEED_IMAGE_NAME, isFeedItemVisible, sortFeedItems, type NoveraFeed } from '@novera/shared';
import type { FeedProvider } from './feed-provider';

const IMAGE_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

export function registerFeedRoutes(app: FastifyInstance, deps: { feed: FeedProvider; imagesDir: string | null }): void {
  app.get('/api/novera/feed', async (_req, reply): Promise<NoveraFeed> => {
    const now = Date.now();
    const items = (await deps.feed.getItems()).filter((item) => isFeedItemVisible(item, now));
    // Igual para todos os alunos: cacheável na CDN, sem carga por participante.
    reply.header('cache-control', 'public, max-age=60');
    return { items: sortFeedItems(items), generatedAt: new Date(now).toISOString() };
  });

  /** Artes dos eventos: arquivos da pasta do feed, só pelo nome (sem subpastas). */
  app.get<{ Params: { file: string } }>('/api/novera/feed/imagens/:file', async (req, reply) => {
    const { file } = req.params;
    if (!deps.imagesDir || !FEED_IMAGE_NAME.test(file)) return reply.code(404).send({ error: 'NOT_FOUND', message: 'Imagem não encontrada.' });
    try {
      const data = await readFile(join(deps.imagesDir, file));
      reply.header('content-type', IMAGE_TYPES[extname(file).toLowerCase()]);
      reply.header('cache-control', 'public, max-age=300');
      reply.header('x-content-type-options', 'nosniff');
      return reply.send(data);
    } catch {
      return reply.code(404).send({ error: 'NOT_FOUND', message: 'Imagem não encontrada.' });
    }
  });
}
