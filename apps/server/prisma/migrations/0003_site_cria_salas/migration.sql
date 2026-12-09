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
