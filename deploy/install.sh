#!/usr/bin/env bash
# Instala (ou atualiza) a plataforma num servidor Ubuntu 22.04/24.04 — pensado para a
# máquina gratuita da Oracle Cloud (Ampere A1, ARM). Pode ser executado de novo sem risco.
#
# Uso, na pasta do projeto, dentro do servidor:
#   sudo bash deploy/install.sh aulas.seudominio.com.br
set -euo pipefail

DOMAIN="${1:-}"
if [[ -z "$DOMAIN" ]]; then
  echo "Uso: sudo bash deploy/install.sh <domínio>   (ex.: aulas.seudominio.com.br)" >&2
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
open_port tcp 80   # HTTP (emissão do certificado e redirecionamento)
open_port tcp 443       # HTTPS: app, API e sinalização da voz e do vídeo
open_port udp 7882:7883 # voz e vídeo
open_port tcp 7882:7883 # voz e vídeo em redes que bloqueiam UDP
command -v netfilter-persistent >/dev/null 2>&1 || apt-get install -y -q iptables-persistent
netfilter-persistent save

echo "==> 3/4 Configuração e segredos (deploy/.env, criados só na primeira vez)"
if [[ ! -f .env ]]; then
  umask 077
  cat > .env <<EOF
DOMAIN=$DOMAIN
SESSION_SECRET=$(openssl rand -hex 32)
POSTGRES_PASSWORD=$(openssl rand -hex 24)
# Voz e vídeo usam o IP do domínio. Só defina se o servidor tiver outro IP público.
# MEDIA_ANNOUNCED_IP=
# Site publicado na Vercel: o endereço dele (vários? separe por vírgula). Guia: docs/07-site-na-vercel.md
# CORS_ORIGIN=https://meetnovera.vercel.app
EOF
  umask 022
else
  sed -i "s|^DOMAIN=.*|DOMAIN=$DOMAIN|" .env
fi
mkdir -p feed
[[ -f feed/novera-feed.json ]] || cp novera-feed.example.json feed/novera-feed.json
# Artes dos eventos de exemplo (não sobrescreve as que a equipe já trocou).
for img in feed-imagens-exemplo/*; do
  [[ -f "feed/$(basename "$img")" ]] || cp "$img" feed/
done

# A voz e o vídeo anunciam o IP do domínio: avisa se o DNS ainda não aponta para cá.
if ! getent ahostsv4 "$DOMAIN" >/dev/null 2>&1; then
  echo "AVISO: $DOMAIN ainda não resolve para um IP. Crie o registro DNS (tipo A) e rode este script de novo;"
  echo "       sem isso, o HTTPS não é emitido e a voz e o vídeo ficam desligados."
fi

echo "==> 4/4 Construindo e iniciando (a primeira vez leva alguns minutos)"
docker compose up -d --build

echo
echo "Pronto: https://$DOMAIN"
echo "O certificado HTTPS é emitido no primeiro acesso (até 1 minuto)."
echo "Eventos e comunicados: edite deploy/feed/novera-feed.json (aparece nas salas em até 2 minutos, sem reiniciar)."
