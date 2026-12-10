#!/usr/bin/env node
/**
 * Gera deploy/supabase-tabelas.sql: todas as migrações do Prisma num arquivo só, para colar
 * no SQL Editor da Supabase e clicar em Run. Não precisa de senha nem de terminal.
 *
 * O arquivo também grava o histórico do Prisma (_prisma_migrations) do mesmo jeito que o
 * "prisma migrate deploy" grava. Assim, quando o servidor das aulas ligar, ele vê que as
 * migrações já foram aplicadas e não tenta criar as tabelas de novo.
 *
 * Uso, na pasta do projeto:  npm run supabase:sql
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const serverDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const migrationsDir = join(serverDir, 'prisma', 'migrations');
export const OUTPUT = join(serverDir, '..', '..', 'deploy', 'supabase-tabelas.sql');

/** Migrações em ordem, com o texto em fim de linha LF (como no GitHub e no servidor Linux). */
export function readMigrations() {
  return readdirSync(migrationsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort()
    .map((name) => {
      const sql = readFileSync(join(migrationsDir, name, 'migration.sql'), 'utf8').replace(/\r\n/g, '\n');
      // Mesma soma que o Prisma grava em _prisma_migrations.checksum.
      const checksum = createHash('sha256').update(sql).digest('hex');
      return { name, sql, checksum };
    });
}

export function buildSql(migrations = readMigrations()) {
  const header = `-- Novera Aulas: criar as tabelas na Supabase pelo SQL Editor.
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
`;
  const body = migrations
    .map(
      (m) => `
-- ============================================================================
-- Migração ${m.name}
-- ============================================================================
${m.sql.trimEnd()}

INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "started_at", "applied_steps_count")
VALUES (gen_random_uuid()::text, '${m.checksum}', now(), '${m.name}', now(), 1);
`,
    )
    .join('');
  return `${header}${body}`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  writeFileSync(OUTPUT, buildSql());
  console.log(`Pronto: ${OUTPUT}`);
}
