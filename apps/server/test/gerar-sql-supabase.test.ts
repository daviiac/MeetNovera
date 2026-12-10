import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error script em JavaScript puro, sem tipos
import { buildSql, OUTPUT, readMigrations } from '../scripts/gerar-sql-supabase.mjs';

type Migration = { name: string; sql: string; checksum: string };

describe('SQL para o SQL Editor da Supabase', () => {
  it('está em dia com as migrações (rode "npm run supabase:sql" se falhar)', () => {
    const file = readFileSync(OUTPUT, 'utf8').replace(/\r\n/g, '\n');
    expect(file).toBe(buildSql());
  });

  it('cria o histórico antes das migrações e registra cada uma, em ordem', () => {
    const sql: string = buildSql();
    const migrations: Migration[] = readMigrations();
    expect(migrations.map((m) => m.name)).toEqual([...migrations.map((m) => m.name)].sort());
    expect(migrations.length).toBeGreaterThanOrEqual(3);

    let last = sql.indexOf('CREATE TABLE "_prisma_migrations"');
    expect(last).toBeGreaterThan(-1);
    for (const m of migrations) {
      const at = sql.indexOf(`'${m.checksum}', now(), '${m.name}'`);
      expect(at).toBeGreaterThan(last);
      last = at;
    }
  });

  it('não roda duas vezes', () => {
    expect(buildSql()).toMatch(/to_regclass\('public\._prisma_migrations'\) IS NOT NULL THEN\s+RAISE EXCEPTION/);
  });
});
