import { afterEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('./supabase', () => ({ supabase: { rpc }, SUPABASE_URL: 'https://abcdefghijklmnopqrst.supabase.co' }));

const { api, ApiRequestError, ServerOfflineError } = await import('./api');

const SALA = {
  code: 'K7P2-9QXM',
  title: 'Aula Novera',
  createdAt: '2026-12-09T17:00:00.000Z',
  scheduledFor: null,
  durationMin: null,
  timezone: null,
};

function respond(body: string, status = 200, type = 'text/html') {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status, headers: { 'content-type': type } })));
}

afterEach(() => {
  vi.unstubAllGlobals();
  rpc.mockReset();
});

describe('salas com e sem o servidor das aulas', () => {
  it('sem servidor (a Vercel devolve a página do site), cria a sala na Supabase', async () => {
    respond('<!doctype html><html></html>');
    rpc.mockResolvedValueOnce({ data: SALA, error: null });
    const room = await api.createRoom({});
    expect(room.code).toBe('K7P2-9QXM');
    expect(rpc).toHaveBeenCalledWith('criar_sala', expect.objectContaining({ chave_hash: expect.stringMatching(/^[0-9a-f]{64}$/) }));
  });

  it('a Vercel recusando o envio (405 sem JSON) também conta como servidor fora do ar', async () => {
    respond('Method Not Allowed', 405, 'text/plain');
    rpc.mockResolvedValueOnce({ data: SALA, error: null });
    expect((await api.getRoom('K7P2-9QXM')).title).toBe('Aula Novera');
  });

  it('com o servidor no ar, usa o servidor e não a Supabase', async () => {
    respond(JSON.stringify({ error: 'NOT_FOUND', message: 'Sala não encontrada. Confira o código.' }), 404, 'application/json');
    const err = await api.getRoom('AAAA-BBBB').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiRequestError);
    expect((err as InstanceType<typeof ApiRequestError>).status).toBe(404);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('entrar na aula sem servidor avisa que ele não está no ar', async () => {
    respond('<!doctype html><html></html>');
    const err = await api.joinRoom('K7P2-9QXM', { name: 'Ana', clientId: 'abcdefghijklmnop' }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ServerOfflineError);
    expect((err as InstanceType<typeof ServerOfflineError>).reason).toBe('fora-do-ar');
    expect(rpc).not.toHaveBeenCalled();
  });
});
