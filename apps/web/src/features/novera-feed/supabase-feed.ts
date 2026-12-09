import type { SupabaseClient } from '@supabase/supabase-js';
import { feedItemSchema, storageImagesBase, type FeedKind, type NoveraFeedItem } from '@novera/shared';

/** Tabela que a equipe edita no painel da Supabase (docs/06-banco-na-supabase.md). */
export const FEED_TABLE = 'eventos_e_comunicados';

/** Só as colunas que o site mostra. A tabela libera para o site apenas a leitura das linhas ativas. */
const COLUMNS = 'id,tipo,titulo,resumo,link,arte,inicio,fim,publicado_em,expira_em,prioridade';

export interface FeedDbRow {
  id: string;
  tipo: string;
  titulo: string;
  resumo: string | null;
  link: string;
  arte: string | null;
  inicio: string | null;
  fim: string | null;
  publicado_em: string;
  expira_em: string | null;
  prioridade: number;
}

const KIND: Record<string, FeedKind> = { evento: 'event', comunicado: 'announcement', novidade: 'news' };

const iso = (value: string | null) => {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toISOString();
};

/**
 * Converte as linhas da tabela no formato do feed. A coluna "arte" guarda o nome do arquivo
 * no bucket "eventos" (vira o endereço público) ou um endereço https completo.
 * Linhas inválidas (link sem http/https, arte em outro formato...) ficam de fora.
 */
export function feedRowsToItems(rows: FeedDbRow[], supabaseUrl: string): NoveraFeedItem[] {
  const imagesBase = storageImagesBase(supabaseUrl);
  return rows.flatMap((row) => {
    const image = row.arte?.trim() || undefined;
    const parsed = feedItemSchema.safeParse({
      id: row.id,
      kind: KIND[row.tipo],
      title: row.titulo,
      summary: row.resumo?.trim() || undefined,
      url: row.link?.trim(),
      image: image && !image.startsWith('https://') && imagesBase ? imagesBase + encodeURIComponent(image) : image,
      publishedAt: iso(row.publicado_em),
      startsAt: iso(row.inicio),
      endsAt: iso(row.fim),
      expiresAt: iso(row.expira_em),
      priority: row.prioridade,
    });
    return parsed.success ? [parsed.data] : [];
  });
}

/** Eventos e comunicados ativos, direto da Supabase (chave publicável, sem login). */
export async function loadFeedFromSupabase(client: SupabaseClient, supabaseUrl: string): Promise<NoveraFeedItem[]> {
  const { data, error } = await client
    .from(FEED_TABLE)
    .select(COLUMNS)
    .eq('ativo', true)
    .order('prioridade', { ascending: false })
    .order('publicado_em', { ascending: false })
    .limit(200);
  if (error) throw new Error(error.message);
  return feedRowsToItems((data ?? []) as unknown as FeedDbRow[], supabaseUrl);
}
