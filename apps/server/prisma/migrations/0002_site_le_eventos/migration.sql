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
