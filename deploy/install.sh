#!/usr/bin/env bash
# Instala (ou atualiza) o servidor das aulas num Ubuntu 22.04/24.04, pensado para a máquina
# gratuita da Oracle Cloud (Ampere A1, ARM). Pode ser executado de novo sem risco.
#
# O servidor cuida só da voz, do vídeo e do canal ao vivo (quadro, mãos levantadas e
# moderação). O site fica na Vercel e o banco na Supabase. Nenhum dado de aluno é gravado.
#
# Uso, na pasta do projeto, dentro do servidor:
#   sudo bash deploy/install.sh aulas.seudominio.com.br
# Na primeira vez, o script pede a connection string da Supabase e o endereço do site na Vercel.
set -euo pipefail

DOMAIN="${1:-}"
if [[ -z "$DOMAIN" ]]; then
  echo "Uso: sudo bash deploy/install.sh <domínio do servidor>   (ex.: aulas.seudominio.com.br)" >&2
  exit 1
fi
if [[ $EUID -ne 0 ]]; then
  echo "Execute com sudo." >&2
  exit 1
fi
cd "$(dirname "$0")"
export DEBIAN_FRONTEND=noninteractive

echo "==> 1/4 Docker"
if ! command -v docker >/dev/null 2>&1; then
  apt-get update -q
  apt-get install -y -q docker.io docker-compose-v2
  systemctl enable --now docker
fi

echo "==> 2/4 Firewall interno (as imagens Ubuntu da Oracle bloqueiam portas por padrão)"
open_port() { # <tcp|udp> <porta ou faixa a:b>
  iptables -C INPUT -p "$1" --dport "$2" -j ACCEPT 2>/dev/null || iptables -I INPUT 1 -p "$1" --dport "$2" -j ACCEPT
}
open_port tcp 80        # HTTP (emissão do certificado e redirecionamento)
open_port tcp 443       # HTTPS: API e canal ao vivo (inclui a sinalização da voz e do vídeo)
open_port udp 7882:7883 # voz e vídeo
open_port tcp 7882:7883 # voz e vídeo em redes que bloqueiam UDP
command -v netfilter-persistent >/dev/null 2>&1 || apt-get install -y -q iptables-persistent
netfilter-persistent save

echo "==> 3/4 Configuração (deploy/.env)"
if [[ ! -f .env ]]; then
  umask 077
  cat > .env <<ENV
DOMAIN=$DOMAIN
SESSION_SECRET=$(openssl rand -hex 32)
# Voz e vídeo usam o IP do domínio. Só defina se o servidor tiver outro IP público.
# MEDIA_ANNOUNCED_IP=
# Outros endereços do site, além de SITE_URL (por exemplo, um domínio próprio na Vercel), separados por vírgula.
# CORS_ORIGIN_EXTRA=
ENV
  umask 022
fi
sed -i "s|^DOMAIN=.*|DOMAIN=$DOMAIN|" .env

env_value() { # valor de uma variável do .env, sem as aspas
  grep -E "^$1=" .env | tail -1 | cut -d= -f2- | sed -e "s/^'//" -e "s/'\$//" || true
}
set_env() { # <nome> <valor>, entre aspas simples: senhas com $ ou # continuam intactas
  { grep -v -E "^$1=" .env || true; printf "%s='%s'\n" "$1" "$2"; } > .env.novo
  mv .env.novo .env
  chmod 600 .env
}
ask() { # <pergunta> [oculto]
  local answer
  if [[ ! -r /dev/tty ]]; then
    echo "Sem terminal para perguntar: preencha deploy/.env (veja o guia) e rode de novo." >&2
    exit 1
  fi
  if [[ "${2:-}" == oculto ]]; then
    read -r -s -p "$1" answer </dev/tty
    echo >&2
  else
    read -r -p "$1" answer </dev/tty
  fi
  printf '%s' "$answer"
}

# Banco na Supabase (guia: docs/06-banco-na-supabase.md, passo 3).
while [[ -z "$(env_value DATABASE_URL)" ]]; do
  url="$(ask 'Cole a connection string do Session pooler da Supabase (ela não aparece na tela): ' oculto)"
  url="$(printf '%s' "$url" | tr -d '[:space:]')"
  if [[ "$url" != postgres://* && "$url" != postgresql://* ]]; then
    echo "  Precisa começar com postgresql://. Copie de novo no painel da Supabase (botão Connect)."
  elif [[ "$url" == *"[YOUR-PASSWORD]"* ]]; then
    echo "  Troque [YOUR-PASSWORD] pela senha do banco, criada junto com o projeto."
  elif [[ "$url" == *"@db."*".supabase.co"* ]]; then
    echo "  Essa é a conexão direta, que não funciona a partir da Oracle. Use a do Session pooler (termina em pooler.supabase.com:5432)."
  elif [[ "$url" == *":6543/"* ]]; then
    echo "  Essa é a do Transaction pooler (porta 6543). Use a do Session pooler (porta 5432)."
  elif [[ "$url" == *"'"* ]]; then
    echo "  A senha não pode ter aspas simples ('). Troque a senha do banco no painel da Supabase."
  else
    set_env DATABASE_URL "$url"
  fi
done

# Endereço do site na Vercel (guia: docs/07-site-na-vercel.md).
while [[ -z "$(env_value SITE_URL)" ]]; do
  site="$(ask 'Endereço do site na Vercel (ex.: https://meet-novera.vercel.app): ')"
  site="$(printf '%s' "$site" | tr -d '[:space:]')"
  site="${site%/}"
  if [[ "$site" =~ ^https://[A-Za-z0-9.-]+$ ]]; then
    set_env SITE_URL "$site"
  else
    echo "  Use o endereço completo, começando com https:// e sem nada depois do domínio."
  fi
done

# A voz e o vídeo anunciam o IP do domínio: avisa se o DNS ainda não aponta para cá.
if ! getent ahostsv4 "$DOMAIN" >/dev/null 2>&1; then
  echo "AVISO: $DOMAIN ainda não resolve para um IP. Crie o registro DNS (tipo A) e rode este script de novo;"
  echo "       sem isso, o HTTPS não é emitido e a voz e o vídeo ficam desligados."
fi

echo "==> 4/4 Construindo e iniciando (a primeira vez leva alguns minutos)"
docker compose up -d --build

echo
echo "Pronto. Confira: https://$DOMAIN/api/health deve mostrar {\"ok\":true,\"media\":\"sfu\"}"
echo "Quem abrir https://$DOMAIN no navegador vai para o site: $(env_value SITE_URL)"
echo "Eventos e comunicados: edite a tabela eventos_e_comunicados no painel da Supabase."
