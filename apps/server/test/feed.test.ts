import { mkdtemp, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { feedImageUrl } from '@novera/shared';
import { FileFeedProvider, StaticFeedProvider } from '../src/feed/feed-provider';
import { registerFeedRoutes } from '../src/feed/feed.routes';

const item = (id: string, title: string) => ({
  id,
  kind: 'event',
  title,
  url: 'https://novera.example/eventos/x',
  publishedAt: '2026-12-01T12:00:00.000Z',
  startsAt: '2026-12-20T18:00:00.000Z',
});

describe('feed em arquivo JSON', () => {
  let dir: string;
  let file: string;
  const log = vi.fn();

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'novera-feed-'));
    file = join(dir, 'feed.json');
    log.mockReset();
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  async function save(content: unknown, mtimeSec: number) {
    await writeFile(file, typeof content === 'string' ? content : JSON.stringify(content));
    await utimes(file, mtimeSec, mtimeSec); // mtime explícito: o teste não depende da resolução do relógio
  }

  it('lê, recarrega quando o arquivo muda e mantém a última versão válida se ele quebrar', async () => {
    const feed = new FileFeedProvider(file, log);

    await save({ items: [item('a', 'Aulão de revisão')] }, 1_000);
    expect((await feed.getItems()).map((i) => i.title)).toEqual(['Aulão de revisão']);

    await save({ items: [item('a', 'Aulão de revisão'), item('b', 'Semana de Carreiras')] }, 2_000);
    expect(await feed.getItems()).toHaveLength(2);

    await save('{ isto não é json', 3_000);
    expect(await feed.getItems()).toHaveLength(2);
    expect(log).toHaveBeenCalledTimes(1);
  });

  it('arquivo ausente ou com URL não http(s) não derruba o servidor', async () => {
    expect(await new FileFeedProvider(join(dir, 'nao-existe.json'), log).getItems()).toEqual([]);

    await save({ items: [{ ...item('x', 'Golpe'), url: 'javascript:alert(1)' }] }, 1_000);
    expect(await new FileFeedProvider(file, log).getItems()).toEqual([]);
    expect(log).toHaveBeenCalledTimes(2);
  });

  it('as artes dos eventos que a migração cadastra existem para subir no Storage', async () => {
    const sql = await readFile(new URL('../prisma/migrations/0001_init/migration.sql', import.meta.url), 'utf8');
    const images = [...sql.matchAll(/'([\w-]+\.png)'/g)].map((m) => m[1]);
    expect(images).toEqual(['desafio-21-dias.png', 'reserva-antecipada-2027.png', 'english-movie-night.png']);
    for (const image of images) {
      await expect(readFile(new URL(`../../../deploy/feed-imagens-exemplo/${image}`, import.meta.url))).resolves.toBeTruthy();
    }
  });

  it('serve as artes da pasta do feed, e só elas', async () => {
    await writeFile(join(dir, 'arte.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    await writeFile(join(dir, 'feed.json'), '{"items":[]}');
    const app = Fastify();
    registerFeedRoutes(app, { feed: new StaticFeedProvider([]), imagesDir: dir });
    const ok = await app.inject({ url: feedImageUrl('arte.png') });
    expect(ok.statusCode).toBe(200);
    expect(ok.headers['content-type']).toBe('image/png');
    expect((await app.inject({ url: feedImageUrl('nao-existe.png') })).statusCode).toBe(404);
    expect((await app.inject({ url: feedImageUrl('feed.json') })).statusCode).toBe(404);
    expect((await app.inject({ url: '/api/novera/feed/imagens/..%2F..%2Farte.png' })).statusCode).toBe(404);
    await app.close();
  });
});
