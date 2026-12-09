# Imagens da plataforma para o servidor de produção.
# Funciona em ARM64 (Oracle Cloud Always Free) e em x86; é construída no próprio servidor.
#   alvo "server": API HTTP + tempo real + voz e vídeo (Node.js com mediasoup)
#   alvo "web":    Caddy com HTTPS automático servindo o app React
#
# Base Debian (e não Alpine): o processo de mídia do mediasoup vem pré-compilado para glibc.

FROM node:22-bookworm-slim AS build
WORKDIR /app
# python3/make/g++ só são usados se o binário pré-compilado do mediasoup não puder ser baixado.
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates python3 python3-pip make g++ \
  && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
RUN npm ci
COPY packages packages
COPY apps apps
RUN npx prisma generate --schema apps/server/prisma/schema.prisma \
  && npm run build -w @novera/web \
  && npm run build -w @novera/server

FROM node:22-bookworm-slim AS server
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production
WORKDIR /app
# node_modules traz o cliente Prisma gerado, a CLI das migrações e o processo de mídia (mediasoup).
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/apps/server/package.json apps/server/
COPY --from=build /app/apps/server/prisma apps/server/prisma
COPY --from=build /app/apps/server/dist apps/server/dist
WORKDIR /app/apps/server
USER node
# Aplica migrações pendentes do banco e sobe o servidor.
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/index.js"]

FROM caddy:2-alpine AS web
COPY --from=build /app/apps/web/dist /srv
