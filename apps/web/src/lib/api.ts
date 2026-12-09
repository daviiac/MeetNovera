import type {
  ApiError,
  CreateRoomRequest,
  CreateRoomResponse,
  JoinRoomRequest,
  JoinRoomResponse,
  NoveraFeed,
  RoomInfoResponse,
} from '@novera/shared';
import { serverUrl } from './server-url';

export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiError['error'],
    message: string,
  ) {
    super(message);
  }
}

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
    throw new ApiRequestError(0, 'INTERNAL', 'Sem conexão com o servidor. Verifique sua internet.');
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const err = body as ApiError | null;
    throw new ApiRequestError(res.status, err?.error ?? 'INTERNAL', err?.message ?? 'Algo deu errado. Tente novamente.');
  }
  return body as T;
}

export const api = {
  createRoom: (input: CreateRoomRequest) =>
    request<CreateRoomResponse>('/api/rooms', { method: 'POST', body: JSON.stringify(input) }),
  getRoom: (code: string) => request<RoomInfoResponse>(`/api/rooms/${encodeURIComponent(code)}`),
  joinRoom: (code: string, input: JoinRoomRequest) =>
    request<JoinRoomResponse>(`/api/rooms/${encodeURIComponent(code)}/join`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  getFeed: () => request<NoveraFeed>('/api/novera/feed'),
};
