import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { ROOM_CODE_PATTERN } from '@novera/shared';
import { ApiRequestError } from './api-errors';
import { createRoomInSupabase, getRoomFromSupabase, newHostKey, sha256Hex } from './supabase-rooms';

type RpcResult = { data: unknown; error: { code?: string; message: string } | null };

function fakeClient(...results: RpcResult[]) {
  const rpc = vi.fn(async () => results.shift() ?? { data: null, error: null });
  return { client: { rpc } as unknown as SupabaseClient, rpc };
}

const SALA = {
  code: 'K7P2-9QXM',
  title: 'Revisão de Química',
  createdAt: '2026-12-09T14:00:00.123-03:00',
  scheduledFor: '2026-12-10T19:00:00-03:00',
  durationMin: 90,
  timezone: 'America/Sao_Paulo',
};

describe('salas direto na Supabase', () => {
  it('gera a chave no formato do servidor e manda só o resumo dela', async () => {
    const key = newHostKey();
    expect(key).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(await sha256Hex(key)).toBe(createHash('sha256').update(key).digest('hex'));
  });

  it('cria a sala, sorteando outro código quando o primeiro já existe', async () => {
    const { client, rpc } = fakeClient({ data: null, error: null }, { data: SALA, error: null });
    const room = await createRoomInSupabase(client, {
      title: ' Revisão de Química ',
      scheduledFor: '2026-12-10T22:00:00.000Z',
      durationMin: 90,
      timezone: 'America/Sao_Paulo',
    });

    expect(rpc).toHaveBeenCalledTimes(2);
    const calls = rpc.mock.calls as unknown as [string, Record<string, unknown>][];
    const [fn, args] = calls[1]!;
    expect(fn).toBe('criar_sala');
    expect(args.codigo).toMatch(ROOM_CODE_PATTERN);
    expect(args).toMatchObject({ titulo: 'Revisão de Química', inicio: '2026-12-10T22:00:00.000Z', duracao_min: 90, fuso: 'America/Sao_Paulo' });
    // A chave fica só no navegador; o banco recebe o resumo dela.
    expect(args.chave_hash).toBe(createHash('sha256').update(room.hostKey).digest('hex'));
    expect(JSON.stringify(calls)).not.toContain(room.hostKey);

    expect(room).toEqual({
      code: 'K7P2-9QXM',
      title: 'Revisão de Química',
      hostKey: room.hostKey,
      scheduledFor: '2026-12-10T22:00:00.000Z',
      durationMin: 90,
      timezone: 'America/Sao_Paulo',
    });
  });

  it('sala imediata não manda agenda', async () => {
    const { client, rpc } = fakeClient({ data: { ...SALA, title: 'Aula Novera', scheduledFor: null, durationMin: null, timezone: null }, error: null });
    await createRoomInSupabase(client, {});
    const calls = rpc.mock.calls as unknown as [string, Record<string, unknown>][];
    expect(calls[0]![1]).toMatchObject({ titulo: null, inicio: null, duracao_min: null, fuso: null });
  });

  it('mostra a mensagem do banco e avisa quando as tabelas ainda não existem', async () => {
    const passou = fakeClient({ data: null, error: { code: 'P0001', message: 'O horário agendado já passou.' } });
    await expect(createRoomInSupabase(passou.client, {})).rejects.toThrow('O horário agendado já passou.');

    const semTabelas = fakeClient({ data: null, error: { code: 'PGRST202', message: 'Could not find the function public.criar_sala' } });
    await expect(createRoomInSupabase(semTabelas.client, {})).rejects.toThrow('O banco das salas ainda não está pronto');
  });

  it('consulta a sala sem expor nada além dos dados públicos', async () => {
    const { client, rpc } = fakeClient({ data: SALA, error: null });
    expect(await getRoomFromSupabase(client, 'K7P2-9QXM')).toEqual({
      code: 'K7P2-9QXM',
      title: 'Revisão de Química',
      createdAt: '2026-12-09T17:00:00.123Z',
      scheduledFor: '2026-12-10T22:00:00.000Z',
      durationMin: 90,
      timezone: 'America/Sao_Paulo',
      participantCount: 0,
      capacity: 51,
    });
    expect(rpc).toHaveBeenCalledWith('ver_sala', { codigo: 'K7P2-9QXM' });
  });

  it('sala que não existe vira "não encontrada"', async () => {
    const { client } = fakeClient({ data: null, error: null });
    const err = await getRoomFromSupabase(client, 'AAAA-BBBB').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiRequestError);
    expect((err as ApiRequestError).status).toBe(404);
  });
});
