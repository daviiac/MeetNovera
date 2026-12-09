import { createClient } from '@supabase/supabase-js';
import { supabaseSettings } from './supabase-config';

const settings = supabaseSettings({
  NEXT_PUBLIC_SUPABASE_URL: import.meta.env.NEXT_PUBLIC_SUPABASE_URL as string | undefined,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: import.meta.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY as string | undefined,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY as string | undefined,
});

/** Endereço do projeto Supabase (null quando o site não está ligado à Supabase). */
export const SUPABASE_URL = settings?.url ?? null;

/**
 * Cliente da Supabase sem login. Não guarda sessão nem nada no navegador
 * (regra do projeto: nenhum dado de aluno fica gravado).
 */
export const supabase = settings
  ? createClient(settings.url, settings.key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    })
  : null;
