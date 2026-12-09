import { DEFAULT_EVENT_DURATION_MS } from './constants';

/**
 * Feed de eventos e comunicados da Novera.
 * - `event`: borda esquerda + aba com contagem regressiva
 * - `announcement`: borda direita
 * - `news`: seção "Novidades" da aba
 */
export type FeedKind = 'event' | 'announcement' | 'news';

export interface NoveraFeedItem {
  id: string;
  kind: FeedKind;
  title: string;
  summary?: string;
  /** Link para o aluno acessar (apenas http/https). */
  url: string;
  /**
   * Arte do evento: endereço https da imagem (Storage da Supabase, montado pelo servidor
   * a partir do nome do arquivo) ou o nome de um arquivo png, jpg ou webp servido pelo
   * próprio servidor das aulas. Aparece em miniatura na borda e inteira no cartão.
   */
  image?: string;
  publishedAt: string;
  startsAt?: string;
  endsAt?: string;
  expiresAt?: string;
  priority: number;
}

export interface NoveraFeed {
  items: NoveraFeedItem[];
  generatedAt: string;
}

/** Caminho da arte servida pelo próprio servidor das aulas (nome de arquivo da pasta do feed). */
export const feedImageUrl = (image: string) => `/api/novera/feed/imagens/${encodeURIComponent(image)}`;

/**
 * Endereço da arte para o navegador: um endereço https é usado como está (Storage da
 * Supabase); um nome de arquivo vem do servidor das aulas (`serverOrigin`, vazio se for
 * o mesmo endereço do site).
 */
export const feedImageSrc = (image: string, serverOrigin = '') =>
  image.startsWith('https://') ? image : `${serverOrigin}${feedImageUrl(image)}`;

/** Bucket público do Storage da Supabase onde a equipe guarda as artes dos eventos. */
export const FEED_IMAGES_BUCKET = 'eventos';

/** Endereço público dos arquivos do bucket de artes (null fora da Supabase). */
export const storageImagesBase = (supabaseUrl: string | null) =>
  supabaseUrl ? `${supabaseUrl}/storage/v1/object/public/${FEED_IMAGES_BUCKET}/` : null;

/** Nome de arquivo aceito como arte: sem pastas, só png, jpg ou webp. */
export const FEED_IMAGE_NAME = /^[A-Za-z0-9][\w-]*\.(png|jpe?g|webp)$/i;

export type EventPhase = 'upcoming' | 'live' | 'ended';

export function eventPhase(item: Pick<NoveraFeedItem, 'startsAt' | 'endsAt'>, now: number): EventPhase | null {
  if (!item.startsAt) return null;
  const start = Date.parse(item.startsAt);
  const end = item.endsAt ? Date.parse(item.endsAt) : start + DEFAULT_EVENT_DURATION_MS;
  if (now < start) return 'upcoming';
  if (now < end) return 'live';
  return 'ended';
}

/** Item deve aparecer agora? (publicado, não expirado e, se evento, não encerrado) */
export function isFeedItemVisible(item: NoveraFeedItem, now: number): boolean {
  if (Date.parse(item.publishedAt) > now) return false;
  if (item.expiresAt && Date.parse(item.expiresAt) <= now) return false;
  if (item.kind === 'event' && eventPhase(item, now) === 'ended') return false;
  return true;
}

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Formata o tempo restante:
 * - ≥ 1 dia: `2d 05h`
 * - ≥ 1 hora: `01:12:09`
 * - < 1 hora: `12:09`
 */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(total / 86_400);
  const hours = Math.floor((total % 86_400) / 3_600);
  const minutes = Math.floor((total % 3_600) / 60);
  const seconds = total % 60;
  if (days > 0) return `${days}d ${pad(hours)}h`;
  if (hours > 0) return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  return `${pad(minutes)}:${pad(seconds)}`;
}

const KIND_ORDER: Record<FeedKind, number> = { event: 0, announcement: 1, news: 2 };

/**
 * Agrupa por tipo; eventos por início (mais próximo primeiro); comunicados e
 * novidades por prioridade e depois pelos mais recentes.
 */
export function sortFeedItems(items: NoveraFeedItem[]): NoveraFeedItem[] {
  return [...items].sort((a, b) => {
    if (a.kind !== b.kind) return KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
    if (a.kind === 'event') {
      return Date.parse(a.startsAt ?? a.publishedAt) - Date.parse(b.startsAt ?? b.publishedAt);
    }
    if (a.priority !== b.priority) return b.priority - a.priority;
    return Date.parse(b.publishedAt) - Date.parse(a.publishedAt);
  });
}
