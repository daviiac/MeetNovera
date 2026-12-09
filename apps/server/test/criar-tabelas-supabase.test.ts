import { describe, expect, it } from 'vitest';
// @ts-expect-error script em JavaScript puro, sem tipos
import { connectionProblem } from '../scripts/criar-tabelas-supabase.mjs';

const POOLER = 'postgresql://postgres.abcdefghijklmnopqrst:Senha123@aws-0-sa-east-1.pooler.supabase.com:5432/postgres';

describe('connection string para criar as tabelas', () => {
  it('aceita a do Session pooler', () => {
    expect(connectionProblem(POOLER)).toBeNull();
  });

  it('explica o que está errado', () => {
    expect(connectionProblem('mysql://x')).toMatch(/postgresql/);
    expect(connectionProblem(POOLER.replace('Senha123', '[YOUR-PASSWORD]'))).toMatch(/YOUR-PASSWORD/);
    expect(connectionProblem('postgresql://postgres:Senha123@db.abcdefghijklmnopqrst.supabase.co:5432/postgres')).toMatch(/Session pooler/);
    expect(connectionProblem(POOLER.replace(':5432/', ':6543/'))).toMatch(/Transaction pooler/);
    expect(connectionProblem(POOLER.replace(':Senha123', ''))).toMatch(/senha/);
  });
});
