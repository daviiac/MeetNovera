-- Novera Aulas: criar as tabelas na Supabase pelo SQL Editor.
-- Gerado por "npm run supabase:sql" a partir de apps/server/prisma/migrations. Não edite à mão.
--
-- Como usar: Supabase > SQL Editor > New query > cole este arquivo inteiro > Run.
-- Roda tudo de uma vez: se algo falhar, nada fica pela metade.

-- Já rodou antes? Então para aqui sem mudar nada.
DO $$
BEGIN
  IF to_regclass('public._prisma_migrations') IS NOT NULL THEN
    RAISE EXCEPTION 'As tabelas do Novera Aulas já existem. Não precisa rodar de novo.';
  END IF;
END $$;

-- Histórico do Prisma (igual ao que o "prisma migrate deploy" cria).
CREATE TABLE "_prisma_migrations" (
    "id"                    VARCHAR(36) PRIMARY KEY NOT NULL,
    "checksum"              VARCHAR(64) NOT NULL,
    "finished_at"           TIMESTAMPTZ,
    "migration_name"        VARCHAR(255) NOT NULL,
    "logs"                  TEXT,
    "rolled_back_at"        TIMESTAMPTZ,
    "started_at"            TIMESTAMPTZ NOT NULL DEFAULT now(),
    "applied_steps_count"   INTEGER NOT NULL DEFAULT 0
);

-- ============================================================================
-- Migração 0001_init
-- ============================================================================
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

INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "started_at", "applied_steps_count")
VALUES (gen_random_uuid()::text, '75ae355097301eec4ed058e97bf5bb4c8ee8c3201f3f52b6c0e370051800ffd9', now(), '0001_init', now(), 1);

-- ============================================================================
-- Migração 0002_site_le_eventos
-- ============================================================================
-- O site (na Vercel) lê os eventos e comunicados direto da Supabase, com a chave publicável
-- (papel "anon"; "authenticated" fica igual para quando houver login).
-- Só esta tabela é liberada, só para leitura e só nas linhas ativas. Salas, agenda e o
-- histórico das migrações continuam fechados: só o servidor das aulas (dono do banco) acessa.
-- Fora da Supabase (Postgres local de desenvolvimento) esses papéis não existem e nada muda.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
     AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE public."Room", public."Schedule", public."_prisma_migrations" FROM anon, authenticated;

    REVOKE ALL ON TABLE public."eventos_e_comunicados" FROM anon, authenticated;
    GRANT SELECT ON TABLE public."eventos_e_comunicados" TO anon, authenticated;

    DROP POLICY IF EXISTS "site_le_eventos_ativos" ON public."eventos_e_comunicados";
    CREATE POLICY "site_le_eventos_ativos" ON public."eventos_e_comunicados"
      FOR SELECT
      TO anon, authenticated
      USING ("ativo" = true);
  END IF;
END $$;

INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "started_at", "applied_steps_count")
VALUES (gen_random_uuid()::text, '0c58dae37849823b7f25df3a29bf790307a267b85b1d2ce7ea51bef1e06e216c', now(), '0002_site_le_eventos', now(), 1);

-- ============================================================================
-- Migração 0003_site_cria_salas
-- ============================================================================
-- O site (Vercel) cria e consulta salas direto na Supabase, com a chave publicável,
-- quando o servidor das aulas não está no ar. A aula ao vivo continua no servidor das aulas,
-- que lê estas mesmas tabelas.
--
-- As tabelas "Room" e "Schedule" continuam fechadas para a chave publicável. O site só
-- consegue chamar as duas funções abaixo:
--   criar_sala: confere tudo antes de gravar e grava só uma sala nova (e a agenda dela);
--   ver_sala:   devolve só os dados públicos da sala (nunca o resumo da chave de anfitrião).
-- Elas rodam com as permissões do dono das tabelas (SECURITY DEFINER) justamente para que
-- a chave publicável não precise de permissão de escrita nas tabelas. Nenhum dado de aluno
-- passa por aqui.

