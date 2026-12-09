import type { NoveraFeedItem as FeedRow } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { supabaseProjectUrl } from '../src/config';
import { DatabaseFeedProvider, feedRowToItem, storageImagesBase } from '../src/feed/database-feed-provider';

const row = (over: Partial<FeedRow> = {}): FeedRow => ({
  id: 'a1',
  active: true,
  kind: 'EVENT',
  title: 'Desafio dos 21 dias',
  summary: 'Desafio de inglês · 100% online.',
  url: 'https://novera.example/eventos/desafio-21-dias',
  image: 'desafio-21-dias.png',
  startsAt: new Date('2026-12-20T22:00:00Z'),
  endsAt: null,
  publishedAt: new Date('2026-12-09T11:00:00Z'),
  expiresAt: null,
  priority: 2,
  ...over,
});

const STORAGE = storageImagesBase('https://abcdefghijklmnopqrst.supabase.co');

describe('eventos e comunicados na tabela da Supabase', () => {
  it('converte a linha e monta o endereço da arte no Storage', () => {
    expect(feedRowToItem(row(), STORAGE)).toEqual({
      id: 'a1',
      kind: 'event',
      title: 'Desafio dos 21 dias',
      summary: 'Desafio de inglês · 100% online.',
      url: 'https://novera.example/eventos/desafio-21-dias',
      image: 'https://abcdefghijklmnopqrst.supabase.co/storage/v1/object/public/eventos/desafio-21-dias.png',
      publishedAt: '2026-12-09T11:00:00.000Z',
      startsAt: '2026-12-20T22:00:00.000Z',
      endsAt: undefined,
      expiresAt: undefined,
      priority: 2,
    });
    expect(feedRowToItem(row({ kind: 'ANNOUNCEMENT', image: null, summary: '  ' }), STORAGE)).toMatchObject({
      kind: 'announcement',
      image: undefined,
      summary: undefined,
    });
    // Endereço https completo fica como está; sem Supabase, o nome vai para o servidor das aulas.
    expect(feedRowToItem(row({ image: 'https://cdn.novera.example/a.webp' }), STORAGE)).toMatchObject({ image: 'https://cdn.novera.example/a.webp' });
    expect(feedRowToItem(row(), null)).toMatchObject({ image: 'desafio-21-dias.png' });
  });

  it('deixa de fora linhas inválidas, avisa uma vez e guarda em cache por 60 s', async () => {
    const rows = [row(), row({ id: 'b2', title: 'Link errado', url: 'novera.example/sem-https' })];
    const load = vi.fn(async () => rows);
    const log = vi.fn();
    const feed = new DatabaseFeedProvider(load, STORAGE, log, 0);

    const items = await feed.getItems();
    expect(items.map((i) => i.id)).toEqual(['a1']);
    await feed.getItems();
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0]?.[0]).toContain('"Link errado"');

    const cached = new DatabaseFeedProvider(load, STORAGE, log);
    await cached.getItems();
    await cached.getItems();
    expect(load).toHaveBeenCalledTimes(3);
  });

  it('se o banco falhar, mantém a última versão válida', async () => {
    let fail = false;
    const feed = new DatabaseFeedProvider(async () => (fail ? Promise.reject(new Error('fora do ar')) : [row()]), STORAGE, vi.fn(), 0);
    expect(await feed.getItems()).toHaveLength(1);
    fail = true;
    expect(await feed.getItems()).toHaveLength(1);
  });
});

describe('endereço do projeto Supabase', () => {
  it('deduz da connection string (pooler ou direta) ou usa SUPABASE_URL', () => {
    const ref = 'abcdefghijklmnopqrst';
    expect(supabaseProjectUrl(undefined, `postgresql://postgres.${ref}:s3nh%40@aws-0-sa-east-1.pooler.supabase.com:5432/postgres`)).toBe(
      `https://${ref}.supabase.co`,
    );
    expect(supabaseProjectUrl(undefined, `postgresql://postgres:senha@db.${ref}.supabase.co:5432/postgres`)).toBe(`https://${ref}.supabase.co`);
    expect(supabaseProjectUrl(`https://${ref}.supabase.co/`, undefined)).toBe(`https://${ref}.supabase.co`);
    expect(supabaseProjectUrl(undefined, 'postgresql://novera:novera@localhost:5432/novera_aulas')).toBeNull();
    expect(supabaseProjectUrl(undefined, undefined)).toBeNull();
  });
});
