/**
 * Lê a configuração da Supabase do site (sem login). Os nomes seguem o painel da Supabase
 * e a integração com a Vercel: NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
 * (a antiga NEXT_PUBLIC_SUPABASE_ANON_KEY também serve). Arquivo sem dependências: também
 * roda no vite.config, para a publicação parar com uma explicação clara se algo estiver errado.
 */
export interface SupabaseSettings {
  url: string;
  key: string;
}

export interface SupabaseEnv {
  NEXT_PUBLIC_SUPABASE_URL?: string;
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?: string;
  NEXT_PUBLIC_SUPABASE_ANON_KEY?: string;
}

const KEY_HELP = 'Use a chave publicável (sb_publishable_...), em Supabase > Project Settings > API Keys.';

export function supabaseSettings(env: SupabaseEnv): SupabaseSettings | null {
  const rawUrl = env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? '';
  const key = (env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY)?.trim() ?? '';
  if (!rawUrl && !key) return null;
  if (!rawUrl) throw new Error('Falta NEXT_PUBLIC_SUPABASE_URL (o endereço do projeto, https://<id>.supabase.co).');
  if (!key) throw new Error(`Falta NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY. ${KEY_HELP}`);

  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error(`NEXT_PUBLIC_SUPABASE_URL inválido ("${rawUrl}"). Exemplo: https://<id>.supabase.co`);
  }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL precisa começar com https://');
  }
  if (isSecretKey(key)) {
    throw new Error(`A chave em NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY é a chave secreta, que dá acesso total ao banco e não pode ir para o site. ${KEY_HELP}`);
  }
  return { url: url.origin, key };
}

/** Chave secreta nova (sb_secret_) ou a antiga service_role (JWT). */
function isSecretKey(key: string): boolean {
  if (key.startsWith('sb_secret_')) return true;
  const payload = key.split('.')[1];
  if (!payload) return false;
  try {
    const json = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))) as { role?: unknown };
    return json.role === 'service_role';
  } catch {
    return false;
  }
}
