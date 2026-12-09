-- CreateEnum
CREATE TYPE "RoomStatus" AS ENUM ('OPEN', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "tipo_de_aviso" AS ENUM ('evento', 'comunicado', 'novidade');

-- CreateTable
CREATE TABLE "Room" (
    "id" TEXT NOT NULL,
    "code" VARCHAR(9) NOT NULL,
    "title" VARCHAR(80) NOT NULL,
    "hostKeyHash" CHAR(64) NOT NULL,
    "hostIdentity" VARCHAR(64),
    "maxParticipants" INTEGER NOT NULL DEFAULT 51,
    "boardOpenToAllDefault" BOOLEAN NOT NULL DEFAULT false,
    "themeId" VARCHAR(40),
    "status" "RoomStatus" NOT NULL DEFAULT 'OPEN',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Room_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Schedule" (
    "id" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "durationMin" INTEGER NOT NULL DEFAULT 60,
    "timezone" VARCHAR(64) NOT NULL DEFAULT 'America/Sao_Paulo',
    "title" VARCHAR(80),
    "canceledAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Schedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "eventos_e_comunicados" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "tipo" "tipo_de_aviso" NOT NULL,
    "titulo" VARCHAR(120) NOT NULL,
    "resumo" VARCHAR(280),
    "link" VARCHAR(2048) NOT NULL,
    "arte" VARCHAR(300),
    "inicio" TIMESTAMPTZ(3),
    "fim" TIMESTAMPTZ(3),
    "publicado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expira_em" TIMESTAMPTZ(3),
    "prioridade" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "eventos_e_comunicados_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Room_code_key" ON "Room"("code");

-- CreateIndex
CREATE INDEX "Schedule_roomId_startsAt_idx" ON "Schedule"("roomId", "startsAt");

-- CreateIndex
CREATE INDEX "Schedule_startsAt_idx" ON "Schedule"("startsAt");

-- CreateIndex
CREATE INDEX "eventos_e_comunicados_ativo_publicado_em_idx" ON "eventos_e_comunicados"("ativo", "publicado_em");

-- AddForeignKey
ALTER TABLE "Schedule" ADD CONSTRAINT "Schedule_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Proteção na Supabase: as tabelas ficam fechadas para a API pública da Supabase
-- (REST e GraphQL). Só o servidor das aulas, que conecta como dono das tabelas, lê e grava;
-- o painel da Supabase continua editando normalmente.
ALTER TABLE "Room" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Schedule" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "eventos_e_comunicados" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "_prisma_migrations" ENABLE ROW LEVEL SECURITY;

-- Horário de Brasília como padrão do banco: no painel da Supabase as datas aparecem e são
-- digitadas no horário de Brasília. O servidor não depende disso (sempre usa fuso explícito).
DO $$
BEGIN
  EXECUTE format('ALTER DATABASE %I SET timezone TO %L', current_database(), 'America/Sao_Paulo');
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'Sem permissão para mudar o fuso do banco: digite os horários com -03 no final.';
END $$;

-- Eventos da Novera. As artes ficam no bucket público "eventos" do Storage da Supabase.
-- Datas e links reais: a equipe completa no painel (Table Editor).
INSERT INTO "eventos_e_comunicados" ("tipo", "titulo", "resumo", "link", "arte", "publicado_em", "prioridade") VALUES
  ('evento', 'Desafio dos 21 dias', 'Desafio de inglês · 100% online.', 'https://novera.example/eventos/desafio-21-dias', 'desafio-21-dias.png', '2026-12-09 08:00:00-03', 2),
  ('evento', 'Reserva antecipada 2027', NULL, 'https://novera.example/eventos/reserva-antecipada-2027', 'reserva-antecipada-2027.png', '2026-12-09 08:01:00-03', 1),
  ('evento', 'English Movie Night', NULL, 'https://novera.example/eventos/english-movie-night', 'english-movie-night.png', '2026-12-09 08:02:00-03', 0);
