import { describe, expect, it } from 'vitest';
import { canDraw, canRemoveStroke, roleOf } from './permissions';
import { eventPhase, feedImageSrc, formatCountdown, isFeedItemVisible, sortFeedItems, type NoveraFeedItem } from './feed';
import { generateRoomCode, normalizeRoomCode, ROOM_CODE_PATTERN } from './room-code';
import { boardExtendSchema, feedItemSchema } from './schemas';

describe('permissões do quadro', () => {
  const open = { boardOpenToAll: true };
  const closed = { boardOpenToAll: false };

  it('anfitrião sempre desenha', () => {
    expect(canDraw('host', 'revoked', closed)).toBe(true);
  });

  it('participante segue a regra da sala por padrão', () => {
    expect(canDraw('participant', 'default', closed)).toBe(false);
    expect(canDraw('participant', 'default', open)).toBe(true);
  });

  it('exceções individuais prevalecem sobre a regra da sala', () => {
    expect(canDraw('participant', 'granted', closed)).toBe(true);
    expect(canDraw('participant', 'revoked', open)).toBe(false);
  });

  it('autor ou anfitrião removem traço', () => {
    expect(canRemoveStroke('participant', 'a', 'a')).toBe(true);
    expect(canRemoveStroke('participant', 'a', 'b')).toBe(false);
    expect(canRemoveStroke('host', 'h', 'b')).toBe(true);
  });

  it('papel é derivado do hostId', () => {
    expect(roleOf('x', 'x')).toBe('host');
    expect(roleOf('x', null)).toBe('participant');
  });
});

describe('contagem regressiva', () => {
  it('formata dias, horas e minutos', () => {
    expect(formatCountdown(2 * 86_400_000 + 5 * 3_600_000)).toBe('2d 05h');
    expect(formatCountdown(3_600_000 + 12 * 60_000 + 9_000)).toBe('01:12:09');
    expect(formatCountdown(12 * 60_000 + 9_000)).toBe('12:09');
    expect(formatCountdown(-5)).toBe('00:00');
  });

  it('calcula a fase do evento (duração padrão de 1h)', () => {
    const start = Date.parse('2026-12-10T19:00:00-03:00');
    const item = { startsAt: '2026-12-10T19:00:00-03:00' };
    expect(eventPhase(item, start - 1)).toBe('upcoming');
    expect(eventPhase(item, start + 30 * 60_000)).toBe('live');
    expect(eventPhase(item, start + 61 * 60_000)).toBe('ended');
  });

  it('esconde itens expirados, futuros ou eventos encerrados', () => {
    const now = Date.parse('2026-12-10T12:00:00Z');
    const base: NoveraFeedItem = {
      id: '1',
      kind: 'announcement',
      title: 't',
      url: 'https://exemplo.test',
      publishedAt: '2026-12-01T00:00:00Z',
      priority: 0,
    };
    expect(isFeedItemVisible(base, now)).toBe(true);
    expect(isFeedItemVisible({ ...base, expiresAt: '2026-12-09T00:00:00Z' }, now)).toBe(false);
    expect(isFeedItemVisible({ ...base, publishedAt: '2026-12-11T00:00:00Z' }, now)).toBe(false);
    expect(
      isFeedItemVisible({ ...base, kind: 'event', startsAt: '2026-12-09T10:00:00Z', endsAt: '2026-12-09T11:00:00Z' }, now),
    ).toBe(false);
  });

  it('ordena por tipo, início do evento e prioridade', () => {
    const mk = (id: string, kind: NoveraFeedItem['kind'], extra: Partial<NoveraFeedItem> = {}): NoveraFeedItem => ({
      id,
      kind,
      title: id,
      url: 'https://exemplo.test',
      publishedAt: '2026-12-01T00:00:00Z',
      priority: 0,
      ...extra,
    });
    const sorted = sortFeedItems([
      mk('news', 'news', { priority: 9 }),
      mk('ev-late', 'event', { startsAt: '2026-12-20T10:00:00Z', priority: 5 }),
      mk('an-low', 'announcement'),
      mk('ev-soon', 'event', { startsAt: '2026-12-11T10:00:00Z' }),
      mk('an-high', 'announcement', { priority: 2 }),
    ]);
    expect(sorted.map((i) => i.id)).toEqual(['ev-soon', 'ev-late', 'an-high', 'an-low', 'news']);
  });
});

describe('códigos de sala', () => {
  it('gera no padrão XXXX-XXXX', () => {
    let seed = 7;
    const code = generateRoomCode((max) => (seed = (seed * 31 + 11) % 997) % max);
    expect(code).toMatch(ROOM_CODE_PATTERN);
  });

  it('normaliza entradas do usuário', () => {
    expect(normalizeRoomCode('k7p2 9qxm')).toBe('K7P2-9QXM');
    expect(normalizeRoomCode('K7P29QXM')).toBe('K7P2-9QXM');
    expect(normalizeRoomCode('K7P2-9QX')).toBeNull();
    expect(normalizeRoomCode('O0I1-ABCD')).toBeNull(); // caracteres ambíguos
  });
});

describe('schemas', () => {
  it('rejeita lote de pontos ímpar', () => {
    expect(boardExtendSchema.safeParse({ id: 's1', points: [1, 2, 3] }).success).toBe(false);
    expect(boardExtendSchema.safeParse({ id: 's1', points: [1, 2, 3, 4] }).success).toBe(true);
  });

  it('aceita apenas links http(s) no feed', () => {
    const item = { id: 'a', kind: 'news', title: 'x', publishedAt: '2026-12-01T00:00:00Z' };
    expect(feedItemSchema.safeParse({ ...item, url: 'javascript:alert(1)' }).success).toBe(false);
    expect(feedItemSchema.safeParse({ ...item, url: 'https://novera.example/a' }).success).toBe(true);
  });

  it('arte do evento: nome de arquivo png, jpg ou webp, ou endereço https', () => {
    const item = { id: 'a', kind: 'event', title: 'x', url: 'https://novera.example/a', publishedAt: '2026-12-01T00:00:00Z' };
    expect(feedItemSchema.safeParse({ ...item, image: 'desafio-21-dias.png' }).success).toBe(true);
    expect(feedItemSchema.safeParse({ ...item, image: 'Cartaz_2027.JPG' }).success).toBe(true);
    expect(feedItemSchema.safeParse({ ...item, image: '../segredo.png' }).success).toBe(false);
    expect(feedItemSchema.safeParse({ ...item, image: 'pasta/arte.png' }).success).toBe(false);
    expect(feedItemSchema.safeParse({ ...item, image: 'arte.svg' }).success).toBe(false);
    expect(feedItemSchema.safeParse({ ...item, image: 'https://abc.supabase.co/storage/v1/object/public/eventos/arte.png' }).success).toBe(true);
    expect(feedItemSchema.safeParse({ ...item, image: 'http://abc.supabase.co/arte.png' }).success).toBe(false);
    expect(feedItemSchema.safeParse({ ...item, image: 'javascript:alert(1)' }).success).toBe(false);
  });

  it('endereço da arte no navegador: https como está; nome de arquivo vem do servidor das aulas', () => {
    const storage = 'https://abc.supabase.co/storage/v1/object/public/eventos/arte.png';
    expect(feedImageSrc(storage, 'https://aulas.novera.example')).toBe(storage);
    expect(feedImageSrc('arte 1.png', 'https://aulas.novera.example')).toBe('https://aulas.novera.example/api/novera/feed/imagens/arte%201.png');
    expect(feedImageSrc('arte.png')).toBe('/api/novera/feed/imagens/arte.png');
  });
});
