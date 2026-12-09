import { describe, expect, it } from 'vitest';
import { bestGrid, pageCapacity } from './gridLayout';

describe('grade de vídeos', () => {
  it('um participante ocupa a área limitada pela proporção 16:9', () => {
    const g = bestGrid(1, 1600, 900, 0);
    expect(g).toMatchObject({ cols: 1, rows: 1, tileWidth: 1600, tileHeight: 900 });
  });

  it('quatro participantes em tela larga viram 2×2', () => {
    expect(bestGrid(4, 1600, 900, 0)).toMatchObject({ cols: 2, rows: 2 });
  });

  it('a página tem no máximo 25 tiles em telas grandes', () => {
    expect(pageCapacity(2400, 1350)).toBe(25);
  });

  it('telas pequenas mostram menos tiles por página', () => {
    const phone = pageCapacity(360, 640);
    expect(phone).toBeGreaterThanOrEqual(1);
    expect(phone).toBeLessThan(6);
  });
});
