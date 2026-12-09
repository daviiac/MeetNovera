import type {
  ApiError,
  CreateRoomRequest,
  CreateRoomResponse,
  JoinRoomRequest,
  JoinRoomResponse,
  NoveraFeed,
  RoomInfoResponse,
} from '@novera/shared';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ApiRequestError, ServerOfflineError } from './api-errors';
import { serverUrl } from './server-url';

export { ApiRequestError, ServerOfflineError } from './api-errors';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(serverUrl(path), {
      ...init,
      // Só pedidos com corpo levam content-type: assim as consultas (GET) não exigem a
      // checagem extra do navegador quando o servidor fica em outro endereço (site na Vercel).
      headers: init?.body ? { 'content-type': 'application/json', ...init.headers } : init?.headers,
    });
  } catch {
    throw new ServerOfflineError('sem-conexao', 'Sem conexão com o servidor. Verifique sua internet.');
  }
  const body = await res.json().catch(() => null);
  // Resposta sem JSON = quem respondeu não é o servidor das aulas: o site na Vercel sem
  // VITE_SERVER_URL, um endereço provisório ou o servidor desligado atrás do proxy.
  if (body === null) {
    throw new ServerOfflineError('fora-do-ar', 'O servidor das aulas ainda não está no ar. Tente mais tarde.');
  }
  if (!res.ok) {
    const err = body as ApiError;
    throw new ApiRequestError(res.status, err.error ?? 'INTERNAL', err.message ?? 'Algo deu errado. Tente novamente.');
  }
  return body as T;
}

type SupabaseRooms = typeof import('./supabase-rooms');

/**
 * Salas: primeiro o servidor das aulas (ele sabe quem está na sala). Se ele não responder,
 * direto na Supabase, que guarda as mesmas salas. O cliente da Supabase só é baixado nesse caso.
 */
async function serverOrSupabase<T>(
  fromServer: () => Promise<T>,
  fromSupabase: (client: SupabaseClient, rooms: SupabaseRooms) => Promise<T>,
): Promise<T> {
  try {
    return await fromServer();
  } catch (err) {
    if (!(err instanceof ServerOfflineError)) throw err;
    const { supabase } = await import('./supabase');
    if (!supabase) throw err;
    return fromSupabase(supabase, await import('./supabase-rooms'));
  }
}

export const api = {
  createRoom: (input: CreateRoomRequest) =>
    serverOrSupabase(
      () => request<CreateRoomResponse>('/api/rooms', { method: 'POST', body: JSON.stringify(input) }),
      (client, rooms) => rooms.createRoomInSupabase(client, input),
    ),
  getRoom: (code: string) =>
    serverOrSupabase(
      () => request<RoomInfoResponse>(`/api/rooms/${encodeURIComponent(code)}`),
      (client, rooms) => rooms.getRoomFromSupabase(client, code),
    ),
  joinRoom: (code: string, input: JoinRoomRequest) =>
    request<JoinRoomResponse>(`/api/rooms/${encodeURIComponent(code)}/join`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  getFeed: () => request<NoveraFeed>('/api/novera/feed'),
};
