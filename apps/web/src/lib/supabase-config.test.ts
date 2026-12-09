import { describe, expect, it } from 'vitest';
import { supabaseSettings } from './supabase-config';

const URL_OK = 'https://abcdefghijklmnopqrst.supabase.co';
const jwt = (payload: object) => `xx.${btoa(JSON.stringify(payload)).replace(/=+$/, '')}.yy`;

describe('configuração da Supabase no site', () => {
  it('sem variáveis, o site fica sem Supabase', () => {
    expect(supabaseSettings({})).toBeNull();
    expect(supabaseSettings({ NEXT_PUBLIC_SUPABASE_URL: ' ', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '' })).toBeNull();
  });

  it('aceita a chave publicável e normaliza o endereço', () => {
    expect(
      supabaseSettings({ NEXT_PUBLIC_SUPABASE_URL: `${URL_OK}/`, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: ' sb_publishable_abc ' }),
    ).toEqual({ url: URL_OK, key: 'sb_publishable_abc' });
  });

  it('aceita a antiga chave anon', () => {
    const key = jwt({ role: 'anon' });
    expect(supabaseSettings({ NEXT_PUBLIC_SUPABASE_URL: URL_OK, NEXT_PUBLIC_SUPABASE_ANON_KEY: key })?.key).toBe(key);
  });

  it('recusa a chave secreta e a service_role', () => {
    expect(() =>
      supabaseSettings({ NEXT_PUBLIC_SUPABASE_URL: URL_OK, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_abc' }),
    ).toThrow(/chave secreta/);
    expect(() =>
      supabaseSettings({ NEXT_PUBLIC_SUPABASE_URL: URL_OK, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: jwt({ role: 'service_role' }) }),
    ).toThrow(/chave secreta/);
  });

  it('explica o que falta ou está errado', () => {
    expect(() => supabaseSettings({ NEXT_PUBLIC_SUPABASE_URL: URL_OK })).toThrow(/Falta NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY/);
    expect(() => supabaseSettings({ NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_abc' })).toThrow(/Falta NEXT_PUBLIC_SUPABASE_URL/);
    expect(() =>
      supabaseSettings({ NEXT_PUBLIC_SUPABASE_URL: 'http://x.supabase.co', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_abc' }),
    ).toThrow(/https/);
  });
});
