import { describe, expect, it } from 'vitest';
// @ts-expect-error script em JavaScript puro, sem tipos
import { cleanPasted, connectionProblem, masked, needsPassword, normalized, withConnectTimeout, withPassword } from '../scripts/criar-tabelas-supabase.mjs';

const POOLER = 'postgresql://postgres.abcdefghijklmnopqrst:Senha123@aws-0-sa-east-1.pooler.supabase.com:5432/postgres';
const DO_PAINEL = POOLER.replace('Senha123', '[YOUR-PASSWORD]');

describe('connection string para criar as tabelas', () => {
  it('aceita a do Session pooler', () => {
    expect(connectionProblem(POOLER)).toBeNull();
  });

  it('explica o que está errado', () => {
    expect(connectionProblem('mysql://x')).toMatch(/postgresql/);
    expect(connectionProblem(DO_PAINEL)).toMatch(/YOUR-PASSWORD/);
    expect(connectionProblem('postgresql://postgres:Senha123@db.abcdefghijklmnopqrst.supabase.co:5432/postgres')).toMatch(/Session pooler/);
    expect(connectionProblem(POOLER.replace(':5432/', ':6543/'))).toMatch(/Transaction pooler/);
    expect(connectionProblem(POOLER.replace(':Senha123', ''))).toMatch(/senha/);
  });

  it('limpa o que vem junto ao colar', () => {
    expect(cleanPasted(`\x1b[200~${DO_PAINEL}\x1b[201~`)).toBe(DO_PAINEL);
    expect(cleanPasted(`DATABASE_URL="${DO_PAINEL}"`)).toBe(DO_PAINEL);
    expect(cleanPasted(`  '${DO_PAINEL}'\r\n`)).toBe(DO_PAINEL);
    expect(cleanPasted('\x1b[200~\x1b[201~')).toBe('');
  });

  it('pede a senha quando a string veio do painel e aceita senha com símbolos', () => {
    expect(needsPassword(DO_PAINEL)).toBe(true);
    expect(needsPassword(POOLER.replace(':Senha123', ''))).toBe(true);
    expect(needsPassword(POOLER)).toBe(false);

    const pronta = withPassword(DO_PAINEL, 'S@nha#1/x?');
    expect(connectionProblem(pronta)).toBeNull();
    expect(decodeURIComponent(new URL(pronta).password)).toBe('S@nha#1/x?');
    expect(new URL(pronta).hostname).toBe('aws-0-sa-east-1.pooler.supabase.com');
    expect(decodeURIComponent(new URL(withPassword(POOLER.replace(':Senha123', ''), 'Abc123')).password)).toBe('Abc123');
  });

  it('troca uma senha antiga que veio no texto colado', () => {
    expect(decodeURIComponent(new URL(withPassword(POOLER, 'NovaSenha9')).password)).toBe('NovaSenha9');
  });

  it('dá mais tempo para conectar, sem mexer no resto', () => {
    const url = new URL(withConnectTimeout(POOLER));
    expect(url.searchParams.get('connect_timeout')).toBe('30');
    expect(url.password).toBe('Senha123');
    expect(url.host).toBe('aws-0-sa-east-1.pooler.supabase.com:5432');
    expect(new URL(withConnectTimeout(`${POOLER}?connect_timeout=60`)).searchParams.get('connect_timeout')).toBe('60');
  });

  it('aceita senha com símbolos colada dentro do texto, sem quebrar', () => {
    const colada = POOLER.replace('Senha123', 'Ab1@#/?x');
    expect(needsPassword(colada)).toBe(false);
    const pronta = normalized(colada);
    expect(connectionProblem(pronta)).toBeNull();
    expect(decodeURIComponent(new URL(pronta).password)).toBe('Ab1@#/?x');
    expect(new URL(pronta).host).toBe('aws-0-sa-east-1.pooler.supabase.com:5432');
    expect(masked(colada)).not.toContain('Ab1');
    expect(decodeURIComponent(new URL(withPassword(colada, 'Nova9')).password)).toBe('Nova9');
  });

  it('mostra o endereço sem a senha', () => {
    expect(masked(POOLER)).toBe('postgresql://postgres.abcdefghijklmnopqrst:****@aws-0-sa-east-1.pooler.supabase.com:5432/postgres');
  });
});
