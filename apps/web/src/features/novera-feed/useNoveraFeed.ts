import { useCallback, useEffect, useMemo, useState } from 'react';
import { create } from 'zustand';
import { isFeedItemVisible, type NoveraFeedItem } from '@novera/shared';
import { api } from '../../lib/api';
import { preference } from '../../lib/local-store';
import { supabase, SUPABASE_URL } from '../../lib/supabase';
import { loadFeedFromSupabase } from './supabase-feed';

const REFRESH_MS = 120_000;
const VISIBILITY_TICK_MS = 30_000;

export interface NoveraFeedState {
  events: NoveraFeedItem[];
  announcements: NoveraFeedItem[];
  news: NoveraFeedItem[];
}

/**
 * Eventos e comunicados: direto da tabela da Supabase quando o site está ligado a ela;
 * senão (ou se a Supabase falhar), pelo servidor das aulas.
 */
async function fetchFeedItems(): Promise<NoveraFeedItem[]> {
  if (supabase && SUPABASE_URL) {
    try {
      return await loadFeedFromSupabase(supabase, SUPABASE_URL);
    } catch {
      /* tabela ainda não criada ou Supabase fora do ar: tenta o servidor das aulas */
    }
  }
  return (await api.getFeed()).items;
}

/**
 * Busca o feed a cada 2 min e reavalia a visibilidade a cada 30 s. Não usa o
 * relógio de 1 s para não re-renderizar a sala inteira; só as contagens
 * regressivas assinam o relógio fino.
 */
export function useNoveraFeed(): NoveraFeedState {
  const [items, setItems] = useState<NoveraFeedItem[]>([]);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    const load = () =>
      fetchFeedItems()
        .then((next) => alive && setItems(next))
        .catch(() => {
          /* feed é complementar: falha silenciosa, tenta de novo no próximo ciclo */
        });
    void load();
    const refresh = setInterval(load, REFRESH_MS);
    const visibility = setInterval(() => setTick((t) => t + 1), VISIBILITY_TICK_MS);
    return () => {
      alive = false;
      clearInterval(refresh);
      clearInterval(visibility);
    };
  }, []);

  return useMemo(() => {
    const now = Date.now();
    const visible = items.filter((i) => isFeedItemVisible(i, now));
    return {
      events: visible.filter((i) => i.kind === 'event'),
      announcements: visible.filter((i) => i.kind === 'announcement'),
      news: visible.filter((i) => i.kind === 'news'),
    };
    // `tick` força a reavaliação periódica da visibilidade.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, tick]);
}

/** Itens já vistos, compartilhado entre bordas e aba (selo "NOVO" some na primeira passada). */
const useSeenStore = create<{ seen: string[]; mark: (ids: string[]) => void }>((set, get) => ({
  seen: preference.get<string[]>('feed.seen', []),
  mark: (ids) => {
    const prev = get().seen;
    if (ids.every((id) => prev.includes(id))) return;
    const next = [...new Set([...prev, ...ids])].slice(-300);
    preference.set('feed.seen', next);
    set({ seen: next });
  },
}));

export function useSeen() {
  const seen = useSeenStore((st) => st.seen);
  const mark = useSeenStore((st) => st.mark);
  const markSeen = useCallback((ids: string | string[]) => mark(Array.isArray(ids) ? ids : [ids]), [mark]);
  const isSeen = useCallback((id: string) => seen.includes(id), [seen]);
  return { isSeen, markSeen };
}
