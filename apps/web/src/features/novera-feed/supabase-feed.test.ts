import { describe, expect, it } from 'vitest';
import { feedRowsToItems, type FeedDbRow } from './supabase-feed';

const SUPABASE = 'https://abcdefghijklmnopqrst.supabase.co';

const row = (over: Partial<FeedDbRow> = {}): FeedDbRow => ({
  id: 'b1f0c7e2-0000-4000-8000-000000000001',
  tipo: 'evento',
  titulo: 'Desafio dos 21 dias',
  resumo: ' Desafio de inglês. ',
  link: 'https://novera.example/eventos/desafio',
  arte: 'desafio-21-dias.png',
  inicio: '2026-12-10T19:00:00+00:00',
  fim: null,
  publicado_em: '2026-12-09T11:00:00.123+00:00',
  expira_em: null,
  prioridade: 2,
  ...over,
});

describe('eventos e comunicados vindos da Supabase', () => {
  it('converte a linha da tabela no formato do feed', () => {
    expect(feedRowsToItems([row()], SUPABASE)).toEqual([
      {
        id: 'b1f0c7e2-0000-4000-8000-000000000001',
        kind: 'event',
        title: 'Desafio dos 21 dias',
        summary: 'Desafio de inglês.',
        url: 'https://novera.example/eventos/desafio',
        image: `${SUPABASE}/storage/v1/object/public/eventos/desafio-21-dias.png`,
        publishedAt: '2026-12-09T11:00:00.123Z',
        startsAt: '2026-12-10T19:00:00.000Z',
        priority: 2,
      },
    ]);
  });

  it('mapeia os tipos e mantém arte já em https', () => {
    const items = feedRowsToItems(
      [row({ tipo: 'comunicado', arte: 'https://cdn.example/arte.webp' }), row({ id: 'n1', tipo: 'novidade', arte: null })],
      SUPABASE,
    );
    expect(items.map((i) => [i.kind, i.image])).toEqual([
      ['announcement', 'https://cdn.example/arte.webp'],
      ['news', undefined],
    ]);
  });

  it('deixa de fora linhas inválidas', () => {
    const items = feedRowsToItems(
      [row({ id: 'ok' }), row({ id: 'sem-link', link: 'javascript:alert(1)' }), row({ id: 'tipo', tipo: 'outro' })],
      SUPABASE,
    );
    expect(items.map((i) => i.id)).toEqual(['ok']);
  });
});
