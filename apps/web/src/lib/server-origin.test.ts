import { describe, expect, it } from 'vitest';
import { serverOrigin } from './server-origin';

describe('endereço do servidor (VITE_SERVER_URL)', () => {
  it('vazio: mesmo endereço do site', () => {
    expect(serverOrigin(undefined)).toBe('');
    expect(serverOrigin('  ')).toBe('');
  });

  it('aceita o domínio com ou sem barra no final', () => {
    expect(serverOrigin('https://aulas.novera.example')).toBe('https://aulas.novera.example');
    expect(serverOrigin(' https://aulas.novera.example/ ')).toBe('https://aulas.novera.example');
    expect(serverOrigin('http://localhost:4000')).toBe('http://localhost:4000');
  });

  it('recusa endereço sem HTTPS, com caminho ou mal escrito', () => {
    expect(() => serverOrigin('http://aulas.novera.example')).toThrow(/https/);
    expect(() => serverOrigin('https://aulas.novera.example/api')).toThrow(/sem caminho/);
    expect(() => serverOrigin('aulas.novera.example')).toThrow(/inválido/);
  });
});