CREATE OR REPLACE FUNCTION public.criar_sala(
  codigo text,
  chave_hash text,
  titulo text DEFAULT NULL,
  inicio timestamptz DEFAULT NULL,
  duracao_min integer DEFAULT NULL,
  fuso text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  sala_id text := gen_random_uuid()::text;
  nome text := coalesce(nullif(btrim(titulo), ''), 'Aula Novera');
  duracao integer := coalesce(duracao_min, 60);
  zona text := coalesce(nullif(btrim(fuso), ''), 'America/Sao_Paulo');
  criada timestamptz;
BEGIN
  IF codigo IS NULL OR codigo !~ '^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$' THEN
    RAISE EXCEPTION 'Código de sala inválido.';
  END IF;
  IF chave_hash IS NULL OR chave_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Chave da sala inválida.';
  END IF;
  IF char_length(nome) > 80 THEN
    RAISE EXCEPTION 'O título pode ter até 80 caracteres.';
  END IF;
  IF inicio IS NOT NULL THEN
    IF inicio < now() - interval '5 minutes' THEN
      RAISE EXCEPTION 'O horário agendado já passou.';
    END IF;
    IF inicio > now() + interval '2 years' THEN
      RAISE EXCEPTION 'Escolha uma data nos próximos dois anos.';
    END IF;
    IF duracao < 15 OR duracao > 480 THEN
      RAISE EXCEPTION 'A duração deve ficar entre 15 minutos e 8 horas.';
    END IF;
    IF char_length(zona) > 64 THEN
      RAISE EXCEPTION 'Fuso horário inválido.';
    END IF;
  END IF;

  -- Freio contra abuso: a criação de salas é aberta (não há login), então limitamos
  -- quantas salas podem nascer por minuto no total.
  IF (SELECT count(*) FROM public."Room" AS r WHERE r."createdAt" > now() - interval '1 minute') >= 30 THEN
    RAISE EXCEPTION 'Muitas salas foram criadas agora. Tente de novo em um minuto.';
  END IF;

  INSERT INTO public."Room" ("id", "code", "title", "hostKeyHash", "updatedAt")
  VALUES (sala_id, codigo, nome, chave_hash, now())
  ON CONFLICT ("code") DO NOTHING
  RETURNING "createdAt" INTO criada;

  -- Código já usado por outra sala: o site sorteia outro e tenta de novo.
  IF criada IS NULL THEN
    RETURN NULL;
  END IF;

  IF inicio IS NOT NULL THEN
    INSERT INTO public."Schedule" ("id", "roomId", "startsAt", "durationMin", "timezone")
    VALUES (gen_random_uuid()::text, sala_id, inicio, duracao, zona);
  END IF;

  RETURN jsonb_build_object(
    'code', codigo,
    'title', nome,
    'createdAt', criada,
    'scheduledFor', inicio,
    'durationMin', CASE WHEN inicio IS NULL THEN NULL ELSE duracao END,
    'timezone', CASE WHEN inicio IS NULL THEN NULL ELSE zona END
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.ver_sala(codigo text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'code', r."code",
    'title', r."title",
    'createdAt', r."createdAt",
    'scheduledFor', s."startsAt",
    'durationMin', s."durationMin",
    'timezone', s."timezone"
  )
  FROM public."Room" AS r
  LEFT JOIN LATERAL (
    SELECT x."startsAt", x."durationMin", x."timezone"
    FROM public."Schedule" AS x
    WHERE x."roomId" = r."id" AND x."canceledAt" IS NULL
    ORDER BY x."startsAt" ASC
    LIMIT 1
  ) AS s ON true
  WHERE r."code" = codigo;
$$;

-- Ninguém chama as funções por padrão; na Supabase, só a chave publicável (anon) e
-- usuários logados (authenticated, para o futuro) podem chamá-las.
REVOKE ALL ON FUNCTION public.criar_sala(text, text, text, timestamptz, integer, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ver_sala(text) FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
     AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION public.criar_sala(text, text, text, timestamptz, integer, text) TO anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.ver_sala(text) TO anon, authenticated;
  END IF;
END $$;

-- Avisa a API da Supabase para enxergar as funções novas na hora.
NOTIFY pgrst, 'reload schema';

INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "started_at", "applied_steps_count")
VALUES (gen_random_uuid()::text, '1dea878864c93c45dec5f8d3ca3cff64b9281b31aa9d14e773cbe94d84ee3579', now(), '0003_site_cria_salas', now(), 1);
