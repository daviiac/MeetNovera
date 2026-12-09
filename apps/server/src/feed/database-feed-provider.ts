import type { PrismaClient, NoveraFeedItem as FeedRow } from '@prisma/client';
import { feedItemSchema, type NoveraFeedItem } from '@novera/shared';
import type { FeedProvider } from './feed-provider';

type Log = (message: string, error?: unknown) => void;

const KIND = { EVENT: 'event', ANNOUNCEMENT: 'announcement', NEWS: 'news' } as const;

/** Bucket público do Storage da Supabase onde a equipe guarda as artes dos eventos. */
export const FEED_IMAGES_BUCKET = 'eventos';

/** Endereço público dos arquivos do bucket de artes (null fora da Supabase). */
export const storageImagesBase = (supabaseUrl: string | null) =>
  supabaseUrl ? `${supabaseUrl}/storage/v1/object/public/${FEED_IMAGES_BUCKET}/` : null;

/**
 * Converte uma linha da tabela "eventos_e_comunicados" no formato do feed.
 * A coluna "arte" guarda só o nome do arquivo no bucket; vira o endereço público completo.
 * Um endereço https já completo é mantido. Sem Supabase, o nome vai para o servidor das aulas.
 */
export function feedRowToItem(row: FeedRow, imagesBase: string | null): unknown {
  const image = row.image?.trim() || undefined;
  return {
    id: row.id,
    kind: KIND[row.kind],
    title: row.title,
    summary: row.summary?.trim() || undefined,
    url: row.url.trim(),
    image: image && !image.startsWith('https://') && imagesBase ? imagesBase + encodeURIComponent(image) : image,
    publishedAt: row.publishedAt.toISOString(),
    startsAt: row.startsAt?.toISOString(),
    endsAt: row.endsAt?.toISOString(),
    expiresAt: row.expiresAt?.toISOString(),
    priority: row.priority,
  };
}

/**
 * Eventos e comunicados lidos da tabela que a equipe edita no painel da Supabase.
 * Cache de 60 s. Linhas inválidas (link sem https, arte com outro formato...) ficam de fora
 * e são registradas no log uma vez; se o banco falhar, a última versão válida continua no ar.
 */
export class DatabaseFeedProvider implements FeedProvider {
  private cache: { items: NoveraFeedItem[]; at: number } | null = null;
  private reportedInvalid = '';

  constructor(
    private readonly loadRows: () => Promise<FeedRow[]>,
    private readonly imagesBase: string | null,
    private readonly log: Log,
    private readonly ttlMs = 60_000,
  ) {}

  static fromPrisma(db: PrismaClient, supabaseUrl: string | null, log: Log) {
    return new DatabaseFeedProvider(
      () =>
        db.noveraFeedItem.findMany({
          where: { active: true },
          orderBy: [{ priority: 'desc' }, { publishedAt: 'desc' }],
          take: 200,
        }),
      storageImagesBase(supabaseUrl),
      log,
    );
  }

  async getItems(): Promise<NoveraFeedItem[]> {
    if (this.cache && Date.now() - this.cache.at < this.ttlMs) return this.cache.items;
    try {
      const items: NoveraFeedItem[] = [];
      const invalid: string[] = [];
      for (const row of await this.loadRows()) {
        const parsed = feedItemSchema.safeParse(feedRowToItem(row, this.imagesBase));
        if (parsed.success) items.push(parsed.data);
        else invalid.push(`"${row.title}": ${parsed.error.issues.map((i) => i.message).join('; ')}`);
      }
      const signature = invalid.join('\n');
      if (signature && signature !== this.reportedInvalid) {
        this.log(`eventos e comunicados: linhas ignoradas na tabela da Supabase\n${signature}`);
      }
      this.reportedInvalid = signature;
      this.cache = { items, at: Date.now() };
      return items;
    } catch (err) {
      this.log('eventos e comunicados: falha ao ler o banco; usando a última versão válida', err);
      return this.cache?.items ?? [];
    }
  }
}
