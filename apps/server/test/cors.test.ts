import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { loadConfig, parseCorsOrigins } from '../src/config';

describe('site em outro endereço (Vercel)', () => {
  it('CORS_ORIGIN aceita uma lista e barra no final', () => {
    expect(parseCorsOrigins(undefined)).toBe(false);
    expect(parseCorsOrigins(' ')).toBe(false);
    expect(parseCorsOrigins('https://meetnovera.vercel.app/, https://aulas.novera.example')).toEqual([
      'https://meetnovera.vercel.app',
      'https://aulas.novera.example',
    ]);
    expect(() => parseCorsOrigins('meetnovera.vercel.app')).toThrow(/CORS_ORIGIN/);
  });

  it('libera o endereço do site cadastrado, e só ele', async () => {
    const site = 'https://meetnovera.vercel.app';
    const { app } = await buildApp(loadConfig({ NODE_ENV: 'test', CORS_ORIGIN: `${site}/` }));
    const preflight = (origin: string) =>
      app.inject({
        method: 'OPTIONS',
        url: '/api/rooms',
        headers: { origin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type' },
      });

    const allowed = await preflight(site);
    expect(allowed.statusCode).toBe(204);
    expect(allowed.headers['access-control-allow-origin']).toBe(site);
    expect((await preflight('https://outro.site')).headers['access-control-allow-origin']).toBeUndefined();

    const feed = await app.inject({ url: '/api/novera/feed', headers: { origin: site } });
    expect(feed.statusCode).toBe(200);
    expect(feed.headers['access-control-allow-origin']).toBe(site);
    await app.close();
  });
});
