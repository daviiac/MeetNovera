const EXAMPLE = 'https://aulas.seudominio.com.br';

/**
 * Lê VITE_SERVER_URL, o endereço do servidor das aulas (API, tempo real e artes do feed),
 * e devolve só a origem ("https://host[:porta]").
 *
 * Vazio: o site e o servidor estão no mesmo endereço (desenvolvimento e instalação completa
 * na Oracle). Na Vercel o site fica em outro endereço e precisa saber onde está o servidor.
 * As mensagens de erro aparecem no log de publicação, por isso explicam o que corrigir.
 */
export function serverOrigin(raw: string | undefined): string {
  const value = raw?.trim();
  if (!value) return '';
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`VITE_SERVER_URL inválido ("${value}"). Use o endereço completo do servidor das aulas, por exemplo ${EXAMPLE}`);
  }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) {
    throw new Error(`VITE_SERVER_URL precisa começar com https:// (sem HTTPS o navegador bloqueia a conexão). Exemplo: ${EXAMPLE}`);
  }
  if (url.pathname !== '/' || url.search || url.hash) {
    throw new Error(`VITE_SERVER_URL deve ser só o endereço do servidor, sem caminho depois do domínio. Exemplo: ${EXAMPLE}`);
  }
  return url.origin;
}
